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
import { writeMarketplace, pluginStatus, findClaude, isRunnable, commandArgs, commandTexts, actionFor, runCommands, claudeConfigDir } from './agentPlugin.js'

// The plugin's folder of its own, in the app's data folder (R6.5).
const marketFolder = () => join(app.getPath('userData'), 'claude-plugin')
// The shipped plugin: among the app's resources when packaged, the
// repository's plugin/ folder in development.
const shippedPlugin = () => (app.isPackaged ? join(process.resourcesPath, 'plugin') : join(app.getAppPath(), 'plugin'))

// Copies the plugin at the app's version. Called at each start; Install waits for it.
let copied = Promise.resolve()
export function installAgentPlugin() {
  copied = writeMarketplace(shippedPlugin(), app.getVersion(), marketFolder())
  copied.catch((err) => console.error('Claude Code plugin not copied:', err))
  return copied
}

async function currentState() {
  const folder = marketFolder()
  const path = await findClaude({ home: homedir() })
  const plugin = await pluginStatus(app.getVersion(), claudeConfigDir(process.env, homedir()))
  return { folder, texts: commandTexts(folder), plugin, action: actionFor(plugin.state), claude: path ? { path, runnable: isRunnable(path) } : null }
}

let win = null
let running = false

async function install(e) {
  if (!win || e.sender !== win.webContents) throw new Error('not from the Agent Set-up window')
  if (running) throw new Error('already running')
  running = true
  try {
    const before = await currentState()
    if (!before.action || !before.claude?.runnable) return { ok: false, output: 'Nothing to run.\n', state: before }
    try {
      await copied
    } catch (err) {
      return { ok: false, output: `The plugin could not be copied to ${before.folder}: ${err.message}\n`, state: before }
    }
    const result = await runCommands(before.claude.path, commandArgs(before.folder)[before.action])
    return { ...result, state: await currentState() }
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
