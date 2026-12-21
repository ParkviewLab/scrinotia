// SPDX-FileCopyrightText: 2026 Gary Frattarola <garyf@parkviewlab.ai>
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// The main process. Each window holds at most one vault, with its own watcher
// and link index (R2.1); a vault already open in one window is focused rather
// than opened twice. All filesystem access happens here.

import { app, BrowserWindow, Menu, dialog, ipcMain, shell, protocol, net, session, clipboard } from 'electron'
import { randomBytes } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import { watch } from 'node:fs'
import { stat } from 'node:fs/promises'
import { join, basename, sep, resolve, relative, isAbsolute } from 'node:path'
import * as vault from './vault.js'
import { createState, keepsVaultOnClose, statusReport } from './state.js'
import { createIndex } from './linkIndex.js'
import { isWorkspace, scanWorkspace, repositoriesIn, inWorkspace } from './workspace.js'
import { renderBase } from './bases.js'
import { parseOpenRequest, findVaultFor, requestKind, inHiddenPath } from './openRequest.js'
import { readSettings, writeSettings } from './vaultSettings.js'
import { normaliseStore, moveInStore } from '../shared/bookmarks.js'
import { openAboutWindow, openLicensesWindow } from './about.js'
import { installAgentPlugin, registerAgentIpc, openAgentSetup, runAgentSetup } from './agentSetup.js'
import { agentSetupReport } from './agentPlugin.js'
import { needsHeadlessRestart, headlessArgs } from './headless.js'
import { configureSpelling } from './spelling.js'
import appIcon from '../../build/icon.png?asset'

// A run from source keeps its own folder, so that it never rewrites the
// installed app's state or its copy of the Claude Code plugin (R6.10). It is
// set before anything reads the folder; Scrinotia serves no fixed port, so the
// two may run at once.
if (!app.isPackaged) app.setPath('userData', join(app.getPath('appData'), `${app.getName()}-dev`))
// A command-line run on Linux starts itself again headless, so that it needs no display,
// passing on its output and exit code (R6.11).
if (needsHeadlessRestart(process.platform, process.argv)) {
  const run = spawnSync(process.execPath, headlessArgs(process.argv), { stdio: 'inherit' })
  if (run.status === null && process.argv.includes('--agent-setup')) {
    // The restarted run could not start or was stopped, so it printed nothing.
    const why = run.error ? run.error.message : `stopped by ${run.signal}`
    process.stdout.write(agentSetupReport({ appVersion: app.getVersion(), error: `The headless run failed: ${why}` }).line + '\n')
  }
  process.exit(run.status ?? 1) // at once, so that nothing below runs in this copy
}
const state = createState(app.getPath('userData'), join(app.getPath('appData'), 'granite-vaulting'))
const contexts = new Map() // webContents id -> { win, root, watcher, index, flushed }
let quitting = false

// Embedded images are served to the preview as scrinotia-asset://<window token>/<path>,
// resolved inside that window's vault only.
protocol.registerSchemesAsPrivileged([{ scheme: 'scrinotia-asset', privileges: { standard: true, secure: true, supportFetchAPI: true } }])

function serveAssets() {
  protocol.handle('scrinotia-asset', async (request) => {
    try {
      const url = new URL(request.url)
      const ctx = [...contexts.values()].find((c) => c.token === url.hostname)
      if (!ctx?.root) return new Response('not found', { status: 404 })
      const rel = decodeURIComponent(url.pathname.replace(/^\/+/, ''))
      // Range headers pass through, so audio and video can seek.
      return net.fetch(pathToFileURL(vault.resolveInside(ctx.root, rel)).toString(), { headers: request.headers })
    } catch {
      return new Response('not found', { status: 404 })
    }
  })
}

function flatten(tree) {
  return tree.flatMap((e) => (e.children ? flatten(e.children) : [e.path]))
}

function ctxOf(event) {
  const ctx = contexts.get(event.sender.id)
  if (!ctx) throw new Error('unknown window')
  return ctx
}

function rootOf(event) {
  const ctx = ctxOf(event)
  if (!ctx.root) throw new Error('no vault is open in this window')
  return ctx.root
}

