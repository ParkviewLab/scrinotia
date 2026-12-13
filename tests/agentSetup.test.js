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
import { mkdtemp, mkdir, writeFile, readFile, readdir, stat, chmod, rm } from 'node:fs/promises'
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

const { installAgentPlugin, currentState, performInstall, runAgentSetup } = await import('../src/main/agentSetup.js')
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

  // `scrinotia --agent-setup` (R6.11). The stand-in claude here also records
  // an install or update as Claude Code would, at the version given.
  describe('--agent-setup', () => {
    const claudeThatInstalls = async (at, { fail } = {}) => {
      const claude = join(home, '.local', 'bin', 'claude')
      const record = `{"version":2,"plugins":{"${PLUGIN_ID}":[{"scope":"user","version":"${at}"}]}}`
      await writeFile(claude, `#!/bin/sh
cat >/dev/null
echo "$@" >> "${log}"
${fail ? `case "$*" in *"${fail}"*) echo "boom: $*" >&2; exit 1;; esac` : ''}
case "$2" in install|update) mkdir -p "${config}/plugins"; echo '${record}' > "${config}/plugins/installed_plugins.json";; esac
case "$2 $3" in "marketplace add") echo "{\\"scrinotia\\":{\\"source\\":{\\"source\\":\\"directory\\",\\"path\\":\\"$4\\"}}}" > "${config}/plugins/known_marketplaces.json";; esac
`)
    }
    const report = (r) => ({ ...JSON.parse(r.line), code: r.code })

    it('installs a missing plugin and reports it current', async () => {
      await settle()
      await claudeThatInstalls(version)
      const r = report(await runAgentSetup())
      const folder = join(fake.userData, 'claude-plugin')
      expect(r).toEqual({
        app: 'scrinotia', appVersion: version, pluginBefore: null, pluginAfter: version, state: 'missing', disabled: false, marketplace: 'absent', action: 'install',
        commands: [{ args: `plugin marketplace add ${folder}`, ok: true }, { args: 'plugin install scrinotia@scrinotia', ok: true }], ok: true, code: 0,
      })
      expect((await stat(join(folder, '.claude-plugin', 'marketplace.json'))).isFile()).toBe(true)
    })

    it('updates an older plugin from the app\'s folder', async () => {
      await settle({ installed: '0.0.1', marketplace: join(fake.userData, 'claude-plugin') })
      await claudeThatInstalls(version)
      const r = report(await runAgentSetup())
      expect(r).toMatchObject({ pluginBefore: '0.0.1', pluginAfter: version, state: 'version', marketplace: 'same', action: 'update', ok: true, code: 0 })
      expect(r.commands.map((c) => c.args)).toEqual(['plugin marketplace update scrinotia', 'plugin update scrinotia@scrinotia'])
    })

    it('runs nothing, and succeeds, where the plugin is current or newer', async () => {
      for (const installed of [version, '999.0.0']) {
        await settle({ installed, marketplace: join(fake.userData, 'claude-plugin') })
        const r = report(await runAgentSetup())
        expect(r).toMatchObject({ pluginBefore: installed, pluginAfter: installed, action: null, commands: [], ok: true, code: 0 })
        expect(r.error).toBeUndefined()
      }
      expect(await ran()).toEqual([])
    })

    it('leaves a plugin turned off as it is, and turns it off again after a move', async () => {
      await settle({ installed: version, marketplace: '/old/place' })
      await writeFile(join(config, 'settings.json'), JSON.stringify({ enabledPlugins: { [PLUGIN_ID]: false } }))
      await claudeThatInstalls(version)
      const r = report(await runAgentSetup())
      expect(r).toMatchObject({ state: 'ok', disabled: true, marketplace: 'elsewhere', action: 'update', ok: true, code: 0 })
      expect(r.commands.map((c) => c.args)).toEqual(['plugin marketplace remove scrinotia', `plugin marketplace add ${join(fake.userData, 'claude-plugin')}`, 'plugin install scrinotia@scrinotia', 'plugin disable scrinotia@scrinotia'])
    })

    it('fails where the move\'s last step, turning the plugin off again, fails', async () => {
      await settle({ installed: version, marketplace: '/old/place' })
      await writeFile(join(config, 'settings.json'), JSON.stringify({ enabledPlugins: { [PLUGIN_ID]: false } }))
      await claudeThatInstalls(version, { fail: 'disable' })
      const r = report(await runAgentSetup())
      expect(r).toMatchObject({ pluginAfter: version, ok: false, code: 1, error: 'The command claude plugin disable scrinotia@scrinotia failed' })
      expect(r.commands.at(-1)).toMatchObject({ args: 'plugin disable scrinotia@scrinotia', ok: false })
    })

    it('fails, running nothing, where Claude Code is not found', async () => {
      await settle()
      await rm(join(home, '.local', 'bin', 'claude'))
      const r = report(await runAgentSetup())
      expect(r).toMatchObject({ state: 'missing', action: 'install', commands: [], ok: false, code: 1 })
      expect(r.error).toMatch(/not found/)
    })

    it('fails, stopping at the command that failed, with its error', async () => {
      await settle()
      await claudeThatInstalls(version, { fail: 'install' })
      const r = report(await runAgentSetup())
      expect(r.ok).toBe(false)
      expect(r.code).toBe(1)
      expect(r.commands).toHaveLength(2)
      expect(r.commands[1]).toEqual({ args: 'plugin install scrinotia@scrinotia', ok: false, error: 'boom: plugin install scrinotia@scrinotia' })
      expect(r.pluginAfter).toBeNull()
      expect(r.error).toBe('The command claude plugin install scrinotia@scrinotia failed')
    })

    it('fails where the commands succeed but the plugin is still not current', async () => {
      await settle()
      const r = report(await runAgentSetup()) // the ordinary stand-in installs nothing
      expect(r).toMatchObject({ ok: false, code: 1 })
      expect(r.error).toMatch(/not current/)
    })

    it('fails where the copy fails, even if the plugin installed is current', async () => {
      await settle({ installed: version, marketplace: join(home, 'a-file', 'claude-plugin') })
      fake.userData = join(home, 'a-file')
      await writeFile(fake.userData, 'not a folder')
      const r = report(await runAgentSetup())
      expect(r).toMatchObject({ state: 'ok', action: null, commands: [], ok: false, code: 1 })
      expect(r.error).toMatch(/could not be copied/)
    })

    it('fails where the plugin cannot be copied', async () => {
      await settle({ installed: '0.0.1' })
      fake.userData = join(home, 'a-file')
      await writeFile(fake.userData, 'not a folder')
      const r = report(await runAgentSetup())
      expect(r).toMatchObject({ ok: false, code: 1, commands: [] })
      expect(r.error).toMatch(/could not be copied/)
      expect(await ran()).toEqual([])
    })
  })
})
