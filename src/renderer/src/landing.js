// SPDX-FileCopyrightText: 2026 Gary Frattarola <garyf@parkviewlab.ai>
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// Where following a link lands in a note, and what to say when part of it is
// not found (R4.1). The decision is pure; main.js scrolls and shows.

import { locateSubpath, readSubpath } from '../../shared/searchLinks.js'
import { renderedWords } from '../../shared/bookmarks.js'

const SHOWN = 80

// What to do for a link's subpath in the note's text: { line, endLine, terms,
// message }. line is null where the note stays at its top; terms are the
// lower-case { text } words to mark as a search result's are (R5.1), empty
// for a heading or a block; message is null, or says what was not found.
export function landing(text, subpath) {
  const at = locateSubpath(text, subpath)
  const { heading, blockId, words } = readSubpath(subpath)
  let message = null
  if (at.missing === 'heading') message = `The heading “${heading}” was not found in this note.`
  else if (at.missing === 'block') message = `The block “^${blockId}” was not found in this note.`
  else if (at.missing === 'words') {
    const shown = words.length > SHOWN ? `${words.slice(0, SHOWN)}…` : words
    message = `The words “${shown}” were not found in this note.`
  }
  if (at.by === 'top') return { line: null, endLine: null, terms: [], message }
  const terms =
    at.by === 'words'
      ? text
          .slice(at.from, at.to)
          .split('\n')
          .map(renderedWords)
          .filter(Boolean)
          .map((t) => ({ text: t.toLowerCase() }))
      : []
  return { line: at.line, endLine: at.endLine, terms, message }
}