// The root for a write: never in a workspace (R2.8), whatever the window asks.
function writableRoot(event) {
  const root = rootOf(event)
  if (ctxOf(event).workspace) throw new Error('this workspace is read-only')
  return root
}

// External changes (R1.5): a recursive watch, debounced; the index is brought
// up to date before the window is told which vault-relative paths changed.
function startWatching(ctx) {
  ctx.watcher?.close()
  let pending = new Set()
  let timer = null
  const root = ctx.root
  const changed = (rel) => {
    if (rel.split('/').some(vault.isHidden)) return
    pending.add(rel)
    clearTimeout(timer)
    timer = setTimeout(async () => {
      const paths = [...pending]
      pending = new Set()
      if (ctx.root !== root) return
      if (ctx.workspace) ctx.repos = await repositoriesIn(root)
      await ctx.index.update(paths)
      if (!ctx.win.isDestroyed()) ctx.win.webContents.send('vault:changed', paths)
    }, 150)
  }
  if (!ctx.workspace) {
    const w = watch(root, { recursive: true }, (_event, filename) => filename && changed(filename.split(sep).join('/')))
    ctx.watcher = { close: () => w.close() }
    return
  }
  // A workspace (R2.8) watches only what it shows: each worktree's root and
  // its docs/ folder, never node_modules or a bare clone; the workspace and
  // each repository folder, without recursion, notice a new repository or
  // worktree.
  const watchers = []
  const add = (rel, recursive, keep) => {
    try {
      const w = watch(join(root, rel), { recursive }, (_event, filename) => {
        const path = filename ? [rel, filename.split(sep).join('/')].filter(Boolean).join('/') : rel
        if (keep(path)) changed(path)
      })
      w.on('error', () => {})
      watchers.push(w)
    } catch {
      // the folder went away: the next change above it rebuilds the list
    }
  }
  add('', false, () => true)
  for (const repo of ctx.repos) {
    add(repo.name, false, () => true)
    for (const wt of repo.worktrees) {
      add(`${repo.name}/${wt.folder}`, false, (p) => inWorkspace(p, ctx.repos))
      add(`${repo.name}/${wt.folder}/docs`, true, (p) => inWorkspace(p, ctx.repos))
    }
  }
  ctx.watcher = { close: () => watchers.forEach((w) => w.close()) }
}

// The tree in the vault's chosen order (R2.2.1): described by default.
async function scanWithOrder(root, workspace = false) {
  if (workspace) return scanWorkspace(root)
  const { values } = await readSettings(root, 'tree')
  return vault.scanVault(root, { order: values.order === 'alphabetical' ? 'alphabetical' : 'described' })
}

async function openVault(ctx, dir) {
  const full = resolve(dir)
  for (const other of contexts.values()) {
    if (other !== ctx && other.root === full) {
      other.win.show()
      other.win.focus()
      return { elsewhere: true, name: basename(full) }
    }
  }
  const info = await stat(full)
  if (!info.isDirectory()) throw new Error(`not a folder: ${full}`)
  const previous = ctx.root
  ctx.root = full
  ctx.pendingRoot = null
  // A folder of repositories opens as a read-only workspace (R2.8) when this
  // computer's preference says so; otherwise every folder is a vault.
  ctx.workspace = (await state.prefs()).workspaces && (await isWorkspace(full))
  ctx.repos = ctx.workspace ? await repositoriesIn(full) : []
  ctx.index = createIndex({
    list: async () => flatten(ctx.workspace ? await scanWorkspace(full) : await vault.scanVault(full)),
    read: (rel) => vault.readNote(full, rel),
    stat: (rel) => vault.statFile(full, rel),
  })
  await ctx.index.rebuild()
  startWatching(ctx)
  await state.addRecentVault(full)
  // The vaults open in the windows are reopened at the next start (R2.12).
  if (previous && previous !== full) await state.removeOpenVault(previous)
  await state.addOpenVault(full)
  ctx.win.setTitle(`${basename(full)}${ctx.workspace ? ' (read-only)' : ''} – Scrinotia`)
  return { root: full, name: basename(full), readOnly: ctx.workspace, assetBase: `scrinotia-asset://${ctx.token}/`, tree: await scanWithOrder(full, ctx.workspace) }
}

