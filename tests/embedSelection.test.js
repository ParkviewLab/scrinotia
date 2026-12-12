// SPDX-FileCopyrightText: 2026 Gary Frattarola <garyf@parkviewlab.ai>
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { reachesIntoEmbed } from '../src/renderer/src/embedSelection.js'

const page = () => {
  document.body.innerHTML = '<div id="p"><p id="a">outside words</p><div class="note-embed"><p id="b">inside words</p></div><p id="c">more words</p></div>'
  const text = (id) => document.getElementById(id).firstChild
  return { text }
}

describe('a selection that reaches into an embedded note (R4.1)', () => {
  it('is false within the open note, before or after an embed', () => {
    const { text } = page()
    const r = document.createRange()
    r.setStart(text('a'), 0)
    r.setEnd(text('a'), 7)
    const after = document.createRange()
    after.setStart(text('c'), 0)
    after.setEnd(text('c'), 4)
    expect([r, after].map(reachesIntoEmbed)).toEqual([false, false])
  })
  it('is true when it starts before an embed and ends after it', () => {
    const { text } = page()
    const r = document.createRange()
    r.setStart(text('a'), 0)
    r.setEnd(text('c'), 4)
    expect(reachesIntoEmbed(r)).toBe(true)
  })
  it('is true when it starts, ends or lies inside the embed', () => {
    const { text } = page()
    const starts = document.createRange()
    starts.setStart(text('b'), 2)
    starts.setEnd(text('c'), 4)
    const ends = document.createRange()
    ends.setStart(text('a'), 0)
    ends.setEnd(text('b'), 3)
    const within = document.createRange()
    within.setStart(text('b'), 0)
    within.setEnd(text('b'), 6)
    expect([starts, ends, within].map(reachesIntoEmbed)).toEqual([true, true, true])
  })
})
