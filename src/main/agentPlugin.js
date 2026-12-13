// SPDX-FileCopyrightText: 2026 Gary Frattarola <garyf@parkviewlab.ai>
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// Scrinotia's Claude Code plugin (R6.10). At each start the app copies the
// plugin, with the local marketplace that holds it, to a folder of its own in
// the app's data folder, the plugin's manifest given the app's version, so
// that the path Claude Code is told stays the same across updates and on an
// AppImage. Agent Set-up finds the `claude` command, reads what Claude Code
// has installed, and runs Claude Code's own plugin commands. Nothing here
// writes, moves or deletes anything in Claude Code's configuration folder:
// `pluginStatus` only reads it, and the commands are Claude Code's to carry out.
//
// No Electron import: the app's folders and version are passed in, so the
// module is tested as plain Node.

import { readFile, writeFile, readdir, mkdir, rename, rm, rmdir, stat } from 'node:fs/promises'
import { join, dirname, relative, delimiter, resolve } from 'node:path'
import { execFile } from 'node:child_process'
import { compareVersions } from '../shared/version.js'

export const MARKET = 'scrinotia'
export const PLUGIN = 'scrinotia'
export const PLUGIN_ID = `${PLUGIN}@${MARKET}`

const PLUGIN_MANIFEST = join(PLUGIN, '.claude-plugin', 'plugin.json')
const MARKET_MANIFEST = join('.claude-plugin', 'marketplace.json')

async function filesUnder(dir) {
  const out = []
  for (const d of await readdir(dir, { withFileTypes: true, recursive: true })) if (d.isFile()) out.push(relative(dir, join(d.parentPath, d.name)))
  return out
}

// Writes a file by a temporary name moved over the old one, so that nothing
// reads it half written. A file that already holds these bytes is left alone.
async function put(file, data) {
  const old = await readFile(file).catch(() => null)
  if (old && Buffer.compare(old, data) === 0) return
  await mkdir(dirname(file), { recursive: true })
  const tmp = `${file}.tmp-${process.pid}`
  await writeFile(tmp, data)
  await rename(tmp, file)
}

// The manifests carry no version in the repository; the app's own is written
// into them as they are copied, so there is no second place to keep it.
function stamp(rel, data, version) {
  if (rel === PLUGIN_MANIFEST) return Buffer.from(JSON.stringify({ ...JSON.parse(data), version }, null, 2) + '\n')
  if (rel === MARKET_MANIFEST) {
    const market = JSON.parse(data)
    market.plugins = (market.plugins ?? []).map((p) => ({ ...p, version }))
    return Buffer.from(JSON.stringify(market, null, 2) + '\n')
  }
  return data
}

// Copies the shipped marketplace folder `from` to `to` at the app's `version`.
// Files no longer shipped are removed from `to`, which is the app's own.
export async function writeMarketplace(from, version, to) {
  const shipped = await filesUnder(from)
  for (const rel of shipped) await put(join(to, rel), stamp(rel, await readFile(join(from, rel)), version))
  for (const rel of await filesUnder(to).catch(() => [])) if (!shipped.includes(rel)) await rm(join(to, rel), { force: true })
  await pruneEmpty(to)
}

// Removes the folders under `dir` that hold nothing, deepest first; `dir` itself stays.
async function pruneEmpty(dir) {
  for (const d of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    if (!d.isDirectory()) continue
    const sub = join(dir, d.name)
    await pruneEmpty(sub)
    if ((await readdir(sub).catch(() => [1])).length === 0) await rmdir(sub).catch(() => {})
  }
}

const readJson = async (file) => {
  try {
    return JSON.parse(await readFile(file, 'utf8'))
  } catch {
    return null
  }
}

// Claude Code's configuration folder: CLAUDE_CONFIG_DIR where it is set, as
// Claude Code reads it, else .claude in the home folder.
export const claudeConfigDir = (env, home) => env.CLAUDE_CONFIG_DIR || join(home, '.claude')

// What Claude Code has installed for the user, against the app's `version`.
// Reads only. `state` is 'missing' (no user-scope install; an install for one
// project or local scope alone does not count), 'ok', 'version' (another
// version, older or not comparable) or 'newer' (newer than the app's).
// `disabled` is true when settings.json turns the plugin off, whatever its version.
export async function pluginStatus(version, configDir) {
  const installed = await readJson(join(configDir, 'plugins', 'installed_plugins.json'))
  const entries = installed?.plugins?.[PLUGIN_ID]
  const entry = Array.isArray(entries) ? entries.find((e) => e?.scope === 'user') : null
  const settings = await readJson(join(configDir, 'settings.json'))
  const disabled = !!entry && settings?.enabledPlugins?.[PLUGIN_ID] === false
  let state = 'ok'
  if (!entry) state = 'missing'
  else if (entry.version !== version) state = compareVersions(entry.version, version) === 1 ? 'newer' : 'version'
  return { state, disabled, installedVersion: entry?.version ?? null, version }
}

