// SPDX-FileCopyrightText: 2026 Gary Frattarola <garyf@parkviewlab.ai>
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { parseOpenRequest, findVaultFor, inHiddenPath, requestKind } from '../src/main/openRequest.js'

describe('parseOpenRequest: links', () => {
  it('reads path, heading and line, percent-decoded', () => {
    expect(parseOpenRequest('scrinotia://open?path=%2FUsers%2Fg%2FMy%20Notes%2Fa%20b.md&heading=Goals%20%26%20more&line=12')).toEqual({
      path: '/Users/g/My Notes/a b.md',
      heading: 'Goals & more',
      line: 12,
      find: null,
      reveal: false,
    })
  })
  it('makes heading and line optional', () => {
    expect(parseOpenRequest('scrinotia://open?path=/a/b.md')).toEqual({ path: '/a/b.md', heading: null, line: null, find: null, reveal: false })
  })
  it('keeps a literal plus in an encoded path', () => {
    expect(parseOpenRequest('scrinotia://open?path=%2Fa%2Fc%2Bd.md').path).toBe('/a/c+d.md')
  })
  it('rejects other schemes, other hosts, relative and missing paths', () => {
    expect(parseOpenRequest('https://open?path=/a.md')).toBeNull()
    expect(parseOpenRequest('scrinotia://close?path=/a.md')).toBeNull()
    expect(parseOpenRequest('scrinotia://open?path=a.md')).toBeNull()
    expect(parseOpenRequest('scrinotia://open')).toBeNull()
    expect(parseOpenRequest('not a url')).toBeNull()
  })
  it('ignores a line that is not a positive whole number', () => {
    expect(parseOpenRequest('scrinotia://open?path=/a.md&line=0').line).toBeNull()
    expect(parseOpenRequest('scrinotia://open?path=/a.md&line=x').line).toBeNull()
    expect(parseOpenRequest('scrinotia://open?path=/a.md&line=-3').line).toBeNull()
  })
})

describe('parseOpenRequest: reveal (R2.11)', () => {
  it('reads reveal=1 from a link and --reveal from a command line', () => {
    expect(parseOpenRequest('scrinotia://open?path=/a/b.md&reveal=1').reveal).toBe(true)
    expect(parseOpenRequest(['x', '--open', '/a/b.md', '--reveal']).reveal).toBe(true)
    expect(parseOpenRequest(['x', '--reveal', '--open=/a/b.md', '--heading', 'H'])).toEqual({ path: '/a/b.md', heading: 'H', line: null, find: null, reveal: true })
  })
  it('takes any other value, or none, as no reveal', () => {
    expect(parseOpenRequest('scrinotia://open?path=/a.md').reveal).toBe(false)
    expect(parseOpenRequest('scrinotia://open?path=/a.md&reveal=0').reveal).toBe(false)
    expect(parseOpenRequest('scrinotia://open?path=/a.md&reveal=true').reveal).toBe(false)
    expect(parseOpenRequest(['x', '--open', '/a.md']).reveal).toBe(false)
  })
})

describe('parseOpenRequest: find (R2.11)', () => {
  it('reads a link\'s find, percent-decoded', () => {
    expect(parseOpenRequest('scrinotia://open?path=/a/b.md&heading=H&find=caf%C3%A9%20%26%20co%2B').find).toBe('café & co+')
  })
  it('reads --find and --find=, with spaces', () => {
    expect(parseOpenRequest(['x', '--open', '/a/b.md', '--find', 'two words', '--line', '4'])).toEqual({ path: '/a/b.md', heading: null, line: 4, find: 'two words', reveal: false })
    expect(parseOpenRequest(['x', '--open=/a/b.md', '--find=a b']).find).toBe('a b')
  })
  it('takes an absent or empty find as none', () => {
    expect(parseOpenRequest('scrinotia://open?path=/a.md').find).toBeNull()
    expect(parseOpenRequest('scrinotia://open?path=/a.md&find=').find).toBeNull()
    expect(parseOpenRequest(['x', '--open', '/a.md', '--find']).find).toBeNull()
    expect(parseOpenRequest(['x', '--open', '/a.md', '--find', '']).find).toBeNull()
  })
})

describe('parseOpenRequest: argument vectors', () => {
  it('finds --open, --heading and --line among other arguments', () => {
    const argv = ['/Applications/Scrinotia', '--no-sandbox', '--open', '/a/b.md', '--heading', 'Two words', '--line', '7']
    expect(parseOpenRequest(argv)).toEqual({ path: '/a/b.md', heading: 'Two words', line: 7, find: null, reveal: false })
  })
  it('accepts the --flag=value form and the dev-mode vector', () => {
    expect(parseOpenRequest(['electron', '.', '--open=/a/b.md', '--line=3'])).toEqual({ path: '/a/b.md', heading: null, line: 3, find: null, reveal: false })
  })
  it('takes a link among the arguments (xdg-open on Ubuntu)', () => {
    expect(parseOpenRequest(['scrinotia', '--flag', 'scrinotia://open?path=/a/b.md&heading=X'])).toEqual({ path: '/a/b.md', heading: 'X', line: null, find: null, reveal: false })
  })
  it('returns null without a request', () => {
    expect(parseOpenRequest(['/Applications/Scrinotia', '--inspect'])).toBeNull()
    expect(parseOpenRequest(['x', '--open'])).toBeNull()
    expect(parseOpenRequest(['x', '--open', 'relative.md'])).toBeNull()
    expect(parseOpenRequest(undefined)).toBeNull()
  })
})

