// SPDX-FileCopyrightText: 2026 Gary Frattarola <garyf@parkviewlab.ai>
// SPDX-License-Identifier: AGPL-3.0-or-later

// The Claude Code plugin (R6.10): the copy made at each start, the state read
// from Claude Code's files, finding `claude`, the commands, and that Scrinotia
// writes nothing under Claude Code's configuration folder.

import { describe, it, expect } from 'vitest'
import { mkdtemp, mkdir, writeFile, readFile, readdir, stat, chmod } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  writeMarketplace,
  pluginStatus,
  findClaude,
  isRunnable,
  commandArgs,
  commandTexts,
  actionFor,
  runCommands,
  claudeConfigDir,
  PLUGIN_ID,
} from '../src/main/agentPlugin.js'

const shipped = join(__dirname, '..', 'plugin')
const tmp = () => mkdtemp(join(tmpdir(), 'scrinotia-agent-'))
const json = async (file) => JSON.parse(await readFile(file, 'utf8'))

// Every file under a folder with its modification time and bytes.
async function snapshot(dir) {
  const out = {}
  for (const d of await readdir(dir, { withFileTypes: true, recursive: true }))
    if (d.isFile()) {
      const f = join(d.parentPath, d.name)
      out[f] = `${(await stat(f)).mtimeMs}:${await readFile(f, 'utf8')}`
    }
  return out
}

describe('the shipped plugin', () => {
  it('is a marketplace and a plugin both named scrinotia, with no version typed in', async () => {
    const market = await json(join(shipped, '.claude-plugin', 'marketplace.json'))
    const plugin = await json(join(shipped, 'scrinotia', '.claude-plugin', 'plugin.json'))
    expect(market).toMatchObject({ name: 'scrinotia', plugins: [{ name: 'scrinotia', source: './scrinotia' }] })
    expect(plugin.name).toBe('scrinotia')
    expect(plugin.version).toBeUndefined()
    expect(market.plugins[0].version).toBeUndefined()
  })
})

describe('writeMarketplace', () => {
  it('writes the plugin and the marketplace at the given version', async () => {
    const to = await tmp()
    await writeMarketplace(shipped, '9.8.7', to)
    expect((await json(join(to, 'scrinotia', '.claude-plugin', 'plugin.json'))).version).toBe('9.8.7')
    expect((await json(join(to, '.claude-plugin', 'marketplace.json'))).plugins[0]).toMatchObject({ name: 'scrinotia', source: './scrinotia', version: '9.8.7' })
    const skill = join('scrinotia', 'skills', 'scrinotia-search-report', 'SKILL.md')
    expect(await readFile(join(to, skill), 'utf8')).toBe(await readFile(join(shipped, skill), 'utf8'))
  })

  it('takes the version of the app: package.json, not a typed one', async () => {
    const to = await tmp()
    const { version } = await json(join(__dirname, '..', 'package.json'))
    await writeMarketplace(shipped, version, to)
    expect((await json(join(to, 'scrinotia', '.claude-plugin', 'plugin.json'))).version).toBe(version)
  })

  it('is idempotent: a second copy rewrites nothing, and a new version rewrites the manifests only', async () => {
    const to = await tmp()
    await writeMarketplace(shipped, '1.0.0', to)
    const first = await snapshot(to)
    await new Promise((r) => setTimeout(r, 20))
    await writeMarketplace(shipped, '1.0.0', to)
    expect(await snapshot(to)).toEqual(first)
    await writeMarketplace(shipped, '1.1.0', to)
    const second = await snapshot(to)
    const changed = Object.keys(first).filter((f) => second[f] !== first[f])
    expect(changed.map((f) => f.slice(to.length + 1)).sort()).toEqual([join('.claude-plugin', 'marketplace.json'), join('scrinotia', '.claude-plugin', 'plugin.json')])
  })

  it('removes a file no longer shipped and leaves no temporary file', async () => {
    const to = await tmp()
    await mkdir(join(to, 'scrinotia', 'skills', 'old'), { recursive: true })
    await writeFile(join(to, 'scrinotia', 'skills', 'old', 'SKILL.md'), 'x')
    await writeFile(join(to, 'scrinotia', 'stale.tmp-1'), 'x')
    await writeMarketplace(shipped, '1.0.0', to)
    const left = Object.keys(await snapshot(to)).map((f) => f.slice(to.length + 1))
    expect(left.some((f) => f.includes('old'))).toBe(false)
    expect(left.some((f) => f.includes('.tmp-'))).toBe(false)
  })

  it('is atomic: each file is moved into place from a temporary name', async () => {
    // A copy made over an existing one never leaves the target without content:
    // the old bytes stay until the rename, so a reader sees one version or the other.
    const to = await tmp()
    await writeMarketplace(shipped, '1.0.0', to)
    const manifest = join(to, 'scrinotia', '.claude-plugin', 'plugin.json')
    const writes = []
    const reader = setInterval(() => writes.push(readFile(manifest, 'utf8').then((t) => JSON.parse(t).version)), 0)
    await writeMarketplace(shipped, '2.0.0', to)
    clearInterval(reader)
    for (const v of await Promise.all(writes)) expect(['1.0.0', '2.0.0']).toContain(v)
  })
})

