/**
 * selftest-gate —— 用工具守卫强制「开场先自测」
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
 *      - pwsh 只放行 notes.cmd / notes.ps1 / selftest.ps1 的 selftest 调用
 *      - todo_write / ask_user_question 放行
 *      - 其余返回 DENY
 *   3. tools/result
 *      - 捕获 selftest -Record；若记录文件在 60 秒内变成满分 n/n，则解除拦截并写下 pass
 *      - 解锁前核对对话里是否写了 1–10 的编号答案
 *
 * 它只能证明「分数被记下来了」，证明不了答案对不对。所有异常一律放行，避免把会话锁死。
 */
import { createHash, randomUUID } from 'node:crypto'
import { appendFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

export const name = 'selftest-gate'
export const inject = ['tools']

// 路径优先级：环境变量 → 插件目录的 config.json → 默认值
function loadConfig() {
  try {
    return JSON.parse(readFileSync(new URL('./config.json', import.meta.url), 'utf8'))
  } catch {
    return {}
  }
}
const CFG = loadConfig()
const NOTES = process.env.YOS_NOTES || CFG.notesRoot || 'C:\\notes'
const WORKSPACE = process.env.YOS_WORKSPACE || CFG.workspace || NOTES
const SCRIPT = NOTES + '\\tools\\selftest.ps1'
const LOG = NOTES + '\\_bak\\selftest-gate.log'
const STATE = NOTES + '\\_bak\\selftest-state.json'
const PASS_DIR = NOTES + '\\_bak\\selftest-gate\\passes'
const TEST_MARKER = NOTES + '\\_bak\\selftest-gate.testmode'
const READ_ROOTS = [NOTES, WORKSPACE]

const DENY = '这一轮还没完成开场自测。先读 MEMORY.md、PERSONA.md、HANDOFF.md，再运行 '
  + '`tools\\notes.cmd selftest` 取 10 道题，答完对照 SELFTEST.md 第 9 节的答案，'
  + '然后执行 `notes.cmd selftest -Record 10/10`。必须是 10/10；9/10 不放行。'
  + '在记分之前，只允许读文件和这条命令。'

const NOTICE = '⚠ 还没完成开场自测（selftest-gate）。顺序是：读 MEMORY.md、PERSONA.md、HANDOFF.md → '
  + '运行 `tools\\notes.cmd selftest` → 答 10 题 → 对照 SELFTEST.md 第 9 节答案 → '
  + '`notes.cmd selftest -Record 10/10`。10/10 才放行，9/10 不算；在这之前其他工具都会被拒绝。'

const ANSWERS_DENY = '自测还没答完：请把第 1 到第 10 题的答案逐条写在回复里（不要挤成一行），再执行 '
  + '`notes.cmd selftest -Record 10/10`。只记分不答题不算完成。'

function note(line) {
  try {
    mkdirSync(dirname(LOG), { recursive: true })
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

/** 相对路径以工作区根为基准——工具执行时就在那个目录里。 */
function absolute(p) {
  if (typeof p !== 'string' || p.length === 0) return ''
  return /^[a-zA-Z]:/.test(p) ? p : WORKSPACE + '\\' + p
}

function underRoot(p, roots) {
  const n = absolute(p).replace(/\//g, '\\').toLowerCase()
  if (!n) return false
  for (const r of roots) {
    const root = r.toLowerCase()
    if (n === root || n.indexOf(root + '\\') === 0) return true
  }
  return false
}

/** 必须是 notes.cmd / notes.ps1 / selftest.ps1 的调用，光带 selftest 字样不算。 */
function isSelftestCommand(cmd) {
  if (typeof cmd !== 'string') return false
  if (!/selftest/i.test(cmd)) return false
  return /notes\.cmd/i.test(cmd) || /notes\.ps1/i.test(cmd) || /selftest\.ps1/i.test(cmd)
}

/** 10 题记分调用；排除 -Full，20 题不写 10 题那份状态。 */
function isTenQuestionRecord(cmd) {
  return typeof cmd === 'string' && /selftest/i.test(cmd) && /-record/i.test(cmd) && !/-full/i.test(cmd)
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
function isRecordCall(exec) {
  if (!exec || exec.name !== 'pwsh') return false
  const cmd = exec.arguments && exec.arguments.command
  if (!(typeof cmd === 'string' && /selftest/i.test(cmd) && /-record/i.test(cmd))) return false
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
 * 开场要读的四份文件的指纹，和 selftest.ps1 的 Get-OpeningHash 保持一致：
 * AGENTS + MEMORY + PERSONA + HANDOFF（HANDOFF 先去掉状态行），取 SHA256 前 12 位。
 * 插件每次现算，不读 state——state 只在记分那一刻更新。
 */
export function openingHash() {
  try {
    const files = ['AGENTS.md', 'MEMORY.md', 'PERSONA.md', 'HANDOFF.md'].map((n) => NOTES + '\\' + n)
    const hash = createHash('sha256')
    for (const file of files) {
      let buf = readFileSync(file)
      if (file.endsWith('HANDOFF.md')) {
        const text = buf.toString('utf8').replace(/^\uFEFF/, '')
        const kept = text.split(/\r?\n/)
          .filter((line) => !/^- \*\*(审计|核验|工具|回归)\*\*：/.test(line))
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
  return PASS_DIR + '\\' + id + '.json'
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
  const n = cwd.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase()
  const root = WORKSPACE.toLowerCase()
  return n === root || n.indexOf(root + '\\') === 0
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
    return underRoot(args.file_path || args.path, READ_ROOTS)
  }
  if (tool === 'pwsh') {
    return isSelftestCommand(args.command)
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
              note('release ' + agentId(agent) + '\t' + String(exec.arguments.command).slice(0, 200))
            } else {
              note('release-skip answers=' + (seen ? seen.size : 'na') + ' ' + tag)
            }
          }
        } catch { /* 出错也不阻断后续 */ }
      })

      agent.ctx.tools.guard((exec) => {
        try {
          if (!state.pending) return undefined
          if (exec.name === 'pwsh' && isTenQuestionRecord(exec.arguments && exec.arguments.command)) {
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