// Where Claude Code has the marketplace `scrinotia` from, read from
// known_marketplaces.json: 'absent' (not configured), 'same' (the folder
// `folder`) or 'elsewhere' (another folder, or not a folder at all). Reads only.
export async function marketplaceStatus(folder, configDir, platform = process.platform) {
  const known = await readJson(join(configDir, 'plugins', 'known_marketplaces.json'))
  const entry = known?.[MARKET]
  if (!entry) return { state: 'absent', path: null }
  const path = typeof entry.source?.path === 'string' ? entry.source.path : null
  const norm = (p) => (platform === 'win32' ? resolve(p).toLowerCase() : resolve(p))
  return { state: path && norm(path) === norm(folder) ? 'same' : 'elsewhere', path }
}

const isFile = (p) => stat(p).then((s) => s.isFile(), () => false)

// Runs a program without a shell, its standard input closed at once so that a
// prompt reads end-of-file and cannot hang it.
const run = (file, args, opts = {}) =>
  new Promise((done) => {
    const child = execFile(file, args, { timeout: 15000, windowsHide: true, ...opts }, (err, stdout, stderr) => done({ err, stdout: String(stdout ?? ''), stderr: String(stderr ?? '') }))
    child.stdin?.on('error', () => {})
    child.stdin?.end()
  })

// Finds Claude Code's `claude` command. A GUI app's PATH is often minimal (on
// macOS it lacks the folders a shell adds), so the places Claude Code installs
// itself to are checked too. On Windows `where` is asked first, then the same
// places. Returns the path, or null.
export async function findClaude({ platform = process.platform, env = process.env, home, exists = isFile, runCommand = run } = {}) {
  const win = platform === 'win32'
  const names = win ? ['claude.exe', 'claude.cmd', 'claude'] : ['claude']
  if (win) {
    const { err, stdout } = await runCommand('where', ['claude'])
    const lines = err ? [] : stdout.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
    const pick = lines.find((l) => /\.exe$/i.test(l)) ?? lines[0]
    if (pick && (await exists(pick))) return pick
  }
  const dirs = [
    ...(env.PATH ?? '').split(delimiter).filter(Boolean),
    join(home, '.local', 'bin'),
    join(home, '.claude', 'local'),
    ...(win ? [] : ['/opt/homebrew/bin', '/usr/local/bin']),
  ]
  for (const dir of dirs) for (const name of names) if (await exists(join(dir, name))) return join(dir, name)
  return null
}

// Scrinotia runs the command without a shell, which on Windows reaches an
// executable but not a .cmd or .bat shim (an npm install of Claude Code).
export const isRunnable = (path, platform = process.platform) => !!path && (platform !== 'win32' || /\.exe$/i.test(path))

