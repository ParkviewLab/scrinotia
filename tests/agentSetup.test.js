// SPDX-FileCopyrightText: 2026 Gary Frattarola <garyf@parkviewlab.ai>
// SPDX-License-Identifier: AGPL-3.0-or-later

// Agent Set-up as wired into the app (R6.10), with Electron stood in for: the
// copy at start from the shipped plugin at the version package.json gives, the
// commands Install runs for each state of Claude Code's files, the retry of a
// failed copy, and that nothing but a command run through `claude` changes the
// fake Claude configuration folder. The stand-in `claude` is a script that
// logs its arguments and touches a file in that folder whenever it is run, so
// a code path that ran it by mistake would be caught.
//
// Every path is under a temporary HOME; PATH is cut down so that no real
// `claude` can be found.

import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { mkdtemp, mkdir, writeFile, readFile, readdir, stat, chmod } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'

const repo = join(__dirname, '..')
const fake = vi.hoisted(() => ({ appPath: '', userData: '' }))
vi.mock('electron', () => ({
  // Electron's getVersion reads the application's package.json; so does this.
  app: {
    isPackaged: false,
    getAppPath: () => fake.appPath,
    getPath: () => fake.userData,
    getVersion: () => JSON.parse(readFileSync(join(fake.appPath || process.cwd(), 'package.json'), 'utf8')).version,
  },
  BrowserWindow: class {},
  ipcMain: { handle() {} },
  shell: {},
}))

const { installAgentPlugin, currentState, performInstall } = await import('../src/main/agentSetup.js')
const { PLUGIN_ID } = await import('../src/main/agentPlugin.js')
const version = JSON.parse(readFileSync(join(repo, 'package.json'), 'utf8')).version

async function treeOf(dir) {
  const out = {}
  for (const d of await readdir(dir, { withFileTypes: true, recursive: true }).catch(() => [])) {
    const f = join(d.parentPath, d.name)
    out[f] = d.isFile() ? `${(await stat(f)).mtimeMs}:${await readFile(f, 'utf8')}` : 'dir'
  }
  return out
}