async function claudeDir({ installed, settings, scope = 'user' } = {}) {
  const d = await tmp()
  await mkdir(join(d, 'plugins'), { recursive: true })
  if (installed) await writeFile(join(d, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: { [PLUGIN_ID]: [{ scope, version: installed }] } }))
  if (settings) await writeFile(join(d, 'settings.json'), JSON.stringify(settings))
  return d
}

describe('pluginStatus', () => {
  it('is ok when the app version is installed', async () => {
    expect(await pluginStatus('1.2.0', await claudeDir({ installed: '1.2.0', settings: {} }))).toEqual({ state: 'ok', installedVersion: '1.2.0', version: '1.2.0' })
  })
  it('is missing when nothing is installed, with no file at all, or with an unreadable one', async () => {
    expect((await pluginStatus('1.2.0', await claudeDir())).state).toBe('missing')
    expect((await pluginStatus('1.2.0', join(await tmp(), 'absent'))).state).toBe('missing')
    const d = await claudeDir()
    await writeFile(join(d, 'plugins', 'installed_plugins.json'), '{not json')
    expect((await pluginStatus('1.2.0', d)).state).toBe('missing')
  })
  it('is disabled when settings.json turns it off', async () => {
    expect(await pluginStatus('1.2.0', await claudeDir({ installed: '1.2.0', settings: { enabledPlugins: { [PLUGIN_ID]: false } } }))).toMatchObject({ state: 'disabled', installedVersion: '1.2.0' })
  })
  it('is version when installed at another version', async () => {
    expect(await pluginStatus('1.2.0', await claudeDir({ installed: '1.1.0' }))).toEqual({ state: 'version', installedVersion: '1.1.0', version: '1.2.0' })
  })
  it('reads an install of another scope when there is no user one', async () => {
    expect((await pluginStatus('1.2.0', await claudeDir({ installed: '1.2.0', scope: 'project' }))).state).toBe('ok')
  })
})

describe('claudeConfigDir', () => {
  it('is CLAUDE_CONFIG_DIR where set, else .claude in the home folder', () => {
    expect(claudeConfigDir({ CLAUDE_CONFIG_DIR: '/x/cfg' }, '/home/a')).toBe('/x/cfg')
    expect(claudeConfigDir({}, '/home/a')).toBe(join('/home/a', '.claude'))
  })
})

describe('findClaude', () => {
  const at = (...present) => async (p) => present.includes(p)
  const home = '/home/a'
  it('finds claude on the PATH', async () => {
    expect(await findClaude({ platform: 'linux', env: { PATH: '/bin:/opt/x' }, home, exists: at('/opt/x/claude') })).toBe('/opt/x/claude')
  })
  it('looks in the places Claude Code installs to when the PATH is minimal', async () => {
    for (const p of [join(home, '.local', 'bin', 'claude'), join(home, '.claude', 'local', 'claude'), '/opt/homebrew/bin/claude', '/usr/local/bin/claude'])
      expect(await findClaude({ platform: 'darwin', env: { PATH: '/usr/bin:/bin' }, home, exists: at(p) })).toBe(p)
  })
  it('is null when it is nowhere', async () => {
    expect(await findClaude({ platform: 'darwin', env: { PATH: '/usr/bin' }, home, exists: at() })).toBeNull()
  })
  it('on Windows asks where, preferring an .exe, then looks in the usual places', async () => {
    const where = async () => ({ err: null, stdout: 'C:\\n\\claude.cmd\r\nC:\\n\\claude.exe\r\n', stderr: '' })
    expect(await findClaude({ platform: 'win32', env: {}, home: 'C:\\u', exists: at('C:\\n\\claude.cmd', 'C:\\n\\claude.exe'), runCommand: where })).toBe('C:\\n\\claude.exe')
    const none = async () => ({ err: new Error('not found'), stdout: '', stderr: '' })
    const found = await findClaude({ platform: 'win32', env: {}, home: 'C:\\u', exists: async (p) => p.endsWith('claude.exe') && p.includes('.local'), runCommand: none })
    expect(found).toMatch(/\.local.*claude\.exe$/)
  })
  it('runs only what it can run without a shell', () => {
    expect(isRunnable('/usr/local/bin/claude', 'darwin')).toBe(true)
    expect(isRunnable('C:\\n\\claude.exe', 'win32')).toBe(true)
    expect(isRunnable('C:\\n\\claude.cmd', 'win32')).toBe(false)
    expect(isRunnable(null, 'linux')).toBe(false)
  })
})