// A word for a terminal: bare where it holds nothing a shell treats specially,
// else quoted: single quotes on macOS and Linux, double quotes on Windows
// (where cmd.exe still expands a % inside them; the window says so).
const quote = (s, platform) => {
  if (platform === 'win32' ? /^[\w@+=:,./\\-]+$/.test(s) : /^[\w@%+=:,./-]+$/.test(s)) return s
  return platform === 'win32' ? `"${s}"` : `'${s.replace(/'/g, `'\\''`)}'`
}

// Claude Code's own commands, as argument lists for `claude`.
const ARGS = {
  add: (folder) => ['plugin', 'marketplace', 'add', folder],
  remove: ['plugin', 'marketplace', 'remove', MARKET],
  refresh: ['plugin', 'marketplace', 'update', MARKET],
  install: ['plugin', 'install', PLUGIN_ID],
  update: ['plugin', 'update', PLUGIN_ID],
  disable: ['plugin', 'disable', PLUGIN_ID],
}

// The commands for an `action` ('install' or 'update') given where Claude Code
// has the marketplace from (`marketplace`, from marketplaceStatus): the folder
// is added where Claude Code has no marketplace of the name, the marketplace
// is refreshed where it already points at the folder, and one that points
// elsewhere is removed and added again, so that the plugin always comes from
// the folder Scrinotia keeps.
export function commandPlan(action, folder, marketplace, disabled = false) {
  const step = action === 'update' ? ARGS.update : ARGS.install
  if (marketplace === 'same') return [ARGS.refresh, step]
  // Removing a marketplace uninstalls its plugins (Claude Code, 2026-12-12), so
  // after a remove the plugin is installed afresh, whatever the action; and the
  // install turns it on, so a plugin the person had turned off is turned off again.
  if (marketplace === 'elsewhere') return [ARGS.remove, ARGS.add(folder), ARGS.install, ...(disabled ? [ARGS.disable] : [])]
  return [ARGS.add(folder), step]
}

// The commands as text for a terminal, the folder quoted where it needs it:
// the first install, the update after an app update, and the move of a
// marketplace that Claude Code has from another folder.
export function commandTexts(folder, platform = process.platform) {
  const text = (list) => list.map((args) => ['claude', ...args.map((a) => quote(a, platform))].join(' ')).join('\n')
  return {
    install: text(commandPlan('install', folder, 'absent')),
    update: text(commandPlan('update', folder, 'same')),
    move: text(commandPlan('install', folder, 'elsewhere')),
  }
}

// What the Install or Update button does for a state: the plugin is installed
// when it is missing and updated when it is of another, older version;
// otherwise there is nothing to run (a plugin that is turned off is turned on
// in Claude Code, not by reinstalling it; one newer than the app's is left).
// An installation at the right version that comes from another folder is moved
// to this one, so that later updates come from the app's own copy.
export const actionFor = (state, marketplace) =>
  state === 'missing' ? 'install' : state === 'version' || (state === 'ok' && marketplace === 'elsewhere') ? 'update' : null

// Runs `claude` with each argument list in turn, without a shell, stopping at
// the first that fails. `output` is what they printed, each under its command;
// `results` holds each command run, its arguments as one string, whether it
// succeeded, and where it did not a short `error` (the first line of its error output).
export async function runCommands(claude, lists, { runCommand = run, env = process.env } = {}) {
  // A `claude` that is a script finds its interpreter on PATH, which a GUI app's lacks.
  const path = [dirname(claude), env.PATH, '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin'].filter(Boolean).join(delimiter)
  let output = ''
  const results = []
  for (const args of lists) {
    const { err, stdout, stderr } = await runCommand(claude, args, { env: { ...env, PATH: path }, timeout: 120000, maxBuffer: 4 * 1024 * 1024 })
    output += `$ claude ${args.join(' ')}\n${stdout}${stderr}`
    if (output && !output.endsWith('\n')) output += '\n'
    if (err) {
      const first = (text) => text.split(/\r?\n/).map((l) => l.trim()).find(Boolean)
      const why = err.killed || err.signal ? `stopped (${err.signal ?? 'timed out'})` : (first(stderr) ?? first(stdout) ?? first(err.message) ?? 'failed')
      results.push({ args: args.join(' '), ok: false, error: why.slice(0, 300) })
      return { ok: false, output: output + `Failed: ${err.message.split('\n')[0]}\n`, results }
    }
    results.push({ args: args.join(' '), ok: true })
  }
  return { ok: true, output, results }
}

// The one line of JSON that `scrinotia --agent-setup` prints (R6.11), and its
// exit status. `before` and `after` are the states Agent Set-up reads (the
// shape of currentState: plugin, marketplace, action), `commands` the results
// of the commands run, and `error` why the plugin could not be made current.
// The plugin is current when the state read afterwards calls for no action:
// it is installed for the user, at the app's version or newer, from the app's
// own folder. Turned off or not, it is left so.
export function agentSetupReport({ appVersion, before = null, commands = [], after = null, error = null }) {
  const now = after ?? before
  let why = error
  if (!why && !now) why = 'The plugin\'s state could not be read'
  if (!why && now.action !== null) why = 'The plugin is not current after the commands ran'
  const ok = !why
  const report = {
    app: PLUGIN,
    appVersion,
    pluginBefore: before?.plugin?.installedVersion ?? null,
    pluginAfter: now?.plugin?.installedVersion ?? null,
    state: before?.plugin?.state ?? null,
    disabled: before?.plugin?.disabled ?? false,
    marketplace: before?.marketplace?.state ?? null,
    action: before?.action ?? null,
    commands,
    ok,
    ...(ok ? {} : { error: why }),
  }
  return { line: JSON.stringify(report), code: ok ? 0 : 1 }
}
