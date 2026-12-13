// SPDX-FileCopyrightText: 2026 Gary Frattarola <garyf@parkviewlab.ai>
// SPDX-License-Identifier: AGPL-3.0-or-later

// The Claude Code plugin (R6.10): the copy made at each start, the state read
// from Claude Code's files, finding `claude`, the commands, and that Scrinotia
// writes nothing under Claude Code's configuration folder.

import { describe, it, expect, vi } from 'vitest'
import { mkdtemp, mkdir, writeFile, readFile, readdir, stat, chmod } from 'node:fs/promises'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import {
  writeMarketplace,
  pluginStatus,
  marketplaceStatus,
  findClaude,
  isRunnable,
  commandPlan,
  commandTexts,
  actionFor,
  runCommands,
  claudeConfigDir,
  PLUGIN_ID,
} from '../src/main/agentPlugin.js'

// The file system's writes, in order, so that the atomicity test can see how
// a file reaches its place. Everything passes through to the real functions.
const fsCalls = vi.hoisted(() => [])
vi.mock('node:fs/promises', async (importOriginal) => {
  const fs = await importOriginal()
  return {
    ...fs,
    writeFile: (f, ...rest) => (fsCalls.push(['write', String(f)]), fs.writeFile(f, ...rest)),
    rename: (a, b) => (fsCalls.push(['rename', String(a), String(b)]), fs.rename(a, b)),
  }
})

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

  it('is atomic: every file is written under a temporary name and moved into place', async () => {
    const to = await tmp()
    await writeMarketplace(shipped, '1.0.0', to)
    fsCalls.length = 0
    await writeMarketplace(shipped, '2.0.0', to) // over an existing copy
    const writes = fsCalls.filter((c) => c[0] === 'write').map((c) => c[1])
    expect(writes.length).toBeGreaterThan(0) // the two manifests changed, so something was written
    for (const w of writes) {
      expect(w).toMatch(/\.tmp-/) // never straight onto the file a reader opens
      const at = fsCalls.findIndex((c) => c[0] === 'write' && c[1] === w)
      const moved = fsCalls.slice(at + 1).find((c) => c[0] === 'rename' && c[1] === w)
      expect(moved, `${w} is moved into place`).toBeTruthy()
      expect(moved[2]).not.toMatch(/\.tmp-/)
    }
  })

  it('removes the folders it leaves empty, but not the target itself', async () => {
    const to = await tmp()
    await mkdir(join(to, 'scrinotia', 'skills', 'old', 'deeper'), { recursive: true })
    await writeFile(join(to, 'scrinotia', 'skills', 'old', 'deeper', 'SKILL.md'), 'x')
    await writeMarketplace(shipped, '1.0.0', to)
    const dirs = (await readdir(to, { withFileTypes: true, recursive: true })).filter((d) => d.isDirectory()).map((d) => join(d.parentPath, d.name).slice(to.length + 1))
    expect(dirs).not.toContain(join('scrinotia', 'skills', 'old'))
    expect(dirs).not.toContain(join('scrinotia', 'skills', 'old', 'deeper'))
    expect(dirs).toContain(join('scrinotia', 'skills', 'scrinotia-search-report'))
  })
})

async function claudeDir({ installed, settings, scope = 'user', marketplaces } = {}) {
  const d = await tmp()
  await mkdir(join(d, 'plugins'), { recursive: true })
  if (installed) await writeFile(join(d, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: { [PLUGIN_ID]: [{ scope, version: installed }] } }))
  if (settings) await writeFile(join(d, 'settings.json'), JSON.stringify(settings))
  if (marketplaces) await writeFile(join(d, 'plugins', 'known_marketplaces.json'), JSON.stringify(marketplaces))
  return d
}

