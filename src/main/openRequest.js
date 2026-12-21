// SPDX-FileCopyrightText: 2026 Gary Frattarola <garyf@parkviewlab.ai>
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// A request from another program to open a file or a vault (R2.11): the link
// scrinotia://open?path=…[&heading=…][&line=…][&find=…][&reveal=1] or the command line
// --open <path> [--heading <text>] [--line <n>] [--find <text>] [--reveal]. Both are read by
// parseOpenRequest; findVaultFor chooses the vault that holds the file. The
// filesystem is reached only through the functions the caller passes in, so
// that the decisions can be tested.

import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'

const SCHEME = 'scrinotia://'

function positiveInt(value) {
  if (value == null || !/^\s*\d+\s*$/.test(String(value))) return null
  const n = Number(value)
  return n >= 1 ? n : null
}

function request(path, heading, line, find, reveal) {
  if (typeof path !== 'string' || !isAbsolute(path)) return null
  return { path: resolve(path), heading: heading ? heading : null, line: positiveInt(line), find: find ? find : null, reveal: reveal === true }
}

function parseLink(link) {
  let url
  try {
    url = new URL(link)
  } catch {
    return null
  }
  if (url.protocol !== 'scrinotia:' || url.hostname.toLowerCase() !== 'open') return null
  const q = url.searchParams
  return request(q.get('path'), q.get('heading'), q.get('line'), q.get('find'), q.get('reveal') === '1')
}

// input: a scrinotia:// link, or an argument vector (process.argv, or the one
// a second launch passes on). Returns { path, heading, line, find, reveal } or null;
// find (R2.11) is the text to find in the note, null when absent or empty; reveal,
// whether the file is also shown in the file tree (reveal=1 or --reveal).
export function parseOpenRequest(input) {
  if (typeof input === 'string') return parseLink(input)
  if (!Array.isArray(input)) return null
  const link = input.find((a) => typeof a === 'string' && a.toLowerCase().startsWith(SCHEME))
  if (link) return parseLink(link)
  const value = (flag) => {
    for (let i = 0; i < input.length; i++) {
      if (input[i] === flag) return typeof input[i + 1] === 'string' ? input[i + 1] : null
      if (typeof input[i] === 'string' && input[i].startsWith(`${flag}=`)) return input[i].slice(flag.length + 1)
    }
    return null
  }
  return request(value('--open'), value('--heading'), value('--line'), value('--find'), input.includes('--reveal'))
}

// Whether any folder of the path, or the file itself, is hidden (a dot-name).
export function inHiddenPath(path) {
  return path.split(/[\\/]/).some((part) => part.startsWith('.') && part !== '.' && part !== '..')
}

// The path of full inside root, with forward slashes, or null.
export function relativeIn(root, full) {
  const back = relative(resolve(root), resolve(full))
  if (!back || back === '..' || back.startsWith('..' + sep) || isAbsolute(back)) return null
  return back.split(sep).join('/')
}

// What a requested path names (R2.11): 'folder', opened as a vault itself;
// 'file', opened in the vault findVaultFor chooses; or null when it does not
// exist or lies in a hidden folder.
//   fs.isFolder(path)   whether the path is a folder
//   fs.exists(path)     whether the path is a file
export async function requestKind(path, fs) {
  if (inHiddenPath(path)) return null
  if (await fs.isFolder(path)) return 'folder'
  return (await fs.exists(path)) ? 'file' : null
}

// The vault for a file, as { root, rel } or null when it cannot be opened.
//   path        absolute path of the file
//   candidates  the open vaults, then the recent ones: [{ root, workspace }]
//   fs.exists(path)        whether the file exists
//   fs.lists(candidate, rel)   whether that vault or workspace lists the file
//   fs.isMarked(dir)       whether dir has .obsidian/ or .scrinotia/
//   fs.isWorkspace(dir)    whether dir is a folder of repositories, and the
//                          workspace preference is on
// Order (R2.11): the innermost candidate that contains and lists the file;
// the nearest folder above it that is marked or a workspace and lists it; the
// file's own folder.
export async function findVaultFor(path, candidates, fs) {
  if (inHiddenPath(path) || !(await fs.exists(path))) return null
  const inside = candidates
    .filter((c) => relativeIn(c.root, path))
    .sort((a, b) => resolve(b.root).length - resolve(a.root).length)
  for (const c of inside) {
    if (await fs.lists(c, relativeIn(c.root, path))) return { root: resolve(c.root), rel: relativeIn(c.root, path) }
  }
  for (let dir = dirname(path); ; dir = dirname(dir)) {
    const candidate = (await fs.isMarked(dir)) ? { root: dir, workspace: false } : (await fs.isWorkspace(dir)) ? { root: dir, workspace: true } : null
    if (candidate && (await fs.lists(candidate, relativeIn(dir, path)))) return { root: dir, rel: relativeIn(dir, path) }
    if (dirname(dir) === dir) break
  }
  const own = dirname(path)
  return { root: own, rel: relativeIn(own, path) }
}
