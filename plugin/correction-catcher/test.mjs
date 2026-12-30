import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { apply, resolvePluginRoot } from './index.js'

const WORKSPACE = process.cwd()
const OTHER = join(WORKSPACE, 'not-this-workspace')
const HERE = dirname(fileURLToPath(import.meta.url))

// Root inference from physical install layout; explicit YOS_ROOT wins; repo copy stays neutral.
{
  const synthetic = join(tmpdir(), 'cc-portable-root')
  const installedUrl = pathToFileURL(join(synthetic, 'tools', 'dsh-plugins', 'correction-catcher', 'index.js')).href
  assert.equal(resolvePluginRoot({ pluginUrl: installedUrl, env: {} }), resolve(synthetic))
  assert.equal(resolvePluginRoot({ pluginUrl: installedUrl, env: { YOS_ROOT: OTHER } }), resolve(OTHER))
  const repoUrl = pathToFileURL(join(HERE, 'index.js')).href
  assert.equal(resolvePluginRoot({ pluginUrl: repoUrl, env: {} }), '')
}

function harness(optionConfig = { workspace: WORKSPACE }) {
  const listeners = new Map()
  const sections = []
  const ctx = {
    systemPrompt: { section: (s) => sections.push(s) },
    on(name, fn) {
      if (!listeners.has(name)) listeners.set(name, [])
      listeners.get(name).push(fn)
      return () => {}
    },
  }
  apply(ctx, optionConfig)
  return {
    sections,
    async preStep(payload) {
      for (const fn of listeners.get('agent/pre-step') || []) {
        return await fn(payload, async () => ({ kind: 'proceed', messages: payload.messages }))
      }
      throw new Error('no pre-step handler')
    },
  }
}

function userMessage(text, id = 'u1') {
  return {
    id,
    role: 'user',
    content: [{ type: 'text', text }],
    source: { kind: 'user' },
  }
}

function agent({ cwd = WORKSPACE, origin } = {}) {
  const header = { cwd }
  if (origin) header.origin = origin
  return { id: 'test-session', session: { header } }
}

// default Chinese trigger, insertion after the user message, system prompt section
{
  const h = harness()
  const m = userMessage('你记错了，这件事不是这样的')
  const a = agent()
  const d = await h.preStep({ agent: a, messages: [m] })
  assert.equal(d.kind, 'proceed')
  assert.equal(d.messages.length, 2)
  assert.equal(d.messages[1].source.kind, 'correction-catcher')
  assert.equal(d.messages[1].role, 'user')
  assert.ok(h.sections.some((s) => s.name === 'correction-catcher'))

  // a notice already present means no duplicate
  const again = await h.preStep({ agent: a, messages: [m], })
  assert.equal(again.messages.length, 2)
  const withNotice = await h.preStep({ agent: a, messages: d.messages })
  assert.equal(withNotice.messages.filter((x) => x.source.kind === 'correction-catcher').length, 1)
}

// ordinary question, long text, wrong workspace, subagent -> no insert
{
  const h = harness()
  for (const [label, msg, a] of [
    ['ordinary', userMessage('今天天气怎么样？', 'u2'), agent()],
    ['long', userMessage('不是' + '啊'.repeat(500), 'u3'), agent()],
    ['other', userMessage('你搞错了', 'u4'), agent({ cwd: OTHER })],
    ['subagent', userMessage('你搞错了', 'u5'), agent({ origin: 'subagent' })],
  ]) {
    const d = await h.preStep({ agent: a, messages: [msg] })
    assert.equal(d.messages.length, 1, label)
  }
}

// extraPatterns, disabling defaults, custom reminder
{
  const h = harness({ workspace: '', includeDefaultPatterns: false, extraPatterns: ['That is not right'], reminder: 'STOP: correct yourself.' })
  const wrong = userMessage('That is not right at all', 'u6')
  const d = await h.preStep({ agent: agent({ cwd: OTHER }), messages: [wrong] })
  assert.equal(d.messages.length, 2)
  assert.equal(d.messages[1].content[0].text, 'STOP: correct yourself.')

  const h2 = harness({ workspace: '', includeDefaultPatterns: false })
  const cn = userMessage('你搞错了', 'u7')
  assert.equal((await h2.preStep({ agent: agent(), messages: [cn] })).messages.length, 1)
}

// optional log: disabled by default, writes the trimmed text only when configured
{
  const dir = mkdtempSync(join(tmpdir(), 'correction-catcher-test-'))
  const log = join(dir, 'corrections.log')
  try {
    const h = harness({ workspace: '', logFile: log })
    await h.preStep({ agent: agent(), messages: [userMessage('你记错了：甲不是乙。', 'u8')] })
    assert.ok(existsSync(log))
    assert.match(readFileSync(log, 'utf8'), /你记错了：甲不是乙。/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

console.log('correction-catcher tests: all assertions passed')
