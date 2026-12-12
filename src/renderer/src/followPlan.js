// SPDX-FileCopyrightText: 2026 Gary Frattarola <garyf@parkviewlab.ai>
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// What following a link comes to (R4.1), decided apart from the opening and
// the scrolling that main.js does. `from` is the note the link is written
// in: the open note, or the embedded note whose box holds the link (R3.7).

import { resolveLink, resolveRelative } from '../../shared/links.js'
import { splitLink } from '../../shared/markdown.js'

// Returns one of:
// - { external: url }: a link to the web or another program;
// - { path, subpath, own }: open the note at path, landing as subpath says;
//   own is true for a link with no target, which names a place in `from`;
// - { path: null, target, subpath, shown }: no note is found; target is the
//   text written (empty for a link with nothing to follow) and shown the
//   decoded link, for a message.
export function planFollow({ kind, ref, from }, files) {
  if (kind === 'href') {
    if (/^[a-z][a-z0-9+.-]*:/i.test(ref)) return { external: ref }
    let decoded = ref
    try {
      decoded = decodeURIComponent(ref)
    } catch {
      // keep the raw form
    }
    const hash = decoded.indexOf('#')
    const target = hash < 0 ? decoded : decoded.slice(0, hash)
    const subpath = hash < 0 ? null : decoded.slice(hash + 1)
    if (!target && subpath) return { path: from, subpath, own: true }
    const path = target ? resolveRelative(target, from, files) : null
    return { path, target, subpath, shown: decoded }
  }
  const { target, subpath } = splitLink(ref)
  if (!target) return subpath ? { path: from, subpath, own: true } : { path: null, target, subpath, shown: ref }
  return { path: resolveLink(target, from, files), target, subpath, shown: ref }
}

// The path of the note an element of the preview belongs to: the embedded
// note whose box holds it (R3.7), else the open note.
export function owningNote(el, current) {
  return el.closest('.note-embed')?.dataset.path ?? current
}
