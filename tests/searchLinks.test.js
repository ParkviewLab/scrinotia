// SPDX-FileCopyrightText: 2026 Gary Frattarola <garyf@parkviewlab.ai>
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import {
  readSubpath,
  isSearchSubpath,
  placeOfSubpath,
  locateSubpath,
  linkTargetFor,
  formatSearchLink,
  searchLinkFor,
  offsetOfLine,
} from '../src/shared/searchLinks.js'
import { splitLink, parseLinks } from '../src/shared/markdown.js'

const NOTE = `---
title: the words in frontmatter
---
# Target

The far block appears first here, outside the section.

## Far Heading

Text under the **far** heading.

The far block paragraph is here. ^far-block

### Nested

Still in Far Heading's section.

## Other

The far block again, in another section.
`

const lineOf = (text, n) => text.split('\n')[n - 1]

describe('readSubpath', () => {
  it('reads heading and words', () => {
    expect(readSubpath('Far Heading:~:text=the far block')).toEqual({ heading: 'Far Heading', blockId: null, words: 'the far block' })
  })
  it('reads words with no heading', () => {
    expect(readSubpath(':~:text=the words')).toEqual({ heading: null, blockId: null, words: 'the words' })
  })
  it('reads a plain heading, a heading path and a block', () => {
    expect(readSubpath('Goals')).toEqual({ heading: 'Goals', blockId: null, words: null })
    expect(readSubpath('Top#Goals')).toEqual({ heading: 'Goals', blockId: null, words: null })
    expect(readSubpath('^para1')).toEqual({ heading: null, blockId: 'para1', words: null })
    expect(readSubpath(null)).toEqual({ heading: null, blockId: null, words: null })
  })
  it('keeps a # inside the words, not splitting them as a heading path', () => {
    expect(readSubpath('H:~:text=issue #12 is fixed').words).toBe('issue #12 is fixed')
    expect(readSubpath('H:~:text=issue #12 is fixed').heading).toBe('H')
  })
  it('tells a search subpath and its place', () => {
    expect(isSearchSubpath('H:~:text=w')).toBe(true)
    expect(isSearchSubpath('H')).toBe(false)
    expect(placeOfSubpath('H:~:text=w')).toBe('H')
    expect(placeOfSubpath(':~:text=w')).toBe(null)
    expect(placeOfSubpath('^id')).toBe('^id')
  })
})

describe('the wikilink parser keeps the target alone', () => {
  it('splits a search-link at its first # and |', () => {
    expect(splitLink('Target#Far Heading:~:text=the words|shown')).toEqual({
      target: 'Target',
      subpath: 'Far Heading:~:text=the words',
      alias: 'shown',
    })
  })
  it('keeps the target before the first # of the span the rename rewrites', () => {
    const text = 'See [[Target#Far Heading:~:text=issue #12|shown]].'
    const [link] = parseLinks(text)
    const span = text.slice(link.targetFrom, link.targetTo)
    expect(span.slice(0, span.indexOf('#'))).toBe(link.target)
    expect(link.target).toBe('Target')
    expect(link.subpath).toBe('Far Heading:~:text=issue #12')
  })
  it('decodes a Markdown link\'s search part', () => {
    const [link] = parseLinks('[x](Target.md#Far%20Heading:~:text=the%20far%20block)')
    expect(link.target).toBe('Target.md')
    expect(readSubpath(link.subpath)).toEqual({ heading: 'Far Heading', blockId: null, words: 'the far block' })
  })
})

describe('locateSubpath', () => {
  it('finds the words within the heading\'s section first', () => {
    const at = locateSubpath(NOTE, 'Far Heading:~:text=the far block')
    expect(at.by).toBe('words')
    expect(at.missing).toBe(null)
    expect(lineOf(NOTE, at.line)).toContain('The far block paragraph')
    expect(NOTE.slice(at.from, at.to).toLowerCase()).toBe('the far block')
  })
  it('matches across Markdown formatting and case', () => {
    const at = locateSubpath(NOTE, 'Far Heading:~:text=text under the FAR heading')
    expect(at.by).toBe('words')
    expect(NOTE.slice(at.from, at.to)).toBe('Text under the **far** heading')
  })
  it('falls back to the words anywhere in the note, skipping frontmatter', () => {
    const at = locateSubpath(NOTE, 'Other:~:text=appears first here')
    expect(at.by).toBe('words')
    expect(lineOf(NOTE, at.line)).toContain('appears first here')
    const w = locateSubpath(NOTE, ':~:text=the words in frontmatter')
    expect(w.by).toBe('top')
    expect(w.missing).toBe('words')
  })
  it('finds words when the heading is gone, without reporting it', () => {
    const at = locateSubpath(NOTE, 'No Such Heading:~:text=another section')
    expect(at.by).toBe('words')
    expect(at.missing).toBe(null)
  })
  it('falls back to the heading alone, then the top', () => {
    const h = locateSubpath(NOTE, 'Far Heading:~:text=not in this note')
    expect(h.by).toBe('heading')
    expect(h.missing).toBe('words')
    expect(lineOf(NOTE, h.line)).toBe('## Far Heading')
    const t = locateSubpath(NOTE, 'Nowhere:~:text=not in this note')
    expect(t).toMatchObject({ by: 'top', line: 1, missing: 'words' })
  })
  it('includes nested headings in the section', () => {
    const at = locateSubpath(NOTE, "Far Heading:~:text=still in far heading's section")
    expect(lineOf(NOTE, at.line)).toContain('Still in')
  })
  it('lands a heading link and a block link', () => {
    const h = locateSubpath(NOTE, 'far  heading')
    expect(h).toMatchObject({ by: 'heading', missing: null })
    expect(lineOf(NOTE, h.line)).toBe('## Far Heading')
    const b = locateSubpath(NOTE, '^far-block')
    expect(b).toMatchObject({ by: 'block', missing: null })
    expect(lineOf(NOTE, b.endLine)).toContain('^far-block')
    expect(locateSubpath(NOTE, 'Missing')).toMatchObject({ by: 'top', missing: 'heading' })
    expect(locateSubpath(NOTE, '^nope')).toMatchObject({ by: 'top', missing: 'block' })
    expect(locateSubpath(NOTE, null)).toMatchObject({ by: 'top', missing: null })
  })
  it('lands a block that is a list item on its own line', () => {
    const text = '# T\n\n- one\n- two ^li\n'
    expect(locateSubpath(text, '^li')).toMatchObject({ line: 4, endLine: 4, by: 'block' })
  })
})