function filesUnder(ctx, rel) {
  return ctx.index.files().filter((f) => f === rel || f.startsWith(rel + '/'))
}

// The bookmarks of notes that moved follow them (R2.4, R2.10). The file is
// written only when a bookmark changed, so a vault without bookmarks gets no
// bookmarks file (R1.1).
async function moveBookmarks(root, moves) {
  try {
    const store = normaliseStore((await readSettings(root, 'bookmarks')).values)
    const next = moveInStore(store, moves)
    if (next !== store) await writeSettings(root, 'bookmarks', next)
  } catch (err) {
    console.error('bookmarks not updated after a move:', err)
  }
}

// Rename or move, then rewrite the links that pointed at what moved (R2.4).
// A note whose text changed since it was indexed is left alone and reported.
async function moveEntry(ctx, from, to) {
  const moves = filesUnder(ctx, from).map((f) => [f, to + f.slice(from.length)])
  const edits = ctx.index.planRename(moves)
  await vault.move(ctx.root, from, to)
  await moveBookmarks(ctx.root, moves)
  const updated = []
  const skipped = []
  for (const edit of edits) {
    try {
      const now = await vault.readNote(ctx.root, edit.path)
      if (now !== edit.before) {
        skipped.push(edit.path)
        continue
      }
      await vault.writeNote(ctx.root, edit.path, edit.text)
      updated.push(edit.path)
    } catch {
      skipped.push(edit.path)
    }
  }
  await ctx.index.update([...moves.map((m) => m[1]), ...updated])
  return { path: to, updated, skipped }
}

