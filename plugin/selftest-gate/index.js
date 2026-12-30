/**
 * selftest-gate —— 用工具守卫强制「开场先自测」（Windows / macOS / Linux 通用）
 *
 * 背景：把「先自测」写进系统提示只能提醒，挡不住模型跳过。这里改成在工具层拦截：
 * 分数没有记成满分之前，除读文件、跑自测、改笔记之外的调用全部返回拒绝理由。
 *
 * 流程：
 *   1. agent/created
 *      - 只处理根会话（delegationDepth=0）且工作区匹配的情况
 *      - startup 一律拦；resume 要持有有效 pass（上次满分 + 四份文件指纹未变）才放
 *      - 存在 testmode 标记时连子会话一起拦，方便验收
 *   2. 注册 tools.guard
 *      - read / grep / glob 放行
 *      - edit / write 只能在笔记根与工作区（用于改错题）
 *      - pwsh / bash / sh 只放行 notes 或 yos.py 的 selftest 调用
 *      - todo_write / ask_user_question 放行
 *      - 其余返回 DENY
 *   3. tools/result
 *      - 捕获 selftest -Record；若记录文件在 60 秒内变成满分 n/n，则解除拦截并写下 pass
 *      - 解锁前核对对话里是否写了 1–10 的编号答案
 *
 * 路径优先级：环境变量 YOS_NOTES / YOS_WORKSPACE → 插件目录的 config.json →
 * YOS_ROOT 或插件物理位置（<根>/tools/dsh-plugins/<插件>，兼容 junction）推出的根 → ~/notes。
 * 它只能证明「分数被记下来了」，证明不了答案对不对。所有异常一律放行，避免把会话锁死。
 */
import { createHash, randomUUID } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, isAbsolute, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

export const name = 'selftest-gate'
export const inject = ['tools']

const WIN32 = process.platform === 'win32'
const SHELL_TOOLS = new Set(['pwsh', 'bash', 'sh', 'zsh'])

