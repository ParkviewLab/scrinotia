// SPDX-FileCopyrightText: 2026 Gary Frattarola <garyf@parkviewlab.ai>
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { createPreview } from '../src/renderer/src/preview.js'

const preview = createPreview({ assetUrl: () => null, resolves: () => true })
const drawn = (text, opts) => {
  const el = document.createElement('div')
  preview.render(text, el, opts)
  return el
}

describe('attributes the preview keeps (R3.2)', () => {
  it("aligns a table's columns as its delimiter row says", () => {
    const text = ['| L | C | R | - |', '|:--|:-:|--:|---|', '| a | b | c | d |'].join('\n')
    for (const opts of [undefined, { lines: true }]) {
      const el = drawn(text, opts)
      const of = (sel) => [...el.querySelectorAll(sel)].map((c) => c.getAttribute('align'))
      expect(of('th')).toEqual(['left', 'center', 'right', null])
      expect(of('td')).toEqual(['left', 'center', 'right', null])
    }
  })
  it('begins an ordered list at the number it is written with', () => {
    expect(drawn('3. three\n4. four').querySelector('ol').getAttribute('start')).toBe('3')
    expect(drawn('1. one\n2. two').querySelector('ol').hasAttribute('start')).toBe(false)
  })
  it('keeps the layout attributes of HTML written in a note', () => {
    const el = drawn(
      [
        '<img src="https://example.org/a.png" width="200" height="50">',
        '',
        '<table><tr><td colspan="2" rowspan="3" valign="top">x</td></tr></table>',
        '',
        '<p dir="rtl" lang="he">x</p>',
      ].join('\n'),
    )
    const img = el.querySelector('img')
    expect([img.getAttribute('width'), img.getAttribute('height')]).toEqual(['200', '50'])
    const td = el.querySelector('td')
    expect([td.getAttribute('colspan'), td.getAttribute('rowspan'), td.getAttribute('valign')]).toEqual(['2', '3', 'top'])
    const p = el.querySelector('p[dir]')
    expect([p.getAttribute('dir'), p.getAttribute('lang')]).toEqual(['rtl', 'he'])
  })
  it('still drops scripts, handlers and links of other schemes', () => {
    const el = drawn(
      [
        '<img src="javascript:alert(1)" onerror="alert(1)" width="10">',
        '',
        '<a href="file:///etc/passwd" align="left">x</a>',
        '',
        '<script>alert(1)</script>',
        '',
        '<p style="x" formaction="https://example.org/">y</p>',
      ].join('\n'),
    )
    const img = el.querySelector('img')
    expect(img.hasAttribute('src')).toBe(false)
    expect(img.hasAttribute('onerror')).toBe(false)
    expect(img.getAttribute('width')).toBe('10')
    expect(el.querySelector('a').hasAttribute('href')).toBe(false)
    expect(el.querySelector('script')).toBeNull()
    expect(el.innerHTML).not.toContain('formaction')
  })
})

describe('a wikilink in a table (R4.1)', () => {
  it('follows the note named before \\|, in a table and outside one', () => {
    const text = ['| Machine |', '|---|', '| [[00 - Pacific\\|Pacific]] |', '', 'See [[Plan#Goals\\|the goals]] and [[Plan|plain]].'].join('\n')
    for (const opts of [undefined, { lines: true }]) {
      const links = [...drawn(text, opts).querySelectorAll('a.wikilink')]
      expect(links.map((a) => [a.getAttribute('data-wikilink'), a.textContent])).toEqual([
        ['00 - Pacific', 'Pacific'],
        ['Plan#Goals', 'the goals'],
        ['Plan', 'plain'],
      ])
    }
  })
})