describe('the commands', () => {
  it('are Claude Code\'s own, as argument lists and as text', () => {
    expect(commandArgs('/data/claude-plugin')).toEqual({
      install: [['plugin', 'marketplace', 'add', '/data/claude-plugin'], ['plugin', 'install', 'scrinotia@scrinotia']],
      update: [['plugin', 'marketplace', 'update', 'scrinotia'], ['plugin', 'update', 'scrinotia@scrinotia']],
    })
    expect(commandTexts('/data/claude-plugin', 'linux')).toEqual({
      install: 'claude plugin marketplace add /data/claude-plugin\nclaude plugin install scrinotia@scrinotia',
      update: 'claude plugin marketplace update scrinotia\nclaude plugin update scrinotia@scrinotia',
    })
  })
  it('quote a folder whose name has a space, as macOS\'s Application Support does', () => {
    expect(commandTexts('/Users/a/Library/Application Support/Scrinotia/claude-plugin', 'darwin').install.split('\n')[0]).toBe("claude plugin marketplace add '/Users/a/Library/Application Support/Scrinotia/claude-plugin'")
    expect(commandTexts('C:\\Users\\a b\\AppData\\Roaming\\Scrinotia\\claude-plugin', 'win32').install.split('\n')[0]).toBe('claude plugin marketplace add "C:\\Users\\a b\\AppData\\Roaming\\Scrinotia\\claude-plugin"')
  })
  it('are chosen by the plugin\'s state', () => {
    expect([actionFor('missing'), actionFor('version'), actionFor('ok'), actionFor('disabled')]).toEqual(['install', 'update', null, null])
  })
})

describe('runCommands', () => {
  it('runs each command in turn without a shell, and returns what they print', async () => {
    const calls = []
    const runCommand = async (file, args, opts) => (calls.push({ file, args, opts }), { err: null, stdout: `ran ${args[1]}\n`, stderr: '' })
    const r = await runCommands('/x/bin/claude', commandArgs('/f').install, { runCommand, env: { PATH: '/bin' } })
    expect(r.ok).toBe(true)
    expect(r.output).toBe('$ claude plugin marketplace add /f\nran marketplace\n$ claude plugin install scrinotia@scrinotia\nran install\n')
    expect(calls.map((c) => c.file)).toEqual(['/x/bin/claude', '/x/bin/claude'])
    expect(calls[0].opts.shell).toBeUndefined()
    expect(calls[0].opts.env.PATH.split(':')[0]).toBe('/x/bin')
  })
  it('stops at the first command that fails and says so', async () => {
    const calls = []
    const runCommand = async (file, args) => (calls.push(args), { err: new Error('exit 1'), stdout: '', stderr: 'no such marketplace\n' })
    const r = await runCommands('/x/claude', commandArgs('/f').update, { runCommand })
    expect(r.ok).toBe(false)
    expect(calls).toHaveLength(1)
    expect(r.output).toContain('no such marketplace')
    expect(r.output).toContain('Failed: exit 1')
  })
})

describe('Claude Code\'s configuration folder', () => {
  it('is never written: copying, reading, finding and running leave a fake ~/.claude as it was', async () => {
    const home = await tmp()
    const config = join(home, '.claude')
    await mkdir(join(config, 'plugins'), { recursive: true })
    await writeFile(join(config, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: { [PLUGIN_ID]: [{ scope: 'user', version: '0.1.0' }] } }))
    await writeFile(join(config, 'settings.json'), '{}')
    await mkdir(join(home, '.local', 'bin'), { recursive: true })
    // A stand-in for claude that prints its arguments and writes nothing.
    const claude = join(home, '.local', 'bin', 'claude')
    await writeFile(claude, '#!/bin/sh\necho "$@"\n')
    await chmod(claude, 0o755)
    const before = await snapshot(home)
    const saved = process.env.HOME
    process.env.HOME = home
    try {
      const data = join(await tmp(), 'claude-plugin')
      await writeMarketplace(shipped, '1.0.0', data)
      await writeMarketplace(shipped, '1.0.1', data)
      expect((await pluginStatus('1.0.1', claudeConfigDir({}, home))).state).toBe('version')
      const path = await findClaude({ platform: process.platform, env: { PATH: '/nonexistent' }, home })
      expect(path).toBe(claude)
      const r = await runCommands(path, commandArgs(data).update)
      expect(r.ok).toBe(true)
      expect(r.output).toContain('plugin update scrinotia@scrinotia')
    } finally {
      process.env.HOME = saved
    }
    expect(await snapshot(home)).toEqual(before)
  })
})
