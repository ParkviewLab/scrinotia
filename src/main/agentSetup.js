// SPDX-FileCopyrightText: 2026 Gary Frattarola <garyf@parkviewlab.ai>
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// Agent Set-up (R6.10): the copy of Scrinotia's Claude Code plugin made at each
// start, and the Help window that shows whether Claude Code and the plugin are
// there and runs Claude Code's own commands to install or update it. The logic
// is in agentPlugin.js; this file joins it to Electron.

import { app, BrowserWindow, ipcMain, shell } from 'electron'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { agentSetupPage } from './agentSetupPage.js'
import { writeMarketplace, pluginStatus, marketplaceStatus, findClaude, isRunnable, commandPlan, commandTexts, actionFor, runCommands, claudeConfigDir, agentSetupReport } from './agentPlugin.js'

// The plugin's folder of its own, in the app's data folder (R6.5).
const marketFolder = () => join(app.getPath('userData'), 'claude-plugin')
// The shipped plugin: among the app's resources when packaged, the
// repository's plugin/ folder in development.
const shippedPlugin = () => (app.isPackaged ? join(process.resourcesPath, 'plugin') : join(app.getAppPath(), 'plugin'))

// Copies the plugin at the app's version. Called at each start; Install runs
// it again if the copy at start failed.
let copied = Promise.resolve()
export function installAgentPlugin() {
  copied = (async () => writeMarketplace(shippedPlugin(), app.getVersion(), marketFolder()))()
  copied.catch((err) => console.error('Claude Code plugin not copied:', err))
  return copied
}

export async function currentState() {
  const folder = marketFolder()
  const configDir = claudeConfigDir(process.env, homedir())
  const path = await findClaude({ home: homedir() })
  const plugin = await pluginStatus(app.getVersion(), configDir)
  const marketplace = await marketplaceStatus(folder, configDir)
  return {
    folder,
    configDir,
    texts: commandTexts(folder),
    // cmd.exe expands a % even inside double quotes, so a folder holding one
    // cannot be typed there as it stands.
    note: process.platform === 'win32' && folder.includes('%') ? 'The folder\'s path contains %, which cmd.exe expands even inside quotes: run these commands in PowerShell.' : null,
    plugin,
    marketplace,
    action: actionFor(plugin.state, marketplace.state),
    claude: path ? { path, runnable: isRunnable(path) } : null,
  }
}

let win = null
let running = false

// Runs the commands for the button; the state is re-read afterwards.
export async function performInstall() {
  const before = await currentState()
  if (!before.action || !before.claude?.runnable) return { ok: false, output: 'Nothing to run.\n', state: before }
  try {
    await copied
  } catch {
    try {
      await installAgentPlugin()
    } catch (err) {
      return { ok: false, output: `The plugin could not be copied to ${before.folder}: ${err.message}\n`, state: before }
    }
  }
  const result = await runCommands(before.claude.path, commandPlan(before.action, before.folder, before.marketplace.state, before.plugin.disabled))
  return { ...result, state: await currentState() }
}

// `scrinotia --agent-setup` (R6.11): what the Install or Update button does,
// with no window, reported as one line of JSON and an exit status. The plugin
// is copied afresh, since this run did not start the app; nothing is run when
// the plugin is already current.
export async function runAgentSetup() {
  const appVersion = app.getVersion()
  const before = await currentState()
  const fail = (error) => agentSetupReport({ appVersion, before, error })
  // A plugin already current needs nothing from the copy, so a failed copy
  // fails the run only where commands must install from it.
  let copyError = null
  await installAgentPlugin().catch((err) => (copyError = err))
  if (!before.action) return agentSetupReport({ appVersion, before, after: before })
  if (copyError) return fail(`The plugin could not be copied to ${before.folder}: ${copyError.message}`)
  if (!before.claude) return fail('Claude Code\'s claude command was not found')
  if (!before.claude.runnable) return fail(`${before.claude.path} cannot be run without a shell; install Claude Code's native build`)
  const result = await runCommands(before.claude.path, commandPlan(before.action, before.folder, before.marketplace.state, before.plugin.disabled))
  let after = null
  let readError = null
  await currentState().then((s) => (after = s), (err) => (readError = `The plugin's state could not be read afterwards: ${err.message}`))
  return agentSetupReport({ appVersion, before, commands: result.results, after, error: result.ok ? readError : 'A Claude Code command failed' })
}

async function install(e) {
  if (!win || e.sender !== win.webContents) throw new Error('not from the Agent Set-up window')
  if (running) throw new Error('already running')
  running = true
  try {
    return await performInstall()
  } finally {
    running = false
  }
}

export function registerAgentIpc() {
  ipcMain.handle('agent:state', (e) => {
    if (!win || e.sender !== win.webContents) throw new Error('not from the Agent Set-up window')
    return currentState()
  })
  ipcMain.handle('agent:run', install)
}

export function openAgentSetup() {
  if (win && !win.isDestroyed()) return win.focus()
  win = new BrowserWindow({
    width: 680,
    height: 640,
    minWidth: 460,
    minHeight: 400,
    backgroundColor: '#1e1f22',
    title: 'Agent Set-up',
    webPreferences: { contextIsolation: true, sandbox: true, preload: join(__dirname, '../preload/agentSetup.js') },
  })
  win.setMenuBarVisibility(false)
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(agentSetupPage()))
  win.on('closed', () => {
    win = null
  })
}
