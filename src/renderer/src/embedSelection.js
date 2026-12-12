// SPDX-FileCopyrightText: 2026 Gary Frattarola <garyf@parkviewlab.ai>
// SPDX-License-Identifier: AGPL-3.0-or-later

// Whether a selection's range begins or ends inside an embedded note (R3.7),
// whose words are not the open note's (R4.1, Copy Link to Selection).
export function reachesIntoEmbed(range) {
  return [range.startContainer, range.endContainer].some((node) => (node.nodeType === 1 ? node : node.parentElement)?.closest('.note-embed') != null)
}
