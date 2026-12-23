// SPDX-FileCopyrightText: 2026 Gary Frattarola <garyf@parkviewlab.ai>
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

// JSON, JSONC and JSON5 files shown read-only (R2.6): the grammar reads all
// three formats, quoted keys take the key colour, a file of invalid syntax is
// still shown, objects and arrays fold, and the find bar (R4.7) searches the
// document rather than the page, unfolding a fold that hides its match.

import { describe, it, expect, beforeAll, afterEach } from 'vitest'
import { ensureSyntaxTree, foldable, foldEffect, foldedRanges, syntaxTree } from '@codemirror/language'
import { isJsonFile, keyRanges, mountJson, textMatches } from '../src/renderer/src/jsonView.js'
import { renderAttachment } from '../src/renderer/src/attachments.js'

// jsdom lays nothing out; CodeMirror measures through these.
beforeAll(() => {
  const rect = () => ({ left: 0, right: 0, top: 0, bottom: 0, width: 0, height: 0 })
  for (const proto of [Range.prototype, Element.prototype]) {
    proto.getClientRects ??= () => []
    proto.getBoundingClientRect ??= rect
  }
})

afterEach(() => document.body.replaceChildren())

const SAMPLES = {
  json: `{"name": "scrinotia", "nested": {"a:b": "c:d", "list": ["x", {"k": "v"}]}, "n": 1}`,
  jsonc: `// settings\n{\n  "editor.tabSize": 2, /* inline */\n  "files.exclude": { "**/.git": true },\n  "": "empty key",\n}`,
  json5: `{\n  unquoted: 'single',\n  "quoted": 0x1F,\n  'singleKey': "double",\n  trailing: [1, 2, -.5,],\n}`,
}

async function mount(text, opts) {
  const host = document.createElement('div')
  document.body.append(host)
  const json = await mountJson(host, text, opts)
  ensureSyntaxTree(json.view.state, text.length, 5000)
  return { host, ...json }
}

const errors = (state) => {
  let n = 0
  syntaxTree(state).iterate({ enter: (node) => void (node.type.isError && n++) })
  return n
}
const keys = (state) => keyRanges(syntaxTree(state)).map(([a, b]) => state.sliceDoc(a, b))

describe('isJsonFile', () => {
  it('matches .json, .jsonc and .json5, case-insensitively', () => {
    for (const f of ['a.json', 'b.JSONC', 'c/d.json5']) expect(isJsonFile(f)).toBe(true)
    for (const f of ['a.js', 'a.json.md', 'json']) expect(isJsonFile(f)).toBe(false)
  })
})

describe('the grammar and the quoted keys', () => {
  it('reads all three formats without an error', async () => {
    for (const text of Object.values(SAMPLES)) expect(errors((await mount(text)).view.state)).toBe(0)
  })

  it('marks every quoted key as a key, and no string value', async () => {
    expect(keys((await mount(SAMPLES.json)).view.state)).toEqual(['"name"', '"nested"', '"a:b"', '"list"', '"k"', '"n"'])
    expect(keys((await mount(SAMPLES.jsonc)).view.state)).toEqual(['"editor.tabSize"', '"files.exclude"', '"**/.git"', '""'])
    // An unquoted key is the grammar's own property name, not marked here.
    expect(keys((await mount(SAMPLES.json5)).view.state)).toEqual(['"quoted"', "'singleKey'"])
  })

  it('draws the marked keys inside the string colour', async () => {
    const { view } = await mount(SAMPLES.json)
    const key = view.dom.querySelector('.json-key')
    expect(key.textContent).toBe('"name"')
    expect(key.parentElement.tagName).toBe('SPAN')
  })

  it('still shows a file of invalid syntax, with the keys it can read', async () => {
    const text = `{"a": , "b": [1, 2 }`
    const { view } = await mount(text)
    expect(view.state.doc.toString()).toBe(text)
    expect(keys(view.state)).toEqual(['"a"', '"b"'])
  })

  it('is read-only', async () => {
    const { view } = await mount(SAMPLES.json)
    expect(view.state.readOnly).toBe(true)
    expect(view.contentDOM.getAttribute('contenteditable')).toBe('false')
  })
})

