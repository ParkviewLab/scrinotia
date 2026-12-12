// SPDX-FileCopyrightText: 2026 Gary Frattarola <garyf@parkviewlab.ai>
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { planFollow, owningNote } from '../src/renderer/src/followPlan.js'

const files = ['Host.md', 'Notes/Inner.md', 'Notes/Sibling.md', 'Other.md']

describe('a link inside an embedded note (R4.1, R3.7)', () => {
  it('is owned by the embed whose box holds it, else by the open note', () => {
    document.body.innerHTML =
      '<div id="pv"><a id="own">x</a><div class="note-embed" data-path="Notes/Inner.md"><a id="in">y</a>' +
      '<div class="note-embed" data-path="Notes/Sibling.md"><a id="deep">z</a></div></div></div>'
    const el = (id) => document.getElementById(id)
    expect(owningNote(el('own'), 'Host.md')).toBe('Host.md')
    expect(owningNote(el('in'), 'Host.md')).toBe('Notes/Inner.md')
    expect(owningNote(el('deep'), 'Host.md')).toBe('Notes/Sibling.md')
  })

  it('lands a same-note link in the note that owns it, not the open one', () => {
    const from = 'Notes/Inner.md'
    expect(planFollow({ kind: 'wikilink', ref: '#Heading', from }, files)).toEqual({ path: from, subpath: 'Heading', own: true })
    expect(planFollow({ kind: 'wikilink', ref: '#:~:text=w', from }, files)).toEqual({ path: from, subpath: ':~:text=w', own: true })
    expect(planFollow({ kind: 'href', ref: '#Heading', from }, files)).toEqual({ path: from, subpath: 'Heading', own: true })
    expect(planFollow({ kind: 'href', ref: '#Heading%20Two', from }, files)).toEqual({ path: from, subpath: 'Heading Two', own: true })
  })

  it('reads a link with a target from the note that owns it', () => {
    // A Markdown link is relative to its own note's folder; a name in the
    // owner's folder wins over one elsewhere.
    expect(planFollow({ kind: 'href', ref: 'Sibling.md#H', from: 'Notes/Inner.md' }, files)).toMatchObject({ path: 'Notes/Sibling.md', subpath: 'H' })
    expect(planFollow({ kind: 'href', ref: '../Other.md', from: 'Notes/Inner.md' }, files).path).toBe('Other.md')
    const dup = [...files, 'Sibling.md']
    expect(planFollow({ kind: 'wikilink', ref: 'Sibling', from: 'Notes/Inner.md' }, dup).path).toBe('Notes/Sibling.md')
    expect(planFollow({ kind: 'wikilink', ref: 'Sibling', from: 'Host.md' }, dup).path).toBe('Sibling.md')
  })

  it('reports a link to nothing, an external link, and a link with nothing to follow', () => {
    expect(planFollow({ kind: 'wikilink', ref: 'Missing#H', from: 'Host.md' }, files)).toMatchObject({ path: null, target: 'Missing', subpath: 'H' })
    expect(planFollow({ kind: 'href', ref: 'gone.md', from: 'Host.md' }, files)).toMatchObject({ path: null, shown: 'gone.md' })
    expect(planFollow({ kind: 'href', ref: 'https://example.org/#a', from: 'Host.md' }, files)).toEqual({ external: 'https://example.org/#a' })
    expect(planFollow({ kind: 'wikilink', ref: '#', from: 'Host.md' }, files)).toMatchObject({ path: null, target: '' })
  })
})
