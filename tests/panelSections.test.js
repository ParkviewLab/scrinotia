// SPDX-FileCopyrightText: 2026 Gary Frattarola <garyf@parkviewlab.ai>
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { SECTION_IDS, cleanRolled, panelSections } from '../src/renderer/src/panelSections.js'

// The right panel as the app's page has it, so that the test fails if the
// page's markup and the module part ways.
function panel() {
  const html = readFileSync(join(import.meta.dirname, '..', 'src', 'renderer', 'index.html'), 'utf8')
  const page = new DOMParser().parseFromString(html, 'text/html')
  document.body.replaceChildren(document.importNode(page.getElementById('links'), true))
  return document.getElementById('links')
}
const section = (id) => document.querySelector(`[data-section="${id}"]`)
const head = (id) => section(id).querySelector('.section-head')

describe('the saved list of rolled-up sections (R6.7)', () => {
  it('keeps known sections, each once, in the order of the panel', () => {
    expect(cleanRolled(['outgoing', 'outline', 'outgoing', 'nonsense', 7])).toEqual(['outline', 'outgoing'])
  })
  it('gives none for anything that is not a list', () => {
    for (const saved of [undefined, null, 'outline', { outline: true }, 3]) expect(cleanRolled(saved)).toEqual([])
  })
})

describe('the sections of the right panel roll up and down (R6.7)', () => {
  it('finds the four sections of the page, each with its heading and its list', () => {
    panel()
    for (const id of SECTION_IDS) {
      expect(head(id).getAttribute('aria-controls')).toBe(id)
      expect(section(id).querySelector(`ul#${id}`)).not.toBeNull()
    }
    expect(document.querySelectorAll('[data-section]').length).toBe(SECTION_IDS.length)
  })
  it('starts with every section down', () => {
    const sections = panelSections(panel())
    expect(sections.rolled()).toEqual([])
    for (const id of SECTION_IDS) expect(head(id).getAttribute('aria-expanded')).toBe('true')
  })
  it('rolls a section up on a click of its heading and down on the next, telling of each', () => {
    const told = []
    const sections = panelSections(panel(), (ids) => told.push(ids))
    head('backlinks').click()
    expect(section('backlinks').classList.contains('rolled')).toBe(true)
    expect(head('backlinks').getAttribute('aria-expanded')).toBe('false')
    expect(section('outline').classList.contains('rolled')).toBe(false)
    head('outline').click()
    expect(sections.rolled()).toEqual(['outline', 'backlinks'])
    head('backlinks').click()
    expect(section('backlinks').classList.contains('rolled')).toBe(false)
    expect(head('backlinks').getAttribute('aria-expanded')).toBe('true')
    expect(told).toEqual([['backlinks'], ['outline', 'backlinks'], ['outline']])
  })
  it('rolls on a click of the count inside the heading', () => {
    const sections = panelSections(panel())
    document.getElementById('unlinked-count').click()
    expect(sections.rolled()).toEqual(['unlinked'])
  })
  it('applies a saved state without telling of it, and rolls down what the state leaves out', () => {
    const told = []
    const sections = panelSections(panel(), (ids) => told.push(ids))
    sections.set(['unlinked', 'outgoing'])
    expect(sections.rolled()).toEqual(['unlinked', 'outgoing'])
    expect(head('outgoing').getAttribute('aria-expanded')).toBe('false')
    sections.set(['outline', 'nonsense'])
    expect(sections.rolled()).toEqual(['outline'])
    expect(head('unlinked').getAttribute('aria-expanded')).toBe('true')
    expect(told).toEqual([])
  })
})
