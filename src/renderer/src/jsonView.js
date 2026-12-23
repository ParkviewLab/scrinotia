// SPDX-FileCopyrightText: 2026 Gary Frattarola <garyf@parkviewlab.ai>
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// JSON, JSONC and JSON5 files shown read-only (R2.6): a CodeMirror view,
// coloured as the source editor colours code, with a fold marker beside every
// object and array that spans lines. One grammar reads all three formats: the
// JavaScript grammar from @codemirror/language-data, parsing the file as a
// single expression, so comments, unquoted keys and single quotes are read.
//
// The find bar (R4.7) cannot search the view's page, since CodeMirror draws
// only the lines near the viewport and leaves folded text off it; find() and
// show() search the document itself and mark the matches in the view.

import { EditorState, Prec, StateEffect, StateField } from '@codemirror/state'
import { Decoration, EditorView, ViewPlugin } from '@codemirror/view'
import { codeFolding, foldGutter, foldedRanges, syntaxHighlighting, syntaxTree, unfoldEffect } from '@codemirror/language'
import { languageFor } from './editor/codeLanguages.js'
import { highlightStyle } from './editor/editor.js'

const JSON_FILE = /\.(json|jsonc|json5)$/i

export function isJsonFile(path) {
  return JSON_FILE.test(path)
}

// The grammar, loaded once: JavaScript, its top rule a single expression, so
// that a leading { is an object, not a block.
let grammar = null
function jsonLanguage() {
  grammar ??= languageFor('javascript')
    .load()
    .then((support) => support.language.configure({ top: 'SingleExpression' }))
  return grammar
}

// The JavaScript grammar tags a quoted key as a string, like a string value.
// A key is the String that opens a Property (a PatternProperty after error
// recovery on invalid input) and is followed by its ":".
export function keyRanges(tree, from = 0, to = tree.length) {
  const out = []
  tree.iterate({
    from,
    to,
    enter(node) {
      if (node.name !== 'Property' && node.name !== 'PatternProperty') return
      const first = node.node.firstChild
      if (first?.name === 'String' && first.nextSibling?.name === ':') out.push([first.from, first.to])
    },
  })
  return out
}

const keyMark = Decoration.mark({ class: 'json-key' })

function keyMarks(view) {
  const tree = syntaxTree(view.state)
  const marks = []
  for (const { from, to } of view.visibleRanges) for (const [a, b] of keyRanges(tree, from, to)) marks.push(keyMark.range(a, b))
  return Decoration.set(marks, true)
}

// At the highest precedence the mark sits inside the highlighter's string
// span, so that its colour is the one shown.
const quotedKeys = Prec.highest(
  ViewPlugin.fromClass(
    class {
      constructor(view) {
        this.decorations = keyMarks(view)
      }
      update(u) {
        if (u.docChanged || u.viewportChanged || syntaxTree(u.startState) !== syntaxTree(u.state)) this.decorations = keyMarks(u.view)
      }
    },
    { decorations: (v) => v.decorations },
  ),
)

// The find bar's matches: { ranges: [[from, to]], at } in document positions.
const setFind = StateEffect.define()
const matchMark = Decoration.mark({ class: 'json-find' })
const currentMark = Decoration.mark({ class: 'json-find-current' })
const findMarks = StateField.define({
  create: () => Decoration.none,
  update(marks, tr) {
    for (const e of tr.effects) {
      if (!e.is(setFind)) continue
      const { ranges, at } = e.value
      return Decoration.set(ranges.map(([a, b], i) => (i === at ? currentMark : matchMark).range(a, b)))
    }
    return marks
  },
  provide: (f) => EditorView.decorations.from(f),
})

// The positions of query in text, ignoring case unless caseSensitive, as the
// preview's find does (previewFind.js).
export function textMatches(text, query, caseSensitive = false) {
  if (!query) return []
  const hay = caseSensitive ? text : text.toLowerCase()
  const needle = caseSensitive ? query : query.toLowerCase()
  const out = []
  for (let at = hay.indexOf(needle); at >= 0; at = hay.indexOf(needle, at + needle.length)) out.push([at, at + needle.length])
  return out
}

// Shows text in parent as a read-only JSON view; embedded, the view is kept
// to a bounded height and scrolls within it. Returns { view, find, show }:
// find(query, caseSensitive) marks every match and returns their number;
// show(i) makes match i current, unfolding any fold that hides it, and
// scrolls it into view. The view is destroyed once parent leaves the page.
export async function mountJson(parent, text, { embedded = false } = {}) {
  const language = await jsonLanguage()
  const view = new EditorView({
    parent,
    state: EditorState.create({
      doc: text,
      extensions: [
        EditorState.readOnly.of(true),
        EditorView.editable.of(false),
        language,
        syntaxHighlighting(highlightStyle),
        quotedKeys,
        codeFolding({ placeholderText: '…' }),
        foldGutter({ markerDOM: (open) => marker(open) }),
        findMarks,
      ],
    }),
  })
  view.dom.classList.add('json-view')
  if (embedded) view.dom.classList.add('json-view-embedded')

  let ranges = []
  const find = (query, caseSensitive = false) => {
    ranges = textMatches(view.state.doc.toString(), query, caseSensitive)
    view.dispatch({ effects: setFind.of({ ranges, at: -1 }) })
    return ranges.length
  }
  const show = (at) => {
    const hit = ranges[at]
    if (!hit) return
    const effects = [setFind.of({ ranges, at })]
    foldedRanges(view.state).between(0, view.state.doc.length, (from, to) => {
      if (from < hit[1] && to > hit[0]) effects.push(unfoldEffect.of({ from, to }))
    })
    effects.push(EditorView.scrollIntoView(hit[0], { y: 'center' }))
    view.dispatch({ effects })
  }

  const watcher = new MutationObserver(() => {
    if (parent.isConnected) return
    watcher.disconnect()
    view.destroy()
  })
  watcher.observe(document.body, { childList: true, subtree: true })
  return { view, find, show }
}

function marker(open) {
  const el = document.createElement('span')
  el.className = 'json-fold-marker'
  el.textContent = open ? '▾' : '▸'
  el.title = open ? 'Fold' : 'Unfold'
  return el
}
