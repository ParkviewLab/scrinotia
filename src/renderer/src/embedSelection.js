// SPDX-FileCopyrightText: 2026 Gary Frattarola <garyf@parkviewlab.ai>
// SPDX-License-Identifier: AGPL-3.0-or-later

const elementOf = (node) => (node.nodeType === 1 ? node : node.parentElement)

// Whether a selection's range begins, ends or lies inside an embedded note, or
// passes over one (R3.7): the words of an embed are not the open note's
// (R4.1, Copy Link to Selection).
export function reachesIntoEmbed(range) {
  if ([range.startContainer, range.endContainer].some((node) => elementOf(node)?.closest('.note-embed') != null)) return true
  const scope = elementOf(range.commonAncestorContainer)
  return scope != null && [...scope.querySelectorAll('.note-embed')].some((box) => range.intersectsNode(box))
}