function registerIpc() {
  const on = (channel, fn) => ipcMain.handle(channel, (e, ...args) => fn(e, ...args))
  on('vault:recent', () => state.recentVaults())
  on('vault:forget', (_e, dir) => state.removeRecentVault(dir))
  on('tabs:get', (e) => state.tabsFor(rootOf(e)))
  on('layout:get', () => state.layout())
  on('layout:set', (_e, layout) => state.setLayout(layout))
  on('tabs:set', (e, tabs) => state.setTabsFor(rootOf(e), tabs))
  // A native context menu: items are { id, label } or { type: 'separator' };
  // resolves with the chosen id, or null when the menu is dismissed.
  on('ui:menu', (e, items) =>
    new Promise((resolveChoice) => {
      let chosen = null
      const menu = Menu.buildFromTemplate(
        items.map((it) => (it.type === 'separator' ? { type: 'separator' } : { label: String(it.label), enabled: it.enabled !== false, click: () => (chosen = it.id) })),
      )
      menu.popup({ window: BrowserWindow.fromWebContents(e.sender), callback: () => setTimeout(() => resolveChoice(chosen), 0) })
    }),
  )
  // The source editor's context menu acts through the page: Cut, Copy and
  // Paste as the Edit menu does, and a word added to the spelling dictionary.
  on('edit:do', (e, command) => {
    if (['cut', 'copy', 'paste'].includes(command)) e.sender[command]()
  })
  on('spell:add', (e, word) => e.sender.session.addWordToSpellCheckerDictionary(String(word)))
  // The checker's own replacement, for a misspelling the editor cannot find
  // by its word boundaries (one with an apostrophe, say).
  on('spell:replace', (e, word) => e.sender.replaceMisspelling(String(word)))
  on('vault:choose', async (e) => {
    const ctx = ctxOf(e)
    const result = await dialog.showOpenDialog(ctx.win, { properties: ['openDirectory'] })
    if (result.canceled || result.filePaths.length === 0) return null
    return openVault(ctx, result.filePaths[0])
  })
  on('vault:open', (e, dir) => openVault(ctxOf(e), dir))
  on('vault:tree', (e) => scanWithOrder(rootOf(e), ctxOf(e).workspace))
  on('prefs:get', () => state.prefs())
  on('prefs:set', (_e, changes) => state.setPrefs({ workspaces: changes?.workspaces === true }))
  on('window:new', () => void createWindow())
  on('window:fullscreen', (e, on) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const was = win.isFullScreen()
    if (Boolean(on) !== was) win.setFullScreen(Boolean(on))
    return was
  })
  on('note:read', (e, rel) => vault.readNote(rootOf(e), rel))
  // The system's print dialog for the window's open note (R3.9); on macOS it
  // also offers Save as PDF. The page's margins take the window's background,
  // so it is white for the time the dialog is open. Resolves when it closes.
  on('note:print', (e) => {
    const win = BrowserWindow.fromWebContents(e.sender)
    const background = win?.getBackgroundColor()
    win?.setBackgroundColor('#ffffff')
    return new Promise((resolve) =>
      e.sender.print({ printBackground: true }, (printed) => {
        if (win && !win.isDestroyed() && background) win.setBackgroundColor(background)
        resolve(printed)
      }),
    )
  })
  on('app:about', () => openAboutWindow())
  on('app:licenses', () => openLicensesWindow())
  on('file:stat', (e, rel) => vault.statFile(rootOf(e), rel))
  // Files dropped from outside the vault are copied into the vault's
  // attachment folder (a vault setting, default "attachments").
  async function attachmentFolder(root) {
    const { values } = await readSettings(root, 'files')
    return typeof values.attachmentFolder === 'string' ? values.attachmentFolder.replace(/^\/+|\/+$/g, '') : 'attachments'
  }
  on('file:import', async (e, sourcePath) => {
    const root = writableRoot(e)
    const folder = await attachmentFolder(root)
    // A file already inside the vault is linked where it is, not copied.
    const inside = relative(root, resolve(sourcePath))
    if (inside && !inside.startsWith('..') && !isAbsolute(inside)) return inside.split(sep).join('/')
    return vault.importFile(root, sourcePath, folder)
  })
  // A file dropped on a folder of the file tree is copied into that folder,
  // whatever its type, and never moved (R2.9).
  on('file:copyInto', (e, sourcePath, folder) => vault.importFile(writableRoot(e), sourcePath, folder))
  // An image pasted into a note is written to the attachment folder as
  // "Pasted image <YYYY-MM-DD HHmmss>" (numbered if taken), R2.7.
  on('file:paste', async (e, ext, bytes) => {
    const root = writableRoot(e)
    if (!/^\.[a-z0-9]{1,5}$/i.test(ext)) throw new Error(`not an image extension: ${ext}`)
    const d = new Date()
    const p2 = (n) => String(n).padStart(2, '0')
    const stamp = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}${p2(d.getMinutes())}${p2(d.getSeconds())}`
    return vault.writeAttachment(root, await attachmentFolder(root), `Pasted image ${stamp}`, ext.toLowerCase(), Buffer.from(bytes))
  })
  on('file:readBytes', (e, rel) => vault.readBytes(rootOf(e), rel))
  // Shows the entry in the system's file manager, selected where it can be.
  on('show:path', (e, rel) => shell.showItemInFolder(vault.resolveInside(rootOf(e), rel)))
  // Copy Pathname (R2.3, R2.5): the full path on disk of a tree item or a
  // tab's file, into the clipboard.
  on('path:copy', (e, rel) => {
    const full = vault.resolveInside(rootOf(e), rel)
    clipboard.writeText(full)
    return full
  })
  // Copy Link to Selection (R4.1): the link's text, into the clipboard.
  on('clipboard:copy', (_e, text) => clipboard.writeText(String(text)))
  on('open:path', async (e, rel) => {
    // shell.openPath returns an error message, or '' on success.
    return shell.openPath(vault.resolveInside(rootOf(e), rel))
  })
  on('note:write', (e, rel, text) => vault.writeNote(writableRoot(e), rel, text))
  on('entry:createNote', (e, folder, base) => vault.createNote(writableRoot(e), folder, base))
  on('entry:createFolder', (e, folder) => vault.createFolder(writableRoot(e), folder))
  on('entry:move', (e, from, to) => (writableRoot(e), moveEntry(ctxOf(e), from, to)))
  on('entry:trash', (e, rel) => vault.trash(writableRoot(e), rel, (p) => shell.trashItem(p)))
  on('links:backlinks', (e, rel) => (rootOf(e), ctxOf(e).index.backlinks(rel)))
  on('links:unlinked', (e, rel) => (rootOf(e), ctxOf(e).index.unlinkedMentions(rel)))
  on('links:outgoing', (e, rel) => (rootOf(e), ctxOf(e).index.outgoing(rel)))
  on('search', (e, query) => (rootOf(e), ctxOf(e).index.search(query)))
  on('tags', (e) => (rootOf(e), ctxOf(e).index.tags()))
  on('fields', (e) => (rootOf(e), ctxOf(e).index.fields()))
  on('field-values', (e, field) => (rootOf(e), ctxOf(e).index.fieldValues(field)))
  on('settings:get', (e, name) => readSettings(rootOf(e), name))
  on('settings:set', (e, name, values) => writeSettings(rootOf(e), name, values))
  on('base:render', async (e, rel, thisPath = null) => {
    const index = ctxOf(e).index
    return renderBase(await vault.readNote(rootOf(e), rel), index.entries(), { basePath: rel, thisPath, resolve: index.resolve, now: Date.now() })
  })
  on('open:external', (_e, url) => {
    if (!/^(https?|mailto):/i.test(url)) throw new Error(`not an external link: ${url}`)
    return shell.openExternal(url)
  })
  ipcMain.on('app:flushed', (e) => {
    const ctx = contexts.get(e.sender.id)
    if (ctx) finishClose(ctx)
  })
}

// After the renderer has flushed: resume the quit, or the close, it interrupted.
function finishClose(ctx) {
  if (ctx.flushed) return
  ctx.flushed = true
  if (quitting) app.quit()
  else if (!ctx.win.isDestroyed()) ctx.win.close()
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    title: 'Scrinotia',
    backgroundColor: '#17181a',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      // Chromium's PDF viewer, for PDF attachments.
      plugins: true,
    },
    // Linux takes the window icon from here; macOS and Windows from the package.
    ...(process.platform === 'linux' ? { icon: appIcon } : {}),
  })
  // No page, a vault HTML file included, may open windows of its own.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  const id = win.webContents.id
  const ctx = { win, root: null, watcher: null, index: null, flushed: false, token: randomBytes(12).toString('hex') }
  contexts.set(id, ctx)
  // Unsaved edits are written before the window closes: the renderer is asked
  // to flush, and the close proceeds when it replies (or after 3 s).
  win.on('close', (e) => {
    if (ctx.flushed) return
    e.preventDefault()
    win.webContents.send('app:flush')
    setTimeout(() => finishClose(ctx), 3000)
  })
  win.on('leave-full-screen', () => win.webContents.send('window:left-full-screen'))
  // A trackpad swipe between pages (macOS) goes back or forward (R2.5.1).
  win.on('swipe', (_e, direction) => win.webContents.send('ui:swipe', direction))
  // An HTML attachment runs in a sandboxed frame whose events never reach the
  // app's page, so its right-click and Escape are passed on from here.
  win.webContents.on('context-menu', (_e, params) => {
    if (params.frameURL?.startsWith('scrinotia-asset:') && /\.html?$/i.test(new URL(params.frameURL).pathname)) {
      win.webContents.send('ui:frame-menu', params.frameURL)
    } else if (params.isEditable) {
      // A right-click in editable text (the source editor), with the
      // spelling checker's word and suggestions, for the renderer's menu.
      win.webContents.send('ui:edit-menu', {
        x: params.x,
        y: params.y,
        misspelled: params.misspelledWord,
        suggestions: params.dictionarySuggestions,
      })
    }
  })
  win.webContents.on('before-input-event', (_e, input) => {
    if (input.type !== 'keyUp' && input.key === 'Escape') win.webContents.send('ui:escape')
  })
  win.on('closed', () => {
    ctx.watcher?.close()
    // A vault stays on the list a start reopens (R2.12) unless its window is
    // closed whilst others stay open.
    if (ctx.root && !keepsVaultOnClose({ quitting, otherWindows: contexts.size - 1 })) state.removeOpenVault(ctx.root).catch(() => {})
    contexts.delete(id)
  })
  if (process.env.ELECTRON_RENDERER_URL) win.loadURL(process.env.ELECTRON_RENDERER_URL)
  else win.loadFile(join(__dirname, '../renderer/index.html'))
  return win
}

function buildMenu() {
  const isMac = process.platform === 'darwin'
  const about = { label: 'About Scrinotia', click: () => openAboutWindow() }
  const licenses = { label: 'Open Source Licenses…', click: () => openLicensesWindow() }
  const agentSetup = { label: 'Agent Set-up…', click: () => openAgentSetup() }
  // Settings belong to the vault in the focused window (R6.8).
  const settings = { label: 'Settings…', accelerator: 'CmdOrCtrl+,', click: (_item, win) => win?.webContents.send('ui:settings') }
  const template = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [about, licenses, { type: 'separator' }, settings, { type: 'separator' }, { role: 'services' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }],
          },
        ]
      : []),
    {
      label: 'File',
      submenu: [
        { label: 'New Window', accelerator: 'CmdOrCtrl+Shift+N', click: () => createWindow() },
        {
          label: 'Quick Switcher…',
          accelerator: 'CmdOrCtrl+O',
          click: (_item, win) => win?.webContents.send('ui:quick-switcher'),
        },
        { type: 'separator' },
        { label: 'Print…', accelerator: 'CmdOrCtrl+P', click: (_item, win) => win?.webContents.send('ui:print') },
        { type: 'separator' },
        { label: 'Close Tab', accelerator: 'CmdOrCtrl+W', click: (_item, win) => win?.webContents.send('ui:close-tab') },
        { label: 'Close Window', accelerator: 'CmdOrCtrl+Shift+W', role: 'close' },
        ...(isMac ? [] : [{ type: 'separator' }, settings, { type: 'separator' }, { role: 'quit' }]),
      ],
    },
    {
      // The standard Edit menu with Find (R4.7) and Find in Vault (R5.1).
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        ...(isMac ? [{ role: 'pasteAndMatchStyle' }, { role: 'delete' }, { role: 'selectAll' }] : [{ role: 'delete' }, { type: 'separator' }, { role: 'selectAll' }]),
        { type: 'separator' },
        { label: 'Find…', accelerator: 'CmdOrCtrl+F', click: (_item, win) => win?.webContents.send('ui:find') },
        { label: 'Find Next', accelerator: 'CmdOrCtrl+G', click: (_item, win) => win?.webContents.send('ui:find-step', 1) },
        { label: 'Find Previous', accelerator: 'Shift+CmdOrCtrl+G', click: (_item, win) => win?.webContents.send('ui:find-step', -1) },
        { label: 'Find in Vault…', accelerator: 'CmdOrCtrl+Shift+F', click: (_item, win) => win?.webContents.send('ui:find-vault') },
        { type: 'separator' },
        { label: 'Bookmark Selection', click: (_item, win) => win?.webContents.send('ui:bookmark') },
        { label: 'Copy Link to Selection', click: (_item, win) => win?.webContents.send('ui:copy-link') },
      ],
    },
    {
      label: 'View',
      submenu: [
        { label: 'Toggle Left Panel', accelerator: 'CmdOrCtrl+\\', click: (_item, win) => win?.webContents.send('ui:toggle-drawer', 'left') },
        { label: 'Toggle Right Panel', accelerator: 'CmdOrCtrl+Shift+\\', click: (_item, win) => win?.webContents.send('ui:toggle-drawer', 'right') },
        { label: 'Cycle Note Mode', accelerator: 'CmdOrCtrl+E', click: (_item, win) => win?.webContents.send('ui:cycle-mode') },
        { type: 'separator' },
        { role: 'reload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    { role: 'windowMenu' },
    // Help carries About, the licences and Agent Set-up (R6.10) on every
    // platform, so Windows and Linux, which have no application menu, reach
    // them too.
    { role: 'help', submenu: [about, licenses, agentSetup] },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

// ---- requests from other programs (R2.11, R2.13) ----
// Scrinotia runs as one copy: a second launch passes its arguments to the first
// (second-instance) and quits. A request that arrives before the first window
// exists is held and handled once it does.
const SCHEME = 'scrinotia'
// `scrinotia --status` (R2.13) prints one line of JSON and exits, opening no
// window, whether or not a copy is running. It reports whether one is by
// trying the single-copy lock, letting it go at once if it was free; the
// running copy hears of the attempt (second-instance) and ignores it.
const statusQuery = process.argv.includes('--status')
if (statusQuery) {
  const running = !app.requestSingleInstanceLock({ status: true })
  if (!running) app.releaseSingleInstanceLock()
  Promise.all([state.openVaults(), state.recentVaults()])
    .then(([openVaults, recentVaults]) => statusReport({ version: app.getVersion(), running, openVaults, recentVaults }))
    .catch(() => statusReport({ version: app.getVersion(), running, openVaults: [], recentVaults: [] }))
    .then((line) => {
      // A reader that has gone away (EPIPE) must not leave an unhandled error.
      process.stdout.on('error', () => app.exit(0))
      process.stdout.write(line + '\n', () => app.exit(0))
    })
}
// `scrinotia --agent-setup` (R6.11) does what Agent Set-up's button does, with
// no window, prints one line of JSON and exits 0 when the plugin is current,
// else 1. It never asks for the single-copy lock, so a running copy neither
// stops it nor hears of it.
const agentSetupRun = !statusQuery && process.argv.includes('--agent-setup')
if (agentSetupRun) {
  if (process.platform === 'darwin') app.dock?.hide()
  runAgentSetup()
    .catch((err) => agentSetupReport({ appVersion: app.getVersion(), error: String(err?.message ?? err) }))
    .then(({ line, code }) => {
      process.stdout.on('error', () => app.exit(code))
      process.stdout.write(line + '\n', () => app.exit(code))
    })
}
const commandOnly = statusQuery || agentSetupRun
// A second launch reads its own arguments and passes the request on whole:
// the argv the first copy receives may be reordered by Chromium, which moves
// switches such as --open away from their values.
const firstRequest = commandOnly ? null : parseOpenRequest(process.argv)
const gotLock = !commandOnly && app.requestSingleInstanceLock({ request: firstRequest })
if (!gotLock && !commandOnly) app.quit()
const pendingRequests = []
let windowsReady = false

const isDir = (full) => stat(full).then((s) => s.isDirectory(), () => false)
const isFile = (full) => stat(full).then((s) => s.isFile(), () => false)

function focusWindow(win) {
  if (win.isMinimized()) win.restore()
  win.show()
  win.focus()
}

// The window for the vault root: the one holding it, else one holding no
// vault, else a new one. The renderer is told once its page has loaded.
function windowFor(root) {
  let ctx = [...contexts.values()].find((c) => c.root === root || c.pendingRoot === root)
  if (!ctx) ctx = [...contexts.values()].find((c) => !c.root && !c.pendingRoot && !c.win.isDestroyed())
  if (!ctx) ctx = contexts.get(createWindow().webContents.id)
  ctx.pendingRoot = root
  return ctx
}

// A folder opens as a vault in its own right (R2.11): its window is brought
// forward, or a window opens it, with its tabs as they were left.
function openFolder(root) {
  const ctx = windowFor(root)
  focusWindow(ctx.win)
  const send = () => ctx.win.webContents.send('open:request', { root, rel: null })
  if (ctx.win.webContents.isLoading()) ctx.win.webContents.once('did-finish-load', send)
  else send()
}

// At start, with nothing asked for, each vault open when Scrinotia last quit
// is opened again in a window of its own (R2.12); one no longer there, or
// hidden, is passed over, and with none the start screen stays.
async function reopenVaults() {
  for (const dir of await state.openVaults()) {
    const root = resolve(dir)
    if (!inHiddenPath(root) && (await isDir(root))) openFolder(root)
  }
}

async function openRequested({ path, heading, line, find, reveal }) {
  const kind = await requestKind(path, { isFolder: isDir, exists: isFile })
  if (!kind) {
    dialog.showErrorBox('Scrinotia', `Cannot open ${path}: it does not exist or lies in a hidden folder.`)
    return
  }
  if (kind === 'folder') return openFolder(path)
  const prefs = await state.prefs()
  const candidates = []
  const seen = new Set()
  for (const c of contexts.values()) {
    if (!c.root || seen.has(c.root)) continue
    seen.add(c.root)
    candidates.push({ root: c.root, workspace: c.workspace === true, repos: c.repos })
  }
  for (const dir of await state.recentVaults()) {
    const root = resolve(dir)
    if (seen.has(root)) continue
    seen.add(root)
    candidates.push({ root, workspace: prefs.workspaces && (await isWorkspace(root)) })
  }
  const found = await findVaultFor(path, candidates, {
    exists: isFile,
    lists: async (c, rel) => !c.workspace || inWorkspace(rel, c.repos ?? (await repositoriesIn(c.root))),
    isMarked: async (dir) => (await isDir(join(dir, '.obsidian'))) || (await isDir(join(dir, '.scrinotia'))),
    isWorkspace: async (dir) => prefs.workspaces && (await isWorkspace(dir)),
  })
  if (!found) {
    dialog.showErrorBox('Scrinotia', `Cannot open ${path}: it does not exist or lies in a hidden folder.`)
    return
  }
  const ctx = windowFor(found.root)
  focusWindow(ctx.win)
  const send = () => ctx.win.webContents.send('open:request', { root: found.root, rel: found.rel, heading, line, find, reveal })
  if (ctx.win.webContents.isLoading()) ctx.win.webContents.once('did-finish-load', send)
  else send()
}

function receiveRequest(request) {
  if (!windowsReady) {
    pendingRequests.push(request)
    return
  }
  openRequested(request).catch((err) => dialog.showErrorBox('Scrinotia', String(err?.message ?? err)))
}

app.on('second-instance', (_event, argv, _cwd, additionalData) => {
  if (additionalData?.status || argv.includes('--status')) return
  const request = additionalData?.request ?? parseOpenRequest(argv)
  if (request) return receiveRequest(request)
  if (!windowsReady) return
  const win = BrowserWindow.getAllWindows()[0] ?? createWindow()
  focusWindow(win)
})

// macOS delivers a link here, and must hear of it before the app is ready.
app.on('open-url', (event, url) => {
  event.preventDefault()
  const request = parseOpenRequest(url)
  if (request) receiveRequest(request)
})

if (firstRequest) pendingRequests.push(firstRequest)

// Only an installed copy claims the scheme, so that a run from source never
// takes it from the installed app.
function registerProtocolClient() {
  if (app.isPackaged) app.setAsDefaultProtocolClient(SCHEME)
}

app.on('before-quit', () => {
  quitting = true
})

app.whenReady().then(() => {
  if (!gotLock) return
  // A packaged app carries its icon; running from source, the Dock shows it too.
  if (process.platform === 'darwin' && !app.isPackaged) app.dock?.setIcon(appIcon)
  registerIpc()
  registerAgentIpc()
  // The plugin for Claude Code is copied to the app's data folder at each start (R6.10).
  installAgentPlugin().catch(() => {})
  serveAssets()
  configureSpelling(session.defaultSession, {
    platform: process.platform,
    dictionaryDir: app.isPackaged ? join(process.resourcesPath, 'dictionaries') : join(app.getAppPath(), 'build', 'dictionaries'),
    userDataDir: app.getPath('userData'),
  })
  buildMenu()
  registerProtocolClient()
  createWindow()
  windowsReady = true
  const reopen = () => reopenVaults().catch((err) => console.error('vaults not reopened:', err))
  if (pendingRequests.length === 0) reopen()
  for (const request of pendingRequests.splice(0)) receiveRequest(request)
  // macOS keeps the app running without windows; a click on its Dock icon
  // starts afresh, as a launch does (R2.12).
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length > 0) return
    createWindow()
    reopen()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
