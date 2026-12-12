// SPDX-FileCopyrightText: 2026 Gary Frattarola <garyf@parkviewlab.ai>
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { createPreview } from '../src/renderer/src/preview.js'

const preview = createPreview({
  assetUrl: () => null,
  resolves: () => true,
  resolvePath: (target) => (target === 'Target' ? 'Target.md' : null),
})
const drawn = (text, opts) => {
  const el = document.createElement('div')
  preview.render(text, el, opts)
  return el
}

describe('search-links in the preview (R4.1)', () => {
  it('labels a search-link without an alias by its note and heading, not its words', () => {
    const a = drawn('See [[Target#Far Heading:~:text=the far words]].').querySelector('a.wikilink')
    expect(a.textContent).toBe('Target › Far Heading')
    expect(a.getAttribute('data-wikilink')).toBe('Target#Far Heading:~:text=the far words')
  })

  it('labels a search-link without a heading by its note alone', () => {
    const a = drawn('See [[Target#:~:text=w]].').querySelector('a.wikilink')
    expect(a.textContent).toBe('Target')
    expect(a.getAttribute('data-wikilink')).toBe('Target#:~:text=w')
  })

  it('labels a same-note search-link by its heading', () => {
    const a = drawn('See [[#Far Heading:~:text=w]].').querySelector('a.wikilink')
    expect(a.textContent).toBe('#Far Heading')
    expect(a.getAttribute('data-wikilink')).toBe('#Far Heading:~:text=w')
  })

  it('labels a same-note search-link with no heading "this note", or by its alias', () => {
    expect(drawn('See [[#:~:text=w]].').querySelector('a.wikilink').textContent).toBe('this note')
    expect(drawn('See [[#:~:text=w|here]].').querySelector('a.wikilink').textContent).toBe('here')
  })

  it('reads a search-link in a table, its alias pipe written \\|', () => {
    const table = '| Finding | Why |\n| --- | --- |\n| [[Target#Far Heading:~:text=the far words\\|shown]] | reason |\n'
    const a = drawn(table).querySelector('td a.wikilink')
    expect(a.textContent).toBe('shown')
    expect(a.getAttribute('data-wikilink')).toBe('Target#Far Heading:~:text=the far words')
  })

  it('reads a link holding a single ], quoted or not, ending at the first ]]', () => {
    for (const body of ['Target#Far Heading:~:text="see [x]"', 'Target#Far Heading:~:text=index arr[0] here']) {
      const a = drawn(`A [[${body}]] B`).querySelector('a.wikilink')
      expect(a.textContent).toBe('Target › Far Heading')
      expect(a.getAttribute('data-wikilink')).toBe(body)
    }
  })

  it('shows the alias of a search-link and still carries the whole subpath', () => {
    const a = drawn('See [[Target#Far Heading:~:text=issue #12 is fixed|shown]].').querySelector('a.wikilink')
    expect(a.textContent).toBe('shown')
    expect(a.getAttribute('data-wikilink')).toBe('Target#Far Heading:~:text=issue #12 is fixed')
  })

  it('leaves a plain heading link labelled as before', () => {
    expect(drawn('[[Target#Far Heading]]').querySelector('a.wikilink').textContent).toBe('Target › Far Heading')
  })

  it('passes an embed only the heading, not the words, as its data-sub', () => {
    const el = drawn('![[Target#Far Heading:~:text=w]]')
    const embed = el.querySelector('.note-embed')
    expect(embed.getAttribute('data-path')).toBe('Target.md')
    expect(embed.getAttribute('data-sub')).toBe('Far Heading')
  })

  it('passes an embed with words alone an empty data-sub, and a block id whole', () => {
    expect(drawn('![[Target#:~:text=w]]').querySelector('.note-embed').getAttribute('data-sub')).toBe('')
    expect(drawn('![[Target#^blk:~:text=w]]').querySelector('.note-embed').getAttribute('data-sub')).toBe('^blk')
  })
})
