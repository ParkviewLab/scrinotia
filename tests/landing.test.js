// SPDX-FileCopyrightText: 2026 Gary Frattarola <garyf@parkviewlab.ai>
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { landing } from '../src/renderer/src/landing.js'

const note = ['# Top', '', 'Intro text.', '', '## Plan', '', 'The **far** block of text', 'and more words.', '', 'A tagged item ^tag-1', '', '## Later', '', 'The far block again.'].join('\n')

describe('landing', () => {
  it('lands on a heading, marking nothing', () => {
    expect(landing(note, 'plan')).toEqual({ line: 5, endLine: 5, terms: [], message: null })
  })
  it('lands on a block', () => {
    const at = landing(note, '^tag-1')
    expect(at.line).toBe(10)
    expect(at.terms).toEqual([])
    expect(at.message).toBeNull()
  })
  it('lands on words, with lower-case terms by line and without the markup', () => {
    const at = landing(note, 'Plan:~:text=the far block of text and more')
    expect(at.line).toBe(7)
    expect(at.endLine).toBe(8)
    expect(at.terms).toEqual([{ text: 'the far block of text' }, { text: 'and more' }])
    expect(at.message).toBeNull()
  })
  it('lands on words anywhere in the note when the heading is gone, with no message', () => {
    const at = landing(note, 'Gone:~:text=intro text')
    expect(at.line).toBe(3)
    expect(at.terms).toEqual([{ text: 'intro text' }])
    expect(at.message).toBeNull()
  })
  it('names a missing heading and stays at the top', () => {
    expect(landing(note, 'Gone')).toEqual({
      line: null,
      endLine: null,
      terms: [],
      message: 'The heading “Gone” was not found in this note.',
    })
  })
  it('names a missing block and stays at the top', () => {
    const at = landing(note, '^nope')
    expect(at.line).toBeNull()
    expect(at.message).toBe('The block “^nope” was not found in this note.')
  })
  it('names missing words, staying at the heading when it exists', () => {
    const at = landing(note, 'Plan:~:text=no such words')
    expect(at.line).toBe(5)
    expect(at.terms).toEqual([])
    expect(at.message).toBe('The words “no such words” were not found in this note.')
    const top = landing(note, ':~:text=no such words')
    expect(top.line).toBeNull()
    expect(top.message).toBe('The words “no such words” were not found in this note.')
  })
  it('shortens long missing words in the message', () => {
    const at = landing(note, `:~:text=${'x'.repeat(200)}`)
    expect(at.message).toBe(`The words “${'x'.repeat(80)}…” were not found in this note.`)
  })
  it('stays at the top for a link with no subpath', () => {
    expect(landing(note, '')).toEqual({ line: null, endLine: null, terms: [], message: null })
  })
})