describe('pluginStatus', () => {
  it('is ok when the app version is installed', async () => {
    expect(await pluginStatus('1.2.0', await claudeDir({ installed: '1.2.0', settings: {} }))).toEqual({ state: 'ok', disabled: false, installedVersion: '1.2.0', version: '1.2.0' })
  })
  it('is missing when nothing is installed, with no file at all, or with an unreadable one', async () => {
    expect((await pluginStatus('1.2.0', await claudeDir())).state).toBe('missing')
    expect((await pluginStatus('1.2.0', join(await tmp(), 'absent'))).state).toBe('missing')
    const d = await claudeDir()
    await writeFile(join(d, 'plugins', 'installed_plugins.json'), '{not json')
    expect((await pluginStatus('1.2.0', d)).state).toBe('missing')
  })
  it('is version when installed at an older version', async () => {
    expect(await pluginStatus('1.2.0', await claudeDir({ installed: '1.1.0' }))).toEqual({ state: 'version', disabled: false, installedVersion: '1.1.0', version: '1.2.0' })
  })
  it('is newer, not version, when installed at a later version than the app\'s', async () => {
    expect((await pluginStatus('1.2.0', await claudeDir({ installed: '1.3.0' }))).state).toBe('newer')
    expect((await pluginStatus('1.2.0', await claudeDir({ installed: '1.2.1' }))).state).toBe('newer')
    expect((await pluginStatus('1.2.1-dev0', await claudeDir({ installed: '1.2.0' }))).state).toBe('version')
  })
  it('is disabled, besides its version, when settings.json turns it off', async () => {
    const off = { enabledPlugins: { [PLUGIN_ID]: false } }
    expect(await pluginStatus('1.2.0', await claudeDir({ installed: '1.2.0', settings: off }))).toMatchObject({ state: 'ok', disabled: true })
    expect(await pluginStatus('1.2.0', await claudeDir({ installed: '1.1.0', settings: off }))).toMatchObject({ state: 'version', disabled: true })
  })
  it('counts only an install for the user: a project or local one alone is missing', async () => {
    expect((await pluginStatus('1.2.0', await claudeDir({ installed: '1.2.0', scope: 'project' }))).state).toBe('missing')
    expect((await pluginStatus('1.2.0', await claudeDir({ installed: '1.2.0', scope: 'local' }))).state).toBe('missing')
  })
})

describe('marketplaceStatus', () => {
  const folder = join('/data', 'claude-plugin')
  const entry = (path) => ({ scrinotia: { source: { source: 'directory', path }, installLocation: path } })
  it('is absent when Claude Code has no marketplace of the name, or no file', async () => {
    expect((await marketplaceStatus(folder, await claudeDir())).state).toBe('absent')
    expect((await marketplaceStatus(folder, await claudeDir({ marketplaces: { other: { source: { path: folder } } } }))).state).toBe('absent')
    expect((await marketplaceStatus(folder, join(await tmp(), 'nowhere'))).state).toBe('absent')
  })
  it('is same when it points at the folder, however the path is written', async () => {
    expect(await marketplaceStatus(folder, await claudeDir({ marketplaces: entry(folder) }))).toEqual({ state: 'same', path: folder })
    expect((await marketplaceStatus(folder, await claudeDir({ marketplaces: entry(folder + '/') }))).state).toBe('same')
  })
  it('is elsewhere when it points at another folder, or at a source that is not a folder', async () => {
    expect(await marketplaceStatus(folder, await claudeDir({ marketplaces: entry('/old/place') }))).toEqual({ state: 'elsewhere', path: '/old/place' })
    const github = { scrinotia: { source: { source: 'github', repo: 'a/b' } } }
    expect(await marketplaceStatus(folder, await claudeDir({ marketplaces: github }))).toEqual({ state: 'elsewhere', path: null })
  })
  it('compares Windows paths without regard to case', async () => {
    const d = await claudeDir({ marketplaces: entry('C:\\Users\\A\\Claude-Plugin') })
    expect((await marketplaceStatus('c:\\users\\a\\claude-plugin', d, 'win32')).state).toBe('same')
    expect((await marketplaceStatus('/data/claude-plugin', await claudeDir({ marketplaces: entry('/DATA/claude-plugin') }), 'linux')).state).toBe('elsewhere')
  })
})