// 路径优先级：环境变量 → 插件目录的 config.json → 默认值
function loadConfig() {
  try {
    return JSON.parse(readFileSync(new URL('./config.json', import.meta.url), 'utf8'))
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

const CFG = loadConfig()
export function resolveGateRoots({ pluginUrl = import.meta.url, env = process.env, config = {} } = {}) {
  let pluginDir = ''
  try { pluginDir = dirname(realpathSync(fileURLToPath(pluginUrl))) } catch { pluginDir = dirname(fileURLToPath(pluginUrl)) }
  const envRoot = typeof env.YOS_ROOT === 'string' ? env.YOS_ROOT.trim() : ''
  let root = envRoot ? resolve(expandHome(envRoot)) : ''
  if (!root) {
    const pluginsDir = dirname(pluginDir)
    const toolsDir = dirname(pluginsDir)
    if (basename(pluginsDir).toLowerCase() === 'dsh-plugins' && basename(toolsDir).toLowerCase() === 'tools') {
      root = dirname(toolsDir)
    }
  }
  const envNotes = typeof env.YOS_NOTES === 'string' ? env.YOS_NOTES.trim() : ''
  const cfgNotes = typeof config.notesRoot === 'string' ? config.notesRoot.trim() : ''
  const envWorkspace = typeof env.YOS_WORKSPACE === 'string' ? env.YOS_WORKSPACE.trim() : ''
  const cfgWorkspace = typeof config.workspace === 'string' ? config.workspace.trim() : ''
  const notes = envNotes || cfgNotes ? resolve(expandHome(envNotes || cfgNotes)) : root ? join(root, 'notes') : join(homedir(), 'notes')
  const workspace = envWorkspace || cfgWorkspace ? resolve(expandHome(envWorkspace || cfgWorkspace)) : root ? join(root, 'workspace') : notes
  return { root, pluginDir, notes, workspace }
}

const ROOTS = resolveGateRoots({ config: CFG })
const NOTES = ROOTS.notes
const WORKSPACE = ROOTS.workspace
const TOOLS = join(NOTES, 'tools')
const SCRIPT_CANDIDATES = ['yos.py', 'notes', 'notes.cmd', 'selftest.ps1'].map((n) => join(TOOLS, n))
const SCRIPT = SCRIPT_CANDIDATES.find((p) => existsSync(p)) || SCRIPT_CANDIDATES[0]
const LOG = join(NOTES, '_bak', 'selftest-gate.log')
const STATE = join(NOTES, '_bak', 'selftest-state.json')
const STATE_FULL = join(NOTES, '_bak', 'selftest-full-state.json')
const PASS_DIR = join(NOTES, '_bak', 'selftest-gate', 'passes')
const TEST_MARKER = join(NOTES, '_bak', 'selftest-gate.testmode')
const READ_ROOTS = [NOTES, WORKSPACE]
const PROTECTED_FILES = [STATE, STATE_FULL, ...SCRIPT_CANDIDATES]

const DENY = '这一轮还没完成开场自测。先读 MEMORY.md、PERSONA.md、HANDOFF.md，再运行 '
  + '`tools/notes selftest`（Windows 用 `tools\\notes.cmd selftest`）取 10 道题，答完对照 SELFTEST.md 第 9 节的答案，'
  + '然后执行 `notes selftest -Record 10/10`。必须是 10/10；9/10 不放行。'
  + '在记分之前，只允许读文件和这条命令。'

const NOTICE = '⚠ 还没完成开场自测（selftest-gate）。顺序是：读 MEMORY.md、PERSONA.md、HANDOFF.md → '
  + '运行 `tools/notes selftest`（Windows 用 `tools\\notes.cmd selftest`）→ 答 10 题 → 对照 SELFTEST.md 第 9 节答案 → '
  + '`notes selftest -Record 10/10`。10/10 才放行，9/10 不算；在这之前其他工具都会被拒绝。'

const ANSWERS_DENY = '自测还没答完：请把第 1 到第 10 题的答案逐条写在回复里（不要挤成一行），再执行 '
  + '`notes selftest -Record 10/10`。只记分不答题不算完成。'

function note(line) {
  try {
    mkdirSync(resolve(LOG, '..'), { recursive: true })
    appendFileSync(LOG, new Date().toISOString() + '\t' + line + '\n', 'utf8')
  } catch {
    // 日志写失败也照样拦截
  }
}

function agentId(agent) {
  try { return String(agent.session.id) } catch { return '?' }
}

function header(agent) {
  try { return (agent && agent.session && agent.session.header) || {} } catch { return {} }
}

function normalize(p) {
  const abs = resolve(p)
  return WIN32 ? abs.toLowerCase() : abs
}

/** 路径是否落在 roots 里（含相等）；相对路径按工作区根解析。 */
function underRoot(p, roots) {
  if (typeof p !== 'string' || p.length === 0) return false
  let abs
  try {
    abs = normalize(isAbsolute(p) ? p : join(WORKSPACE, p))
  } catch {
    return false
  }
  for (const root of roots) {
    const r = normalize(root)
    if (abs === r) return true
    if (abs.startsWith(r + sep)) return true
  }
  return false
}

const NOTES_WRAPPERS = new Set(['notes', 'notes.cmd', 'notes.ps1'])
const SELFTEST_SCRIPTS = new Set(['selftest.py', 'selftest.ps1'])
const PYTHON_FLAGS = /^-(?:3(?:\.\d+)?|B|E|I|O|OO|q|s|S|u|v)$/i

function baseName(token) {
  return String(token).replace(/\\/g, '/').split('/').pop().toLowerCase()
}

function hasFlag(args, name) {
  return args.some((arg) => new RegExp('^-{1,2}' + name + '(?:=|$)', 'i').test(arg))
}

function parsedSelftest(args, kind) {
  return { kind, args, record: hasFlag(args, 'record'), full: hasFlag(args, 'full') }
}

/**
 * 严格解析一条原生命令：只接受带引号的单条简单命令，且入口必须是真实的 selftest 包装器。
 * 管道、连接、重定向、换行、子表达式、-c/-m/-Command 等一律拒绝；Python/PowerShell 入口只认
 * 白名单参数 + 目标脚本。返回 null 表示不是自测命令。这不是完整 shell 语法器，而是只放行
 * 能证明是单条自测调用的安全子集；带 shell 操作符的命令宁可不放行。
 */
export function parseSelftestCommand(cmd) {
  if (typeof cmd !== 'string') return null
  let text = cmd.trim()
  if (!text || text.length > 4000) return null
  // PowerShell 常见写法：& "C:\...\notes.cmd" selftest。只允许开头一个调用运算符。
  if (text[0] === '&') {
    if (!/^\s+/.test(text.slice(1))) return null
    text = text.slice(1).trimStart()
  }
  if (!text || /[`$\r\n\0]/.test(text)) return null
  const tokens = []
  let cur = ''
  let quote = ''
  let has = false
  for (const ch of text) {
    if (quote) {
      if (ch === quote) quote = ''
      else cur += ch
      continue
    }
    if (ch === "'" || ch === '"') {
      quote = ch
      has = true
    } else if (/\s/.test(ch)) {
      if (has) {
        tokens.push(cur)
        cur = ''
        has = false
      }
    } else if (';|&<>(){}'.includes(ch)) {
      return null
    } else {
      cur += ch
      has = true
    }
  }
  if (quote) return null
  if (has) tokens.push(cur)
  if (tokens.length === 0) return null

  const exe = baseName(tokens[0])
  const args = tokens.slice(1)
  if (NOTES_WRAPPERS.has(exe)) {
    if (args[0]?.toLowerCase() !== 'selftest') return null
    return parsedSelftest(args.slice(1), 'notes')
  }
  if (SELFTEST_SCRIPTS.has(exe)) return parsedSelftest(args, 'selftest')

  // python [-B ...] tools/yos.py selftest ...；拒绝 -c/-m 等执行任意代码/模块的入口。
  if (/^python(?:\d+(?:\.\d+)*)?(?:\.exe)?$/i.test(exe) || /^pyw?(?:\.exe)?$/i.test(exe)) {
    let i = 0
    while (i < args.length && args[i].startsWith('-')) {
      if (!PYTHON_FLAGS.test(args[i])) return null
      i += 1
    }
    if (i >= args.length) return null
    const script = baseName(args[i])
    const rest = args.slice(i + 1)
    if (script === 'yos.py') {
      if (rest[0]?.toLowerCase() !== 'selftest') return null
      return parsedSelftest(rest.slice(1), 'notes')
    }
    if (script === 'selftest.py') return parsedSelftest(rest, 'selftest')
    return null
  }

  // powershell -NoProfile -ExecutionPolicy Bypass -File tools\notes.ps1 selftest ...（仅 -File 脚本）
  if (/^(?:powershell|pwsh)(?:\.exe)?$/i.test(exe)) {
    let i = 0
    let fileIndex = -1
    while (i < args.length) {
      const low = args[i].toLowerCase()
      if (low === '-file') {
        fileIndex = i + 1
        break
      }
      if (['-noprofile', '-nologo', '-noninteractive', '-nop'].includes(low)) {
        i += 1
        continue
      }
      if (low === '-executionpolicy' || low === '-ep') {
        if (i + 1 >= args.length || !/^(bypass|remotesigned|unrestricted)$/i.test(args[i + 1])) return null
        i += 2
        continue
      }
      const policy = /^-(?:executionpolicy|ep)=(.+)$/i.exec(args[i])
      if (policy) {
        if (!/^(bypass|remotesigned|unrestricted)$/i.test(policy[1])) return null
        i += 1
        continue
      }
      return null
    }
    if (fileIndex < 0 || fileIndex >= args.length) return null
    const script = baseName(args[fileIndex])
    const rest = args.slice(fileIndex + 1)
    if (script === 'notes.ps1') {
      if (rest[0]?.toLowerCase() !== 'selftest') return null
      return parsedSelftest(rest.slice(1), 'notes')
    }
    if (script === 'selftest.ps1') return parsedSelftest(rest, 'selftest')
    return null
  }
  return null
}

/** 只认解析后的真实 selftest 调用；光带 selftest 字样或参数不算。 */
function isSelftestCommand(cmd) {
  return parseSelftestCommand(cmd) !== null
}

/** 10 题记分调用：严格解析，只有 record 且不带 full 才成立。 */
function isTenQuestionRecord(cmd) {
  const parsed = parseSelftestCommand(cmd)
  return Boolean(parsed && parsed.record && !parsed.full)
}

/** PTC 的 run_code 是文档承认的传输层例外，只能对它的代码文本作宽松的记账线索识别。 */
function isRunCodeRecordText(text, tenOnly) {
  return typeof text === 'string'
    && /selftest/i.test(text)
    && /-record/i.test(text)
    && (!tenOnly || !/-full/i.test(text))
}

function isTenQuestionRecordExec(exec) {
  const cmd = commandText(exec)
  if (exec.name === 'run_code') return isRunCodeRecordText(cmd, true)
  return SHELL_TOOLS.has(exec.name) && isTenQuestionRecord(cmd)
}

/** 普通 write/edit 不得改状态、pass 或自测入口脚本；这是针对工具面绕过的加固。 */
function canonicalPath(p) {
  try {
    return normalize(isAbsolute(p) ? p : join(WORKSPACE, p))
  } catch {
    return ''
  }
}

export function isProtectedPath(p) {
  const n = canonicalPath(p)
  if (!n) return false
  if (PROTECTED_FILES.some((file) => n === canonicalPath(file))) return true
  const passRoot = canonicalPath(PASS_DIR)
  return Boolean(passRoot) && (n === passRoot || n.startsWith(passRoot + sep))
}

/** 从回复正文收集 1–10 的编号；只看 assistant 的 text，不看 reasoning 和工具输出。 */
export function collectNumbers(text, set) {
  for (const line of String(text).split(/\r?\n/)) {
    const m = /^\s*(?:[-*+]\s+)?\**\s*(\d{1,2})\s*[.、)）．:：]\s*\**\s*(\S.*)$/.exec(line)
    if (!m) continue
    if (/[？?]\s*$/.test(m[2])) continue // 行尾是问号的多半是抄题
    const n = Number(m[1])
    if (n >= 1 && n <= 10) set.add(n)
  }
}

/** 挂守卫时的会话位置；只认这之后写下的答案。 */
function surfaceCutoff(agent) {
  try {
    const nodes = agent.session.surface.nodes
    return Array.isArray(nodes) && nodes.length ? nodes[nodes.length - 1] : -1
  } catch {
    return -1
  }
}

/**
 * 取 cutoff 之后写下的编号答案。
 * session 读不到时返回 null，让调用方按 fail-open 处理。
 */
function answersSeen(agent, cutoff) {
  try {
    const session = agent.session
    if (!session || !session.surface || typeof session.eventAt !== 'function') return null
    const nodes = session.surface.nodes
    if (!Array.isArray(nodes)) return null
    const nums = new Set()
    for (const seq of nodes) {
      if (typeof seq !== 'number' || seq <= cutoff) continue
      const event = session.eventAt(seq)
      if (!event || event.type !== 'assistant/message') continue
      const message = event.data && event.data.message
      if (!message || !Array.isArray(message.content)) continue
      for (const part of message.content) {
        if (part && part.type === 'text' && typeof part.text === 'string') collectNumbers(part.text, nums)
      }
    }
    return nums
  } catch {
    return null
  }
}

/**
 * 命令串只是初筛，真正看状态文件：
 *   - 必须是 60 秒内写入的
 *   - score 必须是 n/n 且 n > 0（不写死 10）
 * 这样 `-Status -Record 10/10`、`-Full -Record 10/10` 之类的组合骗不过去。
 */
function commandText(exec) {
  if (!exec || !exec.arguments) return ''
  if (typeof exec.arguments.command === 'string') return exec.arguments.command
  try { return JSON.stringify(exec.arguments) } catch { return '' }
}

function isRecordCall(exec) {
  if (!exec || (!SHELL_TOOLS.has(exec.name) && exec.name !== 'run_code')) return false
  const cmd = commandText(exec)
  if (exec.name === 'run_code') {
    // run_code 本身始终放行（PTC 下只是提示层）；保留原有记账线索识别。
    if (!isRunCodeRecordText(cmd, false)) return false
  } else if (!isTenQuestionRecord(cmd)) {
    return false
  }
  try {
    if (!existsSync(STATE)) return false
    if (Date.now() - statSync(STATE).mtimeMs > 60000) return false
    const obj = JSON.parse(readFileSync(STATE, 'utf8'))
    const m = /^(\d+)\/(\d+)$/.exec(String(obj.score || ''))
    if (!m || Number(m[1]) <= 0 || m[1] !== m[2]) return false
    return true
  } catch {
    return false
  }
}

/**
 * 开场要读的四份文件的指纹，和 selftest 的 Get-OpeningHash 保持一致：
 * AGENTS + MEMORY + PERSONA + HANDOFF（HANDOFF 先去掉状态行），取 SHA256 前 12 位。
 * 插件每次现算，不读 state——state 只在记分那一刻更新。
 */
export function openingHash() {
  try {
    const files = ['AGENTS.md', 'MEMORY.md', 'PERSONA.md', 'HANDOFF.md'].map((n) => join(NOTES, n))
    const hash = createHash('sha256')
    for (const file of files) {
      let buf = readFileSync(file)
      if (basename(file) === 'HANDOFF.md') {
        const text = buf.toString('utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
        const lines = text.split('\n')
        if (lines.length && lines[lines.length - 1] === '') lines.pop()
        const kept = lines.filter((line) => !/^- \*\*(审计|核验|工具|回归)\*\*：/.test(line))
        buf = Buffer.from(kept.join('\n'), 'utf8')
      }
      hash.update(buf)
    }
    return hash.digest('hex').slice(0, 12)
  } catch {
    return ''
  }
}

function passFile(agent) {
  const id = agentId(agent).replace(/[^a-zA-Z0-9._-]/g, '_')
  return join(PASS_DIR, id + '.json')
}

/** pass 里的指纹和当前一致，说明文件没动过，恢复会话可以直接放行。 */
function hasValidPass(agent, hash) {
  try {
    if (!hash) return false
    const obj = JSON.parse(readFileSync(passFile(agent), 'utf8'))
    return obj.hash === hash
  } catch {
    return false
  }
}

function writePass(agent) {
  try {
    const hash = openingHash()
    if (!hash) return
    mkdirSync(PASS_DIR, { recursive: true })
    writeFileSync(passFile(agent), JSON.stringify({ hash, at: new Date().toISOString() }), 'utf8')
  } catch {
    // 写不进去最多让恢复时重测一次
  }
}

function delegationDepth(agent) {
  let depth = 0
  try {
    const d = header(agent).delegationDepth
    if (typeof d === 'number' && Number.isFinite(d)) depth = d
  } catch { /* 没有这个字段就按 0 */ }
  try {
    const d = agent.options && agent.options.subagentDepth
    if (typeof d === 'number' && Number.isInteger(d) && d >= 0) depth = Math.max(depth, d)
  } catch { /* 没有这个字段就按 0 */ }
  return depth
}

/** 只处理主工作区，其他 workspace 不管。 */
function isOurWorkspace(agent) {
  let cwd = ''
  try {
    const c = header(agent).cwd
    if (typeof c === 'string') cwd = c
  } catch { return false }
  if (!cwd) return false
  return underRoot(cwd, [WORKSPACE])
}

/**
 * 只做判定，方便单独测试。返回 'arm' 或跳过原因。
 */
export function decideArming(meta) {
  const { depth, source, testMode, hasPass } = meta
  if (testMode) return 'arm'
  if (typeof depth !== 'number' || !Number.isFinite(depth) || depth > 0) return 'skip not-root'
  if (source === 'startup') return 'arm'
  if (source === 'resume') return hasPass ? 'skip already-passed' : 'arm'
  return 'skip source=' + String(source)
}

function allowed(exec) {
  const tool = exec.name
  const args = exec.arguments || {}

  // 读类全部放行：读不算开工，也别让路径大小写把会话卡住
  if (tool === 'read' || tool === 'grep' || tool === 'glob') {
    return true
  }
  // 改文件算「改错题」，不算开工；但只能改笔记根和工作区里的
  if (tool === 'edit' || tool === 'write') {
    const target = args.file_path || args.path
    // 威胁模型：挡普通 write/edit 改状态和自测入口；run_code 内部执行任意代码不在此闸范围。
    return underRoot(target, READ_ROOTS) && !isProtectedPath(target)
  }
  if (SHELL_TOOLS.has(tool)) {
    return isSelftestCommand(args.command)
  }
  // PTC：模型只能直接调 run_code，read/pwsh 都在它生成的程序里。
  // 逐工具白名单看不到内层调用，硬拦会把“读笔记 + 跑自测”一起卡死。
  // 这里放行传输层；原生工具会话仍按上面的白名单拦。
  if (tool === 'run_code') {
    return true
  }
  if (tool === 'todo_write' || tool === 'ask_user_question') {
    return true
  }
  return false
}

export function apply(ctx) {
  const testMode = existsSync(TEST_MARKER)
  note('apply test=' + String(testMode))
  ctx.on('agent/created', ({ agent, source }) => {
    try {
      const h = header(agent)
      const depth = delegationDepth(agent)
      const tag = 'cwd=' + String(h.cwd || '?')
        + ' source=' + String(source)
        + ' depth=' + String(depth)
        + ' parent=' + String(h.parentSession || '-')

      if (!testMode && !existsSync(SCRIPT)) {
        note('skip script-missing ' + tag)
        return
      }
      if (!testMode && !isOurWorkspace(agent)) {
        note('skip workspace ' + tag)
        return
      }

      const hash = openingHash()
      const pass = !testMode && hasValidPass(agent, hash)
      const decision = decideArming({ depth, source, testMode, hasPass: pass })
      if (decision !== 'arm') {
        note(decision + ' ' + tag + ' hash=' + hash)
        return
      }

      const state = { pending: true, cutoff: surfaceCutoff(agent) }

      agent.ctx.on('tools/result', (exec, result) => {
        try {
          if (state.pending && result && result.isError === false && isRecordCall(exec)) {
            const seen = answersSeen(agent, state.cutoff)
            if (seen && seen.size >= 10) {
              state.pending = false
              writePass(agent)
              note('release ' + agentId(agent) + '\t' + commandText(exec).slice(0, 200))
            } else {
              note('release-skip answers=' + (seen ? seen.size : 'na') + ' ' + tag)
            }
          }
        } catch { /* 出错也不阻断后续 */ }
      })

      agent.ctx.tools.guard((exec) => {
        try {
          if (!state.pending) return undefined
          if (isTenQuestionRecordExec(exec)) {
            const seen = answersSeen(agent, state.cutoff)
            if (seen && seen.size < 10) {
              note('deny-answers ' + agentId(agent) + ' seen=' + seen.size + ' ' + tag)
              return ANSWERS_DENY
            }
          }
          if (allowed(exec)) return undefined
          note('deny ' + agentId(agent) + '\t' + String(exec.name))
          return DENY
        } catch {
          return undefined // 守卫自身出错就放行，别把会话锁死
        }
      })

      agent.inject({
        id: randomUUID(),
        role: 'user',
        content: [{ type: 'text', text: NOTICE }],
        source: {
          kind: 'selftest-gate',
          form: 'notice',
          summary: '自测未过，暂不开工',
        },
      })

      note('armed ' + agentId(agent) + '\t' + tag + ' hash=' + hash)
    } catch (error) {
      // 创建阶段出错也不能拦，否则插件装坏会开不了工
      note('error ' + String(error && error.message ? error.message : error))
    }
  })
}
