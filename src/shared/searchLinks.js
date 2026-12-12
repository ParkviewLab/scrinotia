// SPDX-FileCopyrightText: 2026 Gary Frattarola <garyf@parkviewlab.ai>
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// Search-links (R4.1): a link's subpath may carry, after an optional heading,
// the web's text-fragment marker and the words to land on:
// "Heading:~:text=the words", or ":~:text=the words" with no heading. This
// module reads that form, finds the place it names in a note's text, and
// writes the form for Copy Link to Selection. It is pure: no DOM, no I/O.

import { listHeadings, stripFrontmatter } from './sections.js'
import { locateRendered, headingPath } from './bookmarks.js'
import { resolveLink } from './links.js'

const MARK = ':~:text='

const headingKey = (s) => s.trim().replace(/\s+/g, ' ').toLowerCase()

// Words may be written in double quotes, with any " inside them as \", so
// that they can hold "]" or end with one: "see [x]" (R4.1). One pair of
// surrounding quotes is taken off.
function unquote(w) {
  return w.length >= 2 && w.startsWith('"') && w.endsWith('"') ? w.slice(1, -1).replace(/\\"/g, '"') : w
}

// A link's subpath read as { heading, blockId, words }, each null when
// absent. A heading path ("A#B") keeps only its last part, as embeds do.
export function readSubpath(subpath) {
  if (subpath == null) return { heading: null, blockId: null, words: null }
  const s = String(subpath)
  const at = s.indexOf(MARK)
  const head = (at < 0 ? s : s.slice(0, at)).trim()
  const words = at < 0 ? null : unquote(s.slice(at + MARK.length).replace(/\s+/g, ' ').trim()) || null
  if (head.startsWith('^')) return { heading: null, blockId: head.slice(1) || null, words }
  const heading = head ? head.split('#').pop().trim() || null : null
  return { heading, blockId: null, words }
}

// Whether a subpath is a search-link's.
export function isSearchSubpath(subpath) {
  return subpath != null && String(subpath).includes(MARK)
}

// How a link with no target, which names a place in its own note, reads when
// it has no shown text: its heading or block, or "this note" where it has
// neither (a search-link of words alone).
export function placeLabel(subpath) {
  const place = placeOfSubpath(subpath)
  return place ? `#${place}` : 'this note'
}

// The part of a subpath that names a heading or block, without the words:
// what an embed (R3.7) and a link's label use.
export function placeOfSubpath(subpath) {
  if (subpath == null) return null
  const s = String(subpath)
  const at = s.indexOf(MARK)
  const head = (at < 0 ? s : s.slice(0, at)).trim()
  return head || null
}

function lineStarts(text) {
  const starts = [0]
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') starts.push(i + 1)
  return starts
}

const lineAt = (starts, pos) => {
  let lo = 0
  let hi = starts.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (starts[mid] <= pos) lo = mid
    else hi = mid - 1
  }
  return lo + 1
}

const LIST_ITEM = /^\s*([-*+]|\d+[.)])\s/

