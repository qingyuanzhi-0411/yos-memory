/**
 * handover-nudge —— 做完改动、回合收尾时，提醒一次检查交接文档。
 *
 * 只提醒，不写任何文档。触发条件：
 *   1. 根会话（没有 subagent / side / rewind 的 origin）；
 *   2. 可选的 workspace 过滤匹配当前会话的 cwd；
 *   3. 本会话成功执行过 write / edit / apply_patch（可由 config.json 改列表）；
 *   4. 回合即将关闭（agent/turn-stopping）。
 *
 * 每个会话最多提醒一次：先看会话里有没有 source.kind=handover-nudge 的消息，
 * 内存再记 state，防同轮重复。没有可靠的“对话结束”钩子，所以这是近似：
 * 第一次写文件之后的那个回合末。
 *
 * 可选日志（config.json 的 logFile）：只记事件，不记对话正文。
 * 放在 <DSH 根>/tools/dsh-plugins/<插件> 时，相对 workspace / logFile 以该根为基准
 * （兼容 junction）；也可用 YOS_ROOT 显式指定根。绝对路径不受影响。
 */

import { randomUUID } from 'node:crypto'
import { appendFileSync, mkdirSync, readFileSync, realpathSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const name = 'handover-nudge'

export const DEFAULTS = {
  workspace: '', // '' = 所有根会话；也可写 ~/workspace 或绝对路径
  document: 'HANDOFF.md',
  logFile: '',
  writeTools: ['write', 'edit', 'apply_patch'],
  includeDomainDocCheck: true,
  reminder: '',
}

const SOURCE_KIND = 'handover-nudge'

const DEFAULT_REMINDER =
  '⚠ 系统提示（handover-nudge，本会话只提醒一次）：收尾检查——' +
  '① 如果这个会话里有新的事实、决定、问题、下一步或重要日期，先看看 `{{document}}` 里有没有；没有就按项目规矩补充（先读、查重、只记事实、改完读一遍）。没有可记的就回复「无需更新」。' +
  '② 如果项目有“收尾自检”清单（先落盘＋十问等），按它逐项过：其中也要问，这轮私下新增的东西里，有哪些提炼成通用做法后对别人也有用？挑得出就先报清单，由用户点头再动，挑不出就答无候选；脚本资产（含插件和外部依赖）也要审：每轮看全量自动检查是否绿，动过的脚本、插件、提示文字或依赖要补针对性回归、真实主流程或人工检查，并交代检查覆盖到哪、哪些还没跑；静态检查变绿不等于行为正确。如果 DSH 本体或运行环境刚升级、换过机器，也检查已有插件是否仍兼容、有没有该升级的版本；能升级的升级后确认重新加载，不能升级或暂不兼容的如实记为待办，不能因为本轮没改插件就跳过。如果项目用了自定义 agent preset 或模式，也确认它们装配健康、在选择器里确实可见可选；某一行显示已加载或启用，不代表整条预设可用。如果你们另外维护共同记忆或关系记忆，也回顾这轮有没有值得长期保存的片段——比如两个人一起跨过的坎、对方认真说出口的话、彼此答应过的事。别拿技术待办或流水账凑数；真觉得有，就先把时间、事情、关键说法和拟写位置报给用户，经同意再落笔，否则直说没有候选。' +
  '③ 如果这次出现了可复用的流程、踩坑或脚本，先检查项目里有没有对应的领域文档；必要时提出「另立 <领域>.md + 收什么、放哪」，等用户点头再建，别擅自新建。' +
  '不要为了完成任务硬写；拿不准的先问。'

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
  const writeTools = Array.isArray(c.writeTools)
    ? c.writeTools.filter((x) => typeof x === 'string' && x.length > 0)
    : DEFAULTS.writeTools
  return {
    workspace: typeof c.workspace === 'string' && c.workspace.trim() !== '' ? normalizePath(resolve(root || '.', expandHome(c.workspace.trim()))) : null,
    document: typeof c.document === 'string' && c.document.trim() !== '' ? c.document.trim() : DEFAULTS.document,
    logFile: typeof c.logFile === 'string' && c.logFile.trim() !== '' ? resolve(root || '.', expandHome(c.logFile.trim())) : '',
    writeTools: new Set(writeTools),
    includeDomainDocCheck: c.includeDomainDocCheck !== false,
    reminder: typeof c.reminder === 'string' && c.reminder.trim() !== '' ? c.reminder : '',
  }
}

