// SPDX-FileCopyrightText: 2026 Gary Frattarola <garyf@parkviewlab.ai>
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { createIndex } from '../src/main/linkIndex.js'

function memoryVault(files) {
  const store = new Map(Object.entries(files))
  return createIndex({ list: async () => [...store.keys()], read: async (p) => store.get(p) })
}

const WIKI = '[[Old#Heading:~:text=issue #12 is fixed|shown]]'
const BARE = '[[Old#:~:text=w]]'
const MD = '[x](Old.md#H:~:text=the%20words)'

const VAULT = {
  'Old.md': '# Old\n\n## Heading\n\nissue #12 is fixed, and w, and the words.\n',
  'Source.md': `# Source\n\nFirst ${WIKI}.\n\nSecond ${BARE}.\n\nThird ${MD}.\n`,
  'Sub/Crlf.md': `# Crlf\r\n\r\n${WIKI} and ${MD}\r\n`,
}

describe('search-links when a note is renamed (R2.4)', () => {
  it('rewrites only the target, keeping everything after the # and the alias', async () => {
    const index = memoryVault(VAULT)
    await index.rebuild()
    const edits = index.planRename([['Old.md', 'New name.md']])
    const source = edits.find((e) => e.path === 'Source.md')
    expect(source.text).toBe(
      VAULT['Source.md']
        .replace('[[Old#Heading', '[[New name#Heading')
        .replace('[[Old#:~:text=w]]', '[[New name#:~:text=w]]')
        .replace('(Old.md#H:~:text=the%20words)', '(New%20name.md#H:~:text=the%20words)'),
    )
    expect(source.text).toContain('[[New name#Heading:~:text=issue #12 is fixed|shown]]')
    expect(source.text).toContain('[[New name#:~:text=w]]')
  })

  it('does the same when the note moves to another folder', async () => {
    const index = memoryVault(VAULT)
    await index.rebuild()
    const edits = index.planRename([['Old.md', 'Moved/Old.md']])
    const source = edits.find((e) => e.path === 'Source.md')
    expect(source.text).toBe(VAULT['Source.md'].replace('(Old.md#H', '(Moved/Old.md#H'))
    const crlf = edits.find((e) => e.path === 'Sub/Crlf.md')
    expect(crlf.text).toBe(VAULT['Sub/Crlf.md'].replace('(Old.md#H', '(../Moved/Old.md#H'))
    expect(crlf.text).toContain('\r\n')
  })

  it('keeps the words and alias byte-for-byte when the name and the folder both change', async () => {
    const index = memoryVault(VAULT)
    await index.rebuild()
    const edits = index.planRename([['Old.md', 'Moved/Newer.md']])
    for (const e of edits) {
      expect(e.text).toContain('#Heading:~:text=issue #12 is fixed|shown]]')
      expect(e.text).toContain('#H:~:text=the%20words)')
      expect(e.text).not.toContain('Old')
    }
    expect(edits.find((e) => e.path === 'Source.md').text).toContain('[[Newer#:~:text=w]]')
  })
})

describe('search-links in backlinks and outgoing links (R4.3)', () => {
  it('lists a note that links only by a search-link as a backlink', async () => {
    const index = memoryVault({
      'Target.md': '# Target\n\n## Far Heading\n\nthe words\n',
      'ByWiki.md': 'See [[Target#Far Heading:~:text=the words|there]].\n',
      'ByBare.md': 'See [[Target#:~:text=the words]].\n',
      'ByMarkdown.md': '\nSee [x](Target.md#Far%20Heading:~:text=the%20words).\n',
      'Other.md': 'Nothing here.\n',
    })
    await index.rebuild()
    expect(index.backlinks('Target.md').map((b) => [b.source, b.line])).toEqual([
      ['ByBare.md', 1],
      ['ByMarkdown.md', 2],
      ['ByWiki.md', 1],
    ])
  })

  it('shows an outgoing search-link without the words', async () => {
    const index = memoryVault({
      'Target.md': '# Target\n',
      'A.md': '[[Target#Far Heading:~:text=the words]] [[Target#:~:text=w]] [[Target#Far Heading:~:text=x|alias]]\n',
    })
    await index.rebuild()
    const out = index.outgoing('A.md')
    expect(out.map((o) => o.resolved)).toEqual(['Target.md', 'Target.md', 'Target.md'])
    expect(out.map((o) => o.text)).toEqual(['Target', 'Target', 'alias'])
  })

  // In the same note, a link with no target is labelled by its place.
  it('labels a same-note search-link by its place, without the words', async () => {
    const index = memoryVault({ 'A.md': '# A\n\n[[#Heading:~:text=the words]]\n' })
    await index.rebuild()
    expect(index.outgoing('A.md').map((o) => o.text)).toEqual(['#Heading'])
  })

  it('labels a same-note search-link with no heading "this note" and carries its subpath', async () => {
    const index = memoryVault({ 'A.md': '# A\n\n[[#:~:text=w]] [[#Heading|alias]] [x](B.md#H:~:text=v)\n', 'B.md': '# H\n' })
    await index.rebuild()
    const out = index.outgoing('A.md')
    expect(out.map((o) => [o.text, o.resolved, o.subpath])).toEqual([
      ['this note', 'A.md', ':~:text=w'],
      ['alias', 'A.md', 'Heading'],
      ['B.md', 'B.md', 'H:~:text=v'],
    ])
  })
})