// The 1-based lines of the paragraph or list item marked ^id, or null.
function findBlock(text, id) {
  const lines = text.split('\n')
  const marker = new RegExp(`(?:^|\\s)\\^${id.replace(/[.*+?^${}()|[\]\\-]/g, '\\$&')}\\s*$`)
  let inFence = false
  for (let i = 0; i < lines.length; i++) {
    if (/^\s*(```|~~~)/.test(lines[i])) inFence = !inFence
    if (inFence || !marker.test(lines[i])) continue
    let start = i
    // A paragraph runs back to its first line; a list item's continuation
    // line runs back to the line that starts the item, and no further.
    while (!LIST_ITEM.test(lines[start]) && start > 0 && lines[start - 1].trim() !== '' && !/^#{1,6}\s/.test(lines[start - 1])) start--
    return { line: start + 1, endLine: i + 1 }
  }
  return null
}

// Where a link with this subpath lands in a note's text (R4.1). Returns
// { line, endLine, from, to, by, missing }:
// - by is 'words' (from/to span the words in the source), 'heading',
//   'block' or 'top';
// - line and endLine are 1-based (line 1 for the top);
// - missing names what was asked for and not found: null, 'heading',
//   'block' or 'words'. Found words never report a missing heading.
export function locateSubpath(text, subpath) {
  const { heading, blockId, words } = readSubpath(subpath)
  const top = { line: 1, endLine: 1, from: 0, to: 0, by: 'top', missing: null }
  if (blockId) {
    const b = findBlock(text, blockId)
    return b ? { ...b, from: null, to: null, by: 'block', missing: null } : { ...top, missing: 'block' }
  }
  const starts = lineStarts(text)
  const lastLine = starts.length
  const bodyLine = lineAt(starts, text.length - stripFrontmatter(text).length)
  let section = null
  if (heading) {
    const want = headingKey(heading)
    const all = listHeadings(text)
    const i = all.findIndex((h) => headingKey(h.text) === want)
    if (i >= 0) {
      const h = all[i]
      const next = all.slice(i + 1).find((x) => x.level <= h.level)
      section = { line: h.line, endLine: next ? next.line - 1 : lastLine }
    }
  }
  if (words) {
    const tries = section ? [section, { line: bodyLine, endLine: lastLine }] : [{ line: bodyLine, endLine: lastLine }]
    for (const t of tries) {
      const hit = locateRendered(text, t.line, t.endLine, words)
      if (hit) {
        return {
          line: lineAt(starts, hit.from),
          endLine: lineAt(starts, Math.max(hit.from, hit.to - 1)),
          from: hit.from,
          to: hit.to,
          by: 'words',
          missing: null,
        }
      }
    }
  }
  const missing = words ? 'words' : heading && !section ? 'heading' : null
  if (section) return { line: section.line, endLine: section.line, from: null, to: null, by: 'heading', missing }
  return { ...top, missing }
}

// Whether text can be written as a wikilink's target followed by "#".
const writableTarget = (t) => t !== '' && !/[#|^]|\[\[|\]\]/.test(t)

// The text that names a note in a link, or null where none can be written
// (R4.1, Copy Link to Selection): its name without ".md", or else the
// shortest end of its path, that resolves to the note from a note in any
// folder of the vault (R4.2), and holds nothing a wikilink cannot carry.
export function linkTargetFor(path, files) {
  const parts = path.split('/')
  const folders = [...new Set(files.map((f) => f.slice(0, f.lastIndexOf('/') + 1)))]
  if (!folders.includes('')) folders.push('')
  const sources = folders.map((d) => `${d}_`)
  for (let k = 1; k <= parts.length; k++) {
    const target = parts.slice(-k).join('/').replace(/\.md$/i, '')
    if (writableTarget(target) && sources.every((from) => resolveLink(target, from, files) === path)) return target
  }
  return null
}

// A search-link for the words, as Copy Link to Selection writes it, or null
// when the words cannot be carried in a wikilink (empty, or holding "|", "[["
// or "]]"), or the target cannot be written (empty, or holding "#", "|", "^",
// "[[" or "]]"). Words holding "]", or beginning or ending with '"', are put
// in quotes. A heading that a wikilink cannot carry is left out.
export function formatSearchLink({ target, heading, words }) {
  const w = String(words ?? '').replace(/\s+/g, ' ').trim()
  if (!writableTarget(String(target ?? '')) || !w || /\||\[\[|\]\]/.test(w)) return null
  const written = /\]|^"|"$/.test(w) ? `"${w.replace(/"/g, '\\"')}"` : w
  const h = String(heading ?? '').replace(/\s+/g, ' ').trim()
  const safeHeading = h && !/[|#]|\[\[|\]\]/.test(h) && !h.includes(MARK) ? h : ''
  return `[[${target}#${safeHeading}${MARK}${written}]]`
}

// The source offset at which a 1-based line begins (clamped to the text).
export function offsetOfLine(text, line) {
  let pos = 0
  for (let n = 1; n < line; n++) {
    const next = text.indexOf('\n', pos)
    if (next < 0) return text.length
    pos = next + 1
  }
  return pos
}

// The search-link Copy Link to Selection writes for a selection (R4.1), or
// null where it is not offered. `from` is the selection's offset in the
// note's text, `words` the selection as it reads in the preview, `path` the
// note's path and `files` every file of the vault. The heading is the
// nearest one above the selection.
// The link is offered only where following it would land on the selection
// itself, text[from, to): words that read differently from the source (a
// link, an escape, table cells, frontmatter), or that occur earlier under a
// heading of the same name, give null, so that the selection must be changed.
export function searchLinkFor({ text, from, to = from, words, path, files }) {
  const heading = headingPath(text, from).at(-1) ?? ''
  const link = formatSearchLink({ target: linkTargetFor(path, files), heading, words })
  if (!link) return null
  const at = locateSubpath(text, link.slice(link.indexOf('#') + 1, -2))
  return at.by === 'words' && at.from >= from && at.from < to ? link : null
}