describe('folding', () => {
  it('offers a fold for an object or array spanning lines', async () => {
    const { view } = await mount(SAMPLES.jsonc)
    const line = view.state.doc.line(2)
    expect(foldable(view.state, line.from, line.to)).not.toBeNull()
  })
})

describe('find (R4.7)', () => {
  const long = `{\n${Array.from({ length: 3000 }, (_, i) => `  "k${i}": ${i},`).join('\n')}\n  "deep": {\n    "needle": "far down"\n  }\n}`

  it('finds matches ignoring case unless asked', () => {
    expect(textMatches('Ab ab AB', 'ab')).toEqual([[0, 2], [3, 5], [6, 8]])
    expect(textMatches('Ab ab AB', 'ab', true)).toEqual([[3, 5]])
    expect(textMatches('x', '')).toEqual([])
  })

  it('counts matches in the whole document, not the drawn lines', async () => {
    const { view, find } = await mount(long)
    expect(view.dom.textContent).not.toContain('needle')
    expect(find('needle')).toBe(1)
    expect(find('"k1')).toBe(1111)
  })

  it('unfolds a fold that hides the current match', async () => {
    const { view, find, show } = await mount(long)
    const at = view.state.doc.toString().indexOf('"deep": {') + '"deep": {'.length
    const close = view.state.doc.toString().lastIndexOf('}', view.state.doc.length - 2)
    view.dispatch({ effects: foldEffect.of({ from: at, to: close }) })
    expect(foldedRanges(view.state).size).toBe(1)
    expect(find('needle')).toBe(1)
    show(0)
    expect(foldedRanges(view.state).size).toBe(0)
    expect(view.dom.querySelector('.json-find-current')?.textContent).toBe('needle')
  })

  it('clears the marks for an empty query', async () => {
    const { view, find, show } = await mount(SAMPLES.json)
    expect(find('scrinotia')).toBe(1)
    show(0)
    expect(view.dom.querySelectorAll('.json-find-current')).toHaveLength(1)
    expect(find('')).toBe(0)
    expect(view.dom.querySelectorAll('.json-find, .json-find-current')).toHaveLength(0)
  })
})

describe('renderAttachment for a JSON file', () => {
  const api = (text, size = text.length) => ({ statFile: async () => ({ size, mtime: 0 }), readNote: async () => text, openPath: async () => null })

  it('shows the view in the pane and returns its find', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const json = await renderAttachment(host, { path: 'cfg/settings.json5', url: '', api: api(SAMPLES.json5) })
    expect(host.querySelector('.attachment-json .json-view')).not.toBeNull()
    expect(host.querySelector('.json-view-embedded')).toBeNull()
    expect(json.find('quoted')).toBe(2) // "quoted" and unquoted
  })

  it('bounds the view when embedded', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    await renderAttachment(host, { path: 'a.json', url: '', api: api(SAMPLES.json), embedded: true })
    expect(host.querySelector('.json-view.json-view-embedded')).not.toBeNull()
  })

  it('describes a file over 2 MB instead of showing it', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const json = await renderAttachment(host, { path: 'big.json', url: '', api: api('{}', 3 * 1024 * 1024) })
    expect(json).toBeNull()
    expect(host.querySelector('.json-view')).toBeNull()
    expect(host.textContent).toContain('too large to show as text')
  })

  it('destroys the view once it leaves the page', async () => {
    const host = document.createElement('div')
    document.body.append(host)
    const { view } = await renderAttachment(host, { path: 'a.json', url: '', api: api(SAMPLES.json) })
    let destroyed = false
    const destroy = view.destroy.bind(view)
    view.destroy = () => {
      destroyed = true
      destroy()
    }
    host.remove()
    await new Promise((r) => setTimeout(r, 0))
    expect(destroyed).toBe(true)
  })
})