describe('linkTargetFor', () => {
  const files = ['a/Note.md', 'b/Note.md', 'c/Unique.md', 'x/a/Note.md', 'pic.png']
  it('uses the name where it is unique', () => {
    expect(linkTargetFor('c/Unique.md', files)).toBe('Unique')
  })
  it('uses the shortest end of the path no other file shares', () => {
    expect(linkTargetFor('b/Note.md', files)).toBe('b/Note')
    expect(linkTargetFor('x/a/Note.md', files)).toBe('x/a/Note')
  })
  it('falls back to the whole path when one path is the end of another', () => {
    expect(linkTargetFor('a/Note.md', files)).toBe('a/Note')
  })
})

describe('formatSearchLink', () => {
  it('writes the web form with and without a heading', () => {
    expect(formatSearchLink({ target: 'Target', heading: 'Far Heading', words: 'the far\n block' })).toBe(
      '[[Target#Far Heading:~:text=the far block]]',
    )
    expect(formatSearchLink({ target: 'Target', heading: null, words: 'w' })).toBe('[[Target#:~:text=w]]')
  })
  it('refuses words a wikilink cannot carry and drops an unsafe heading', () => {
    expect(formatSearchLink({ target: 'T', heading: 'H', words: 'a | b' })).toBe(null)
    expect(formatSearchLink({ target: 'T', heading: 'H', words: 'a ]] b' })).toBe(null)
    expect(formatSearchLink({ target: 'T', heading: 'H', words: '  ' })).toBe(null)
    expect(formatSearchLink({ target: 'T', heading: 'C# notes', words: 'w' })).toBe('[[T#:~:text=w]]')
  })
  it('round-trips through the reader', () => {
    const link = formatSearchLink({ target: 'Target', heading: 'Far Heading', words: 'the far block' })
    const { subpath } = splitLink(link.slice(2, -2))
    expect(locateSubpath(NOTE, subpath).by).toBe('words')
  })
})

describe('searchLinkFor (Copy Link to Selection, R4.1)', () => {
  const text = '# Top\n\nIntro words.\n\n## Part A\n\nSome **bold** words here.\n\n### Deep\n\nDeeper words.\n'
  const files = ['Top.md', 'notes/Other.md', 'archive/Other.md']
  const at = (s) => text.indexOf(s)
  it('names the note, the nearest heading above and the words', () => {
    expect(searchLinkFor({ text, from: at('Some'), words: 'Some bold words', path: 'Top.md', files })).toBe('[[Top#Part A:~:text=Some bold words]]')
    expect(searchLinkFor({ text, from: at('Deeper'), words: 'Deeper words', path: 'Top.md', files })).toBe('[[Top#Deep:~:text=Deeper words]]')
  })
  it('leaves the heading out above the first heading', () => {
    expect(searchLinkFor({ text: 'plain words\n\n# H\n', from: 0, words: 'plain words', path: 'a.md', files: ['a.md'] })).toBe('[[a#:~:text=plain words]]')
  })
  it('qualifies a note whose name another file shares', () => {
    expect(searchLinkFor({ text, from: at('Intro'), words: 'Intro words.', path: 'notes/Other.md', files })).toBe('[[notes/Other#Top:~:text=Intro words.]]')
  })
  it('is null where the words hold | or ]] or are empty', () => {
    for (const words of ['a | b', 'a ]] b', '  ']) expect(searchLinkFor({ text, from: 0, words, path: 'Top.md', files })).toBeNull()
  })
})

describe('offsetOfLine', () => {
  it('gives the offset at which a 1-based line begins, clamped to the text', () => {
    expect(offsetOfLine('ab\ncd\nef', 1)).toBe(0)
    expect(offsetOfLine('ab\ncd\nef', 2)).toBe(3)
    expect(offsetOfLine('ab\ncd\nef', 3)).toBe(6)
    expect(offsetOfLine('ab\ncd\nef', 9)).toBe(8)
  })
})