describe('requestKind', () => {
  const fs = (folders, files) => ({ isFolder: async (p) => folders.includes(p), exists: async (p) => files.includes(p) })
  it('names a folder, which opens as a vault, and a file', async () => {
    expect(await requestKind('/Users/g/LibraryVault', fs(['/Users/g/LibraryVault'], []))).toBe('folder')
    expect(await requestKind('/Users/g/LibraryVault/a.md', fs([], ['/Users/g/LibraryVault/a.md']))).toBe('file')
  })
  it('refuses what does not exist and what lies in a hidden folder', async () => {
    expect(await requestKind('/Users/g/missing', fs([], []))).toBeNull()
    expect(await requestKind('/Users/g/.config', fs(['/Users/g/.config'], []))).toBeNull()
    expect(await requestKind('/Users/g/v/.obsidian/x.md', fs([], ['/Users/g/v/.obsidian/x.md']))).toBeNull()
  })
  it('reads a folder link with a trailing slash as the folder', () => {
    expect(parseOpenRequest('scrinotia://open?path=%2FUsers%2Fg%2FLibraryVault%2F').path).toBe('/Users/g/LibraryVault')
  })
})

describe('inHiddenPath', () => {
  it('flags a dot-name anywhere in the path', () => {
    expect(inHiddenPath('/a/.git/x.md')).toBe(true)
    expect(inHiddenPath('/a/.x.md')).toBe(true)
    expect(inHiddenPath('/a/b/x.md')).toBe(false)
  })
})

// A fake filesystem: files, folders with marks, workspaces, and what a workspace lists.
function fsOf({ files = [], marked = [], workspaces = [], notListed = [] } = {}) {
  return {
    exists: async (p) => files.includes(p),
    lists: async (c, rel) => !(c.workspace && notListed.some((n) => `${c.root}/${rel}` === n)),
    isMarked: async (d) => marked.includes(d),
    isWorkspace: async (d) => workspaces.includes(d),
  }
}

describe('findVaultFor', () => {
  const file = '/v/outer/inner/n.md'
  it('prefers the innermost containing vault, open or recent', async () => {
    const fs = fsOf({ files: [file] })
    const got = await findVaultFor(file, [{ root: '/v/outer', workspace: false }, { root: '/v/outer/inner', workspace: false }, { root: '/elsewhere', workspace: false }], fs)
    expect(got).toEqual({ root: '/v/outer/inner', rel: 'n.md' })
  })
  it('falls through a workspace that does not list the file', async () => {
    const fs = fsOf({ files: [file], notListed: [file] })
    const got = await findVaultFor(file, [{ root: '/v/outer', workspace: true }, { root: '/v', workspace: false }], fs)
    expect(got).toEqual({ root: '/v', rel: 'outer/inner/n.md' })
  })
  it('searches upward for a folder with marks', async () => {
    const fs = fsOf({ files: [file], marked: ['/v/outer'] })
    expect(await findVaultFor(file, [], fs)).toEqual({ root: '/v/outer', rel: 'inner/n.md' })
  })
  it('takes the nearest of a marked folder and a workspace', async () => {
    const fs = fsOf({ files: [file], marked: ['/v'], workspaces: ['/v/outer'] })
    expect(await findVaultFor(file, [], fs)).toEqual({ root: '/v/outer', rel: 'inner/n.md' })
  })
  it('skips a workspace above that does not list the file, going on upward', async () => {
    const fs = fsOf({ files: [file], marked: ['/v'], workspaces: ['/v/outer'], notListed: [file] })
    expect(await findVaultFor(file, [], fs)).toEqual({ root: '/v', rel: 'outer/inner/n.md' })
  })
  it('falls back to the file\'s own folder', async () => {
    expect(await findVaultFor(file, [], fsOf({ files: [file] }))).toEqual({ root: '/v/outer/inner', rel: 'n.md' })
  })
  it('opens nothing for a missing file or a hidden path', async () => {
    expect(await findVaultFor('/a/missing.md', [], fsOf())).toBeNull()
    expect(await findVaultFor('/a/.hidden/x.md', [], fsOf({ files: ['/a/.hidden/x.md'] }))).toBeNull()
  })
  it('ignores a candidate that does not contain the file', async () => {
    const got = await findVaultFor(file, [{ root: '/v/outer/inn', workspace: false }], fsOf({ files: [file] }))
    expect(got.root).toBe('/v/outer/inner')
  })
})