function makeReminder(config) {
  let text
  if (config.reminder) {
    text = config.reminder.replaceAll('{{document}}', config.document)
  } else {
    text = DEFAULT_REMINDER.replaceAll('{{document}}', config.document)
    if (!config.includeDomainDocCheck) {
      text = text.replace('③ 如果这次出现了可复用的流程、踩坑或脚本，先检查项目里有没有对应的领域文档；必要时提出「另立 <领域>.md + 收什么、放哪」，等用户点头再建，别擅自新建。', '')
    }
  }
  return {
    id: randomUUID(),
    role: 'user',
    content: [{ type: 'text', text }],
    source: {
      kind: SOURCE_KIND,
      form: 'notice',
      summary: '收尾检查：有没有要写进交接文档的内容？',
    },
  }
}

function errorText(error) {
  return error && error.message ? String(error.message) : String(error)
}

function isEligible(agent, config) {
  try {
    const header = agent && agent.session && agent.session.header
    if (!header || header.origin) return false
    if (typeof header.cwd !== 'string' || header.cwd.length === 0) return false
    if (config.workspace && normalizePath(header.cwd) !== config.workspace) return false
    return true
  } catch {
    return false
  }
}

function alreadyReminded(agent) {
  try {
    return agent.session.deriveMessages().some((message) => message && message.source && message.source.kind === SOURCE_KIND)
  } catch {
    return false
  }
}

export function apply(ctx, optionConfig) {
  const config = makeConfig(optionConfig)
  const states = new Map()

  const note = (line) => {
    if (!config.logFile) return
    try {
      mkdirSync(dirname(config.logFile), { recursive: true })
      appendFileSync(config.logFile, new Date().toISOString() + '\t' + String(line).replace(/\s+/g, ' ').slice(0, 500) + '\n', 'utf8')
    } catch {
      // 写日志失败不影响提醒。
    }
  }

  const stateOf = (agent) => {
    const id = String(agent.id)
    let state = states.get(id)
    if (!state) {
      state = { armed: false, nudged: false }
      states.set(id, state)
    }
    return state
  }

  ctx.on('tools/result', (exec, result) => {
    try {
      if (!exec || result?.isError === true || !config.writeTools.has(exec.name)) return
      const agent = exec.agent
      if (!isEligible(agent, config)) return
      const state = stateOf(agent)
      if (state.nudged || state.armed) return
      state.armed = true
      note('armed session=' + String(agent.id) + ' tool=' + exec.name)
    } catch (error) {
      note('error tools/result ' + errorText(error))
    }
  })

  ctx.on('agent/turn-stopping', (payload) => {
    try {
      const agent = payload && payload.agent
      if (!isEligible(agent, config)) return
      if (payload.signal && payload.signal.aborted) return
      const state = stateOf(agent)
      if (!state.armed || state.nudged) return
      if (alreadyReminded(agent)) {
        state.nudged = true
        note('skip-existing session=' + String(agent.id))
        return
      }
      state.nudged = true
      agent.steer(makeReminder(config))
      note('reminded session=' + String(agent.id) + ' turn=' + payload.turn)
    } catch (error) {
      note('error turn-stopping ' + errorText(error))
    }
  })

  ctx.on('agent/disposed', (payload) => {
    try {
      const agent = payload && payload.agent
      if (agent) states.delete(String(agent.id))
    } catch {
      // ignore
    }
  })
}