describe('claudeConfigDir', () => {
  it('is CLAUDE_CONFIG_DIR where set, else .claude in the home folder', () => {
    expect(claudeConfigDir({ CLAUDE_CONFIG_DIR: '/x/cfg' }, '/home/a')).toBe('/x/cfg')
    expect(claudeConfigDir({}, '/home/a')).toBe(join('/home/a', '.claude'))
  })
})

describe.skipIf(process.platform === 'win32')('findClaude', () => {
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
})

describe('isRunnable', () => {
  it('runs only what it can run without a shell', () => {
    expect(isRunnable('/usr/local/bin/claude', 'darwin')).toBe(true)
    expect(isRunnable('C:\\n\\claude.exe', 'win32')).toBe(true)
    expect(isRunnable('C:\\n\\claude.cmd', 'win32')).toBe(false)
    expect(isRunnable(null, 'linux')).toBe(false)
  })
})

describe('the commands', () => {
  const add = ['plugin', 'marketplace', 'add', '/data/claude-plugin']
  const refresh = ['plugin', 'marketplace', 'update', 'scrinotia']
  const remove = ['plugin', 'marketplace', 'remove', 'scrinotia']
  const install = ['plugin', 'install', 'scrinotia@scrinotia']
  const update = ['plugin', 'update', 'scrinotia@scrinotia']
  it('install: add the folder where Claude Code has no such marketplace, refresh it where it points at the folder, move it where it points elsewhere', () => {
    expect(commandPlan('install', '/data/claude-plugin', 'absent')).toEqual([add, install])
    expect(commandPlan('install', '/data/claude-plugin', 'same')).toEqual([refresh, install])
    expect(commandPlan('install', '/data/claude-plugin', 'elsewhere')).toEqual([remove, add, install])
  })
  it('update: refresh from the folder Scrinotia keeps, whichever way Claude Code has the marketplace', () => {
    expect(commandPlan('update', '/data/claude-plugin', 'same')).toEqual([refresh, update])
    expect(commandPlan('update', '/data/claude-plugin', 'absent')).toEqual([add, update])
    expect(commandPlan('update', '/data/claude-plugin', 'elsewhere')).toEqual([remove, add, install])
    expect(commandPlan('update', '/data/claude-plugin', 'elsewhere', true)).toEqual([remove, add, install, ['plugin', 'disable', 'scrinotia@scrinotia']])
    expect(commandPlan('update', '/data/claude-plugin', 'same', true)).toEqual([refresh, update])
  })
  it('are listed as text, with the move', () => {
    expect(commandTexts('/data/claude-plugin', 'linux')).toEqual({
      install: 'claude plugin marketplace add /data/claude-plugin\nclaude plugin install scrinotia@scrinotia',
      update: 'claude plugin marketplace update scrinotia\nclaude plugin update scrinotia@scrinotia',
      move: 'claude plugin marketplace remove scrinotia\nclaude plugin marketplace add /data/claude-plugin\nclaude plugin install scrinotia@scrinotia',
    })
  })
  it('quote a folder whose name has a space, as macOS\'s Application Support does', () => {
    expect(commandTexts('/Users/a/Library/Application Support/Scrinotia/claude-plugin', 'darwin').install.split('\n')[0]).toBe("claude plugin marketplace add '/Users/a/Library/Application Support/Scrinotia/claude-plugin'")
    expect(commandTexts('C:\\Users\\a b\\AppData\\Roaming\\Scrinotia\\claude-plugin', 'win32').install.split('\n')[0]).toBe('claude plugin marketplace add "C:\\Users\\a b\\AppData\\Roaming\\Scrinotia\\claude-plugin"')
  })
  it('quote what a POSIX shell reads specially: a backslash, a dollar, a quote', () => {
    const first = (folder) => commandTexts(folder, 'linux').install.split('\n')[0]
    expect(first('/a/b\\c')).toBe("claude plugin marketplace add '/a/b\\c'")
    expect(first('/a/$HOME')).toBe("claude plugin marketplace add '/a/$HOME'")
    expect(first("/a/it's")).toBe("claude plugin marketplace add '/a/it'\\''s'")
  })
  it('quote on Windows a path with a % (which cmd.exe expands even then) as well as one with a space', () => {
    expect(commandTexts('C:\\u\\100%\\p', 'win32').install.split('\n')[0]).toBe('claude plugin marketplace add "C:\\u\\100%\\p"')
    expect(commandTexts('C:\\u\\plain\\p', 'win32').install.split('\n')[0]).toBe('claude plugin marketplace add C:\\u\\plain\\p')
  })
  it('are chosen by the plugin\'s state: install when missing, update when older, nothing else', () => {
    expect(['missing', 'version', 'ok', 'newer'].map((st) => actionFor(st, 'same'))).toEqual(['install', 'update', null, null])
    expect(['missing', 'version', 'ok', 'newer'].map((st) => actionFor(st, 'elsewhere'))).toEqual(['install', 'update', 'update', null])
  })
})