describe.skipIf(process.platform === 'win32')('Agent Set-up', () => {
  let home, config, log, saved
  const settle = async ({ installed, marketplace } = {}) => {
    await mkdir(join(config, 'plugins'), { recursive: true })
    if (installed) await writeFile(join(config, 'plugins', 'installed_plugins.json'), JSON.stringify({ version: 2, plugins: { [PLUGIN_ID]: [{ scope: 'user', version: installed }] } }))
    if (marketplace) await writeFile(join(config, 'plugins', 'known_marketplaces.json'), JSON.stringify({ scrinotia: { source: { source: 'directory', path: marketplace } } }))
  }
  const ran = async () => (await readFile(log, 'utf8').catch(() => '')).split('\n').filter(Boolean)

  beforeEach(async () => {
    home = await mkdtemp(join(tmpdir(), 'scrinotia-home-'))
    config = join(home, '.claude')
    log = join(home, 'claude.log')
    fake.appPath = repo
    fake.userData = join(home, 'data')
    await mkdir(config, { recursive: true })
    await mkdir(join(home, '.local', 'bin'), { recursive: true })
    const claude = join(home, '.local', 'bin', 'claude')
    await writeFile(claude, `#!/bin/sh\ncat >/dev/null\necho "$@" >> "${log}"\ntouch "${config}/touched"\n`)
    await chmod(claude, 0o755)
    saved = { HOME: process.env.HOME, PATH: process.env.PATH, CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR }
    process.env.HOME = home
    process.env.PATH = '/usr/bin:/bin'
    process.env.CLAUDE_CONFIG_DIR = config
  })
  afterEach(() => {
    for (const [k, v] of Object.entries(saved)) v === undefined ? delete process.env[k] : (process.env[k] = v)
  })

  it('copies the shipped plugin at start, at the version package.json gives', async () => {
    await installAgentPlugin()
    const plugin = JSON.parse(await readFile(join(fake.userData, 'claude-plugin', 'scrinotia', '.claude-plugin', 'plugin.json'), 'utf8'))
    const market = JSON.parse(await readFile(join(fake.userData, 'claude-plugin', '.claude-plugin', 'marketplace.json'), 'utf8'))
    expect(version).toMatch(/^\d+\.\d+\.\d+/)
    expect(plugin.version).toBe(version)
    expect(market.plugins[0].version).toBe(version)
    const skill = join('scrinotia', 'skills', 'scrinotia-search-report', 'SKILL.md')
    expect(await readFile(join(fake.userData, 'claude-plugin', skill), 'utf8')).toBe(await readFile(join(repo, 'plugin', skill), 'utf8'))
  })

  it('reads the state without touching Claude Code\'s folder, and finds the stand-in claude', async () => {
    await settle({ installed: '0.0.1' })
    const before = await treeOf(config)
    await installAgentPlugin()
    const state = await currentState()
    expect(state.claude).toEqual({ path: join(home, '.local', 'bin', 'claude'), runnable: true })
    expect(state.configDir).toBe(config)
    expect(state.plugin.state).toBe('version')
    expect(state.action).toBe('update')
    expect(state.folder.startsWith(config)).toBe(false)
    expect(await treeOf(config)).toEqual(before)
    expect(await ran()).toEqual([]) // finding claude does not run it
  })

  it('Install: adds the folder and installs where Claude Code has no marketplace of the name', async () => {
    await settle()
    await installAgentPlugin()
    const folder = (await currentState()).folder
    const r = await performInstall()
    expect(r.ok).toBe(true)
    expect(await ran()).toEqual([`plugin marketplace add ${folder}`, 'plugin install scrinotia@scrinotia'])
  })

  it('Install: refreshes the marketplace first where it already points at the folder', async () => {
    await installAgentPlugin()
    await settle({ marketplace: join(fake.userData, 'claude-plugin') })
    await performInstall()
    expect(await ran()).toEqual(['plugin marketplace update scrinotia', 'plugin install scrinotia@scrinotia'])
  })

  it('Install: removes and adds again a marketplace that points elsewhere', async () => {
    await installAgentPlugin()
    await settle({ marketplace: '/old/place' })
    const folder = (await currentState()).folder
    await performInstall()
    expect(await ran()).toEqual(['plugin marketplace remove scrinotia', `plugin marketplace add ${folder}`, 'plugin install scrinotia@scrinotia'])
  })

  it('Update: refreshes from the folder, or moves the marketplace first when it points elsewhere', async () => {
    await installAgentPlugin()
    const folder = (await currentState()).folder
    await settle({ installed: '0.0.1', marketplace: folder })
    await performInstall()
    expect(await ran()).toEqual(['plugin marketplace update scrinotia', 'plugin update scrinotia@scrinotia'])
    await writeFile(log, '')
    await settle({ installed: '0.0.1', marketplace: '/old/place' })
    await performInstall()
    expect(await ran()).toEqual(['plugin marketplace remove scrinotia', `plugin marketplace add ${folder}`, 'plugin install scrinotia@scrinotia'])
  })

  it('runs nothing where there is nothing to do', async () => {
    await installAgentPlugin()
    await settle({ installed: version })
    const r = await performInstall()
    expect(r.ok).toBe(false)
    expect(await ran()).toEqual([])
  })

  it('tries the copy again at Install when the copy at start failed', async () => {
    fake.appPath = join(home, 'no-such-app')
    await installAgentPlugin().catch(() => {})
    await expect(stat(join(fake.userData, 'claude-plugin'))).rejects.toThrow()
    fake.appPath = repo
    await settle()
    // The shipped plugin is read from the app's folder, whose package.json gives the version.
    const r = await performInstall()
    expect(r.ok).toBe(true)
    expect((await stat(join(fake.userData, 'claude-plugin', '.claude-plugin', 'marketplace.json'))).isFile()).toBe(true)
    expect(await ran()).toHaveLength(2)
  })

  it('writes nothing in Claude Code\'s folder except through the commands it runs', async () => {
    await settle({ installed: '0.0.1', marketplace: '/old/place' })
    const before = await treeOf(config)
    // Every path but running claude: copying, reading, finding, and listing the commands.
    await installAgentPlugin()
    await installAgentPlugin()
    await currentState()
    expect(await treeOf(config)).toEqual(before)
    expect(Object.keys(await treeOf(config))).not.toContain(join(config, 'touched'))
    // Running the commands is what reaches the folder: here the stand-in touches it,
    // which shows that the check above would have caught a run made anywhere else.
    await performInstall()
    expect(Object.keys(await treeOf(config))).toContain(join(config, 'touched'))
  })
})
