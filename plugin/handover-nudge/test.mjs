import assert from 'node:assert/strict'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { apply, resolvePluginRoot } from './index.js'

const WORKSPACE = process.cwd()
const OTHER = join(WORKSPACE, 'not-this-workspace')
const HERE = dirname(fileURLToPath(import.meta.url))
const base = { workspace: WORKSPACE, document: 'HANDOFF.md', includeDomainDocCheck: true }

// Root inference from physical install layout; explicit YOS_ROOT wins; repo copy stays neutral.
{
  const synthetic = join(tmpdir(), 'hn-portable-root')
  const installedUrl = pathToFileURL(join(synthetic, 'tools', 'dsh-plugins', 'handover-nudge', 'index.js')).href
  assert.equal(resolvePluginRoot({ pluginUrl: installedUrl, env: {} }), resolve(synthetic))
  assert.equal(resolvePluginRoot({ pluginUrl: installedUrl, env: { YOS_ROOT: OTHER } }), resolve(OTHER))
  const repoUrl = pathToFileURL(join(HERE, 'index.js')).href
  assert.equal(resolvePluginRoot({ pluginUrl: repoUrl, env: {} }), '')
}

function harness(optionConfig = base) {
  const listeners = new Map()
  const ctx = {
    on(name, fn) {
      if (!listeners.has(name)) listeners.set(name, [])
      listeners.get(name).push(fn)
      return () => {}
    },
  }
  apply(ctx, optionConfig)
  return (name, ...args) => {
    for (const fn of listeners.get(name) || []) fn(...args)
  }
}

function agent({ id = 'test-session', cwd = WORKSPACE, origin, messages = [] } = {}) {
  const steered = []
  const header = { cwd }
  if (origin) header.origin = origin
  return { id, session: { header, deriveMessages: () => messages }, steer: (message) => steered.push(message), steered }
}

function stopping(a, turn = 1) {
  return { agent: a, turn, signal: new AbortController().signal }
}

// Successful writes arm the reminder; read/failed write do not.
{
  const h = harness()
  const a = agent({ id: 'test-basic' })
  h('tools/result', { name: 'read', agent: a }, { isError: false })
  h('tools/result', { name: 'write', agent: a }, { isError: true })
  h('agent/turn-stopping', stopping(a))
  assert.equal(a.steered.length, 0)

  h('tools/result', { name: 'apply_patch', agent: a }, { isError: false })
  h('agent/turn-stopping', stopping(a))
  assert.equal(a.steered.length, 1)
  assert.equal(a.steered[0].source.kind, 'handover-nudge')
  assert.match(a.steered[0].content[0].text, /HANDOFF\.md/)
  assert.match(a.steered[0].content[0].text, /领域文档/)
  assert.match(a.steered[0].content[0].text, /收尾自检/)
  assert.match(a.steered[0].content[0].text, /脚本资产/)
  assert.match(a.steered[0].content[0].text, /十问/)
  assert.doesNotMatch(a.steered[0].content[0].text, /九问/)
  assert.match(a.steered[0].content[0].text, /通用做法/)
  assert.match(a.steered[0].content[0].text, /真实主流程/)
  assert.match(a.steered[0].content[0].text, /哪些还没跑/)
  assert.match(a.steered[0].content[0].text, /已有插件是否仍兼容/)
  assert.match(a.steered[0].content[0].text, /重新加载/)
  assert.match(a.steered[0].content[0].text, /不能因为本轮没改插件就跳过/)
  assert.match(a.steered[0].content[0].text, /自定义 agent preset 或模式/)
  assert.match(a.steered[0].content[0].text, /某一行显示已加载或启用，不代表整条预设可用/)
  assert.match(a.steered[0].content[0].text, /另外维护共同记忆或关系记忆/)
  assert.match(a.steered[0].content[0].text, /一起跨过的坎/)
  assert.match(a.steered[0].content[0].text, /经同意再落笔/)
  assert.match(a.steered[0].content[0].text, /否则直说没有候选/)

  // Same turn cannot steer again.
  h('agent/turn-stopping', stopping(a))
  assert.equal(a.steered.length, 1)
}

// Wrong workspace, subagent/side, and no-write sessions do nothing.
{
  const h = harness()
  for (const [id, opts] of [
    ['test-other', { cwd: OTHER }],
    ['test-sub', { origin: 'subagent' }],
    ['test-side', { origin: 'side' }],
    ['test-rewind', { origin: 'rewind' }],
  ]) {
    const a = agent({ id, ...opts })
    h('tools/result', { name: 'edit', agent: a }, { isError: false })
    h('agent/turn-stopping', stopping(a))
    assert.equal(a.steered.length, 0, id)
  }
  const a = agent({ id: 'test-empty' })
  h('agent/turn-stopping', stopping(a))
  assert.equal(a.steered.length, 0)
}

// A resurrected plugin/new session state sees the old notice and skips.
{
  const h = harness()
  const a = agent({ id: 'test-history', messages: [{ source: { kind: 'handover-nudge' } }] })
  h('tools/result', { name: 'write', agent: a }, { isError: false })
  h('agent/turn-stopping', stopping(a, 2))
  assert.equal(a.steered.length, 0)
}

// Empty workspace means all root sessions; optional sentence and custom templates work.
{
  const h = harness({ workspace: '', includeDomainDocCheck: false })
  const a = agent({ id: 'test-any', cwd: OTHER })
  h('tools/result', { name: 'write', agent: a }, { isError: false })
  h('agent/turn-stopping', stopping(a))
  assert.equal(a.steered.length, 1)
  assert.ok(!a.steered[0].content[0].text.includes('另立 <领域>.md'))
  assert.match(a.steered[0].content[0].text, /收尾自检/)
  assert.match(a.steered[0].content[0].text, /脚本资产/)
  assert.match(a.steered[0].content[0].text, /十问/)
  assert.match(a.steered[0].content[0].text, /通用做法/)
  assert.match(a.steered[0].content[0].text, /已有插件是否仍兼容/)
  assert.match(a.steered[0].content[0].text, /另外维护共同记忆或关系记忆/)

  const h2 = harness({ workspace: '', reminder: 'Update {{document}} now.' })
  const b = agent({ id: 'test-custom', cwd: OTHER })
  h2('tools/result', { name: 'write', agent: b }, { isError: false })
  h2('agent/turn-stopping', stopping(b))
  assert.equal(b.steered[0].content[0].text, 'Update HANDOFF.md now.')
}

// Agent disposal clears state without throwing.
{
  const h = harness()
  const a = agent({ id: 'test-dispose' })
  h('tools/result', { name: 'write', agent: a }, { isError: false })
  h('agent/disposed', { agent: a })
  h('agent/turn-stopping', stopping(a))
  assert.equal(a.steered.length, 0)
}

console.log('handover-nudge tests: all assertions passed')