describe.skipIf(process.platform === 'win32')('runCommands', () => {
  it('runs each command in turn without a shell, and returns what they print', async () => {
    const calls = []
    const runCommand = async (file, args, opts) => (calls.push({ file, args, opts }), { err: null, stdout: `ran ${args[1]}\n`, stderr: '' })
    const r = await runCommands('/x/bin/claude', commandPlan('install', '/f', 'absent'), { runCommand, env: { PATH: '/bin' } })
    expect(r.ok).toBe(true)
    expect(r.output).toBe('$ claude plugin marketplace add /f\nran marketplace\n$ claude plugin install scrinotia@scrinotia\nran install\n')
    expect(calls.map((c) => c.file)).toEqual(['/x/bin/claude', '/x/bin/claude'])
    expect(calls[0].opts.shell).toBeUndefined()
    expect(calls[0].opts.env.PATH.split(':')[0]).toBe('/x/bin')
  })
  it('stops at the first command that fails and says so', async () => {
    const calls = []
    const runCommand = async (file, args) => (calls.push(args), { err: new Error('exit 1'), stdout: '', stderr: 'no such marketplace\n' })
    const r = await runCommands('/x/claude', commandPlan('update', '/f', 'same'), { runCommand })
    expect(r.ok).toBe(false)
    expect(calls).toHaveLength(1)
    expect(r.output).toContain('no such marketplace')
    expect(r.output).toContain('Failed: exit 1')
  })
  it('reports the first line of a failed command\'s error output, not its progress on standard output', async () => {
    const runCommand = async () => ({ err: new Error('Command failed'), stdout: 'Installing plugin…\n', stderr: 'Plugin not found in marketplace\nmore detail\n' })
    const r = await runCommands('/x/claude', [['plugin', 'install', 'x']], { runCommand })
    expect(r.results).toEqual([{ args: 'plugin install x', ok: false, error: 'Plugin not found in marketplace' }])
  })
  it('reports a command stopped by its time limit as such', async () => {
    const err = Object.assign(new Error('Command failed'), { killed: true, signal: 'SIGTERM' })
    const runCommand = async () => ({ err, stdout: 'Installing plugin…\n', stderr: '' })
    const r = await runCommands('/x/claude', [['plugin', 'install', 'x']], { runCommand })
    expect(r.results[0].error).toBe('stopped (SIGTERM)')
  })
  it('closes the command\'s standard input, so that a prompt reads end-of-file and cannot hang it', async () => {
    const dir = await tmp()
    const claude = join(dir, 'claude')
    // Reads its input to the end before answering: with an open input it would wait for ever.
    await writeFile(claude, '#!/bin/sh\ncat >/dev/null\necho "read to the end"\n')
    await chmod(claude, 0o755)
    const r = await runCommands(claude, [['plugin', 'update', 'x']])
    expect(r).toEqual({ ok: true, output: '$ claude plugin update x\nread to the end\n', results: [{ args: 'plugin update x', ok: true }] })
  })
})
