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

import { readFile, writeFile, readdir, mkdir, rename, rm, stat } from 'node:fs/promises'
import { join, dirname, relative, delimiter } from 'node:path'
import { execFile } from 'node:child_process'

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

// What Claude Code has installed, against the app's `version`. Reads only.
// `state` is 'ok', 'missing', 'disabled' (turned off in settings.json) or
// 'version' (installed at another version).
export async function pluginStatus(version, configDir) {
  const installed = await readJson(join(configDir, 'plugins', 'installed_plugins.json'))
  const entries = installed?.plugins?.[PLUGIN_ID]
  const entry = Array.isArray(entries) ? (entries.find((e) => e?.scope === 'user') ?? entries[0]) : null
  const settings = await readJson(join(configDir, 'settings.json'))
  let state = 'ok'
  if (!entry) state = 'missing'
  else if (settings?.enabledPlugins?.[PLUGIN_ID] === false) state = 'disabled'
  else if (entry.version !== version) state = 'version'
  return { state, installedVersion: entry?.version ?? null, version }
}

const isFile = (p) => stat(p).then((s) => s.isFile(), () => false)

const run = (file, args, opts = {}) =>
  new Promise((resolve) => execFile(file, args, { timeout: 15000, windowsHide: true, ...opts }, (err, stdout, stderr) => resolve({ err, stdout: String(stdout ?? ''), stderr: String(stderr ?? '') })))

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

const quote = (s, platform) => {
  if (/^[\w@%+=:,./\\-]+$/.test(s)) return s
  return platform === 'win32' ? `"${s}"` : `'${s.replace(/'/g, `'\\''`)}'`
}

// Claude Code's own commands, as argument lists for `claude`: to add the
// marketplace folder and install the plugin, and to update both afterwards.
export function commandArgs(folder) {
  return {
    install: [
      ['plugin', 'marketplace', 'add', folder],
      ['plugin', 'install', PLUGIN_ID],
    ],
    update: [
      ['plugin', 'marketplace', 'update', MARKET],
      ['plugin', 'update', PLUGIN_ID],
    ],
  }
}

// The same commands as text for a terminal, the folder quoted where it needs it.
export function commandTexts(folder, platform = process.platform) {
  const text = (list) => list.map((args) => ['claude', ...args.map((a) => quote(a, platform))].join(' ')).join('\n')
  const { install, update } = commandArgs(folder)
  return { install: text(install), update: text(update) }
}

// What the Install or Update button does for a state: the plugin is installed
// when it is missing and updated when it is of another version; otherwise
// there is nothing to run (a plugin that is turned off is turned on in Claude
// Code, not by reinstalling it).
export const actionFor = (state) => (state === 'missing' ? 'install' : state === 'version' ? 'update' : null)

// Runs `claude` with each argument list in turn, without a shell, stopping at
// the first that fails. `output` is what they printed, each under its command.
export async function runCommands(claude, lists, { runCommand = run, env = process.env } = {}) {
  // A `claude` that is a script finds its interpreter on PATH, which a GUI app's lacks.
  const path = [dirname(claude), env.PATH, '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin'].filter(Boolean).join(delimiter)
  let output = ''
  for (const args of lists) {
    const { err, stdout, stderr } = await runCommand(claude, args, { env: { ...env, PATH: path }, timeout: 120000, maxBuffer: 4 * 1024 * 1024 })
    output += `$ claude ${args.join(' ')}\n${stdout}${stderr}`
    if (output && !output.endsWith('\n')) output += '\n'
    if (err) return { ok: false, output: output + `Failed: ${err.message.split('\n')[0]}\n` }
  }
  return { ok: true, output }
}
