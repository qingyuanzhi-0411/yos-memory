/**
 * correction-catcher —— 用户纠正你时，先记一行，再继续回答。
 *
 * 只做两件事：
 *   1. 在 agent/pre-step 里检查本轮 claimed 的用户消息；命中纠正词 → 在该消息后
 *      插一条 user 角色的 notice（source.kind=correction-catcher）。
 *   2. 可选：把命中的原话追加到 config.json 指定的本地日志（默认关闭）。
 *
 * 它不写任何记忆文件。去掉配置就是所有根会话生效；workspace 可缩小范围。
 * 放在 <DSH 根>/tools/dsh-plugins/<插件> 时，相对路径以该根为基准（兼容 junction）；
 * 也可用 YOS_ROOT 显式指定根。命令行/配置中的绝对路径不受影响。
 */

import { randomUUID } from 'node:crypto'
import { appendFileSync, mkdirSync, readFileSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const name = 'correction-catcher'
export const inject = ['systemPrompt']

const SOURCE_KIND = 'correction-catcher'

const DEFAULT_REMINDER = '⚠ 系统提示：用户这句话可能在纠正你。先在回复里写「记：…」并记到项目里，再继续回答。'
const DEFAULT_SYSTEM_PROMPT = '用户纠正你时，先写一行「记：…」并落盘，再继续回答。'

// 保守匹配：宁可漏，不可误伤普通提问。先剥引用符号再匹配。
const ANYWHERE = [
  /你错了/,
  /你搞错了/,
  /不是这样/,
  /不是这个意思/,
  /我说的是/,
  /记错了/,
]
const LINE_START = [
  /^不对$/,
  /^不对[，。！？!,. ]/,
  /^不是[，。！？!,. ]/,
]

export const DEFAULTS = {
  workspace: '',
  logFile: '',
  reminder: '',
  systemPrompt: DEFAULT_SYSTEM_PROMPT,
  maxChars: 400,
  extraPatterns: [],
  includeDefaultPatterns: true,
}

function readConfigFile() {
  try {
    const parsed = JSON.parse(readFileSync(new URL('./config.json', import.meta.url), 'utf8'))
    return parsed && typeof parsed === 'object' ? parsed : {}
  } catch {
    return {}
  }
}

function expandHome(value) {
  if (typeof value !== 'string' || value.length === 0) return value
  if (value === '~') return homedir()
  if (value.startsWith('~/') || value.startsWith('~\\')) return join(homedir(), value.slice(2))
  return value
}

export function resolvePluginRoot({ pluginUrl = import.meta.url, env = process.env } = {}) {
  let pluginDir = ''
  try { pluginDir = dirname(realpathSync(fileURLToPath(pluginUrl))) } catch { pluginDir = dirname(fileURLToPath(pluginUrl)) }
  const envRoot = typeof env.YOS_ROOT === 'string' ? env.YOS_ROOT.trim() : ''
  if (envRoot) return resolve(expandHome(envRoot))
  const pluginsDir = dirname(pluginDir)
  const toolsDir = dirname(pluginsDir)
  if (basename(pluginsDir).toLowerCase() === 'dsh-plugins' && basename(toolsDir).toLowerCase() === 'tools') return dirname(toolsDir)
  return ''
}

function normalizePath(path) {
  const abs = resolve(path)
  return process.platform === 'win32' ? abs.toLowerCase() : abs
}

function makeConfig(optionConfig) {
  const fileConfig = readConfigFile()
  const root = resolvePluginRoot()
  const c = {
    ...DEFAULTS,
    ...fileConfig,
    ...(optionConfig && typeof optionConfig === 'object' ? optionConfig : {}),
  }
  const maxChars = Number.isFinite(Number(c.maxChars)) && Number(c.maxChars) > 0 ? Math.floor(Number(c.maxChars)) : DEFAULTS.maxChars
  return {
    workspace: typeof c.workspace === 'string' && c.workspace.trim() !== '' ? normalizePath(resolve(root || '.', expandHome(c.workspace.trim()))) : null,
    logFile: typeof c.logFile === 'string' && c.logFile.trim() !== '' ? resolve(root || '.', expandHome(c.logFile.trim())) : '',
    reminder: typeof c.reminder === 'string' && c.reminder.trim() !== '' ? c.reminder : DEFAULT_REMINDER,
    systemPrompt: c.systemPrompt == null ? '' : String(c.systemPrompt),
    maxChars,
    extraPatterns: Array.isArray(c.extraPatterns) ? c.extraPatterns.filter((s) => typeof s === 'string' && s.length > 0) : [],
    includeDefaultPatterns: c.includeDefaultPatterns !== false,
  }
}

function textOf(message) {
  if (!message || !Array.isArray(message.content)) return ''
  return message.content
    .filter((block) => block && block.type === 'text' && typeof block.text === 'string')
    .map((block) => block.text)
    .join(' ')
    .trim()
}

function isAllowed(agent, config) {
  try {
    const header = agent && agent.session && agent.session.header
    if (!header) return false
    if (header.origin === 'subagent') return false
    if (!config.workspace) return true
    if (typeof header.cwd !== 'string' || header.cwd.length === 0) return false
    return normalizePath(header.cwd) === config.workspace
  } catch {
    return false
  }
}

function isUserCorrection(message, config) {
  if (!message || message.role !== 'user') return false
  if (!message.source || message.source.kind !== 'user') return false
  const text = textOf(message)
  if (text.length === 0 || text.length > config.maxChars) return false
  const lines = text.split(/\r?\n/)
    .map((line) => line.replace(/^[\s>]+/, '').trim())
    .filter(Boolean)
  if (config.includeDefaultPatterns && lines.some((line) => ANYWHERE.some((p) => p.test(line)) || LINE_START.some((p) => p.test(line)))) return true
  return lines.some((line) => {
    const lower = line.toLowerCase()
    return config.extraPatterns.some((word) => lower.includes(word.toLowerCase()))
  })
}

function reminderMessage(config) {
  return {
    id: randomUUID(),
    role: 'user',
    content: [{ type: 'text', text: config.reminder }],
    source: {
      kind: SOURCE_KIND,
      form: 'notice',
      summary: '用户可能在纠正你：先记一行',
    },
  }
}

export function apply(ctx, optionConfig) {
  const config = makeConfig(optionConfig)

  const record = (text) => {
    if (!config.logFile) return
    try {
      mkdirSync(dirname(config.logFile), { recursive: true })
      appendFileSync(config.logFile, new Date().toISOString() + '\t' + String(text).replace(/\s+/g, ' ').slice(0, 200) + '\n', 'utf8')
    } catch {
      // 记日志失败不影响提醒。
    }
  }

  if (config.systemPrompt) {
    ctx.systemPrompt.section({
      name: 'correction-catcher',
      order: 10150,
      text: config.systemPrompt,
    })
  }

  ctx.on('agent/pre-step', async (payload, next) => {
    const decision = await next()
    if (decision.kind === 'reject') return decision

    const messages = payload.messages
    const agent = payload.agent
    if (!isAllowed(agent, config)) return decision

    const corrections = messages.filter((message) => isUserCorrection(message, config))
    if (corrections.length === 0) return decision
    if (decision.messages.some((message) => message.source && message.source.kind === SOURCE_KIND)) return decision

    const lastClaimed = decision.messages.findLastIndex((message) => messages.includes(message))
    if (lastClaimed < 0) return decision

    record(textOf(corrections[corrections.length - 1]))
    const entered = decision.messages.toSpliced(lastClaimed + 1, 0, reminderMessage(config))
    return { ...decision, messages: entered }
  })
}
