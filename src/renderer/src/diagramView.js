// SPDX-FileCopyrightText: 2026 Gary Frattarola <garyf@parkviewlab.ai>
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// Pan and zoom for a Mermaid diagram (R3.8.1) and an SVG image (R2.6). The diagram's SVG is drawn at
// its natural size inside a frame that clips it, and moved with a CSS
// transform: dragging pans; the scroll wheel, a two-finger scroll or a pinch
// zooms about the pointer; a double-click zooms in one step at the point
// clicked. A view is { s, x, y }: the scale and the SVG's offset in the frame.

const MIN_SCALE = 0.05
const MAX_SCALE = 40
const STEP = 1.6

// The views kept across redraws while one note stays open, by diagram key.
const views = new Map()
let viewsFor = null

// Forgets every kept view when the note shown is not the one they belong to.
export function keepViewsFor(notePath) {
  if (viewsFor === notePath) return
  views.clear()
  viewsFor = notePath
}

// A length such as "120", "120px" or "12.5pt" as a number of pixels; null for
// a percentage, a missing value or anything else.
function lengthOf(value) {
  const m = /^\s*(\d*\.?\d+)\s*(px|pt|pc|in|cm|mm|)\s*$/i.exec(value ?? '')
  if (!m) return null
  const unit = { '': 1, px: 1, pt: 96 / 72, pc: 16, in: 96, cm: 96 / 2.54, mm: 96 / 25.4 }[m[2].toLowerCase()]
  return Number(m[1]) * unit
}

// The size { w, h } an SVG file declares, from its viewBox or else its width
// and height; null when it declares none. Only attributes are read: the
// text is parsed, never inserted into the page, so nothing in it runs.
export function svgSizeFromText(text) {
  let root
  try {
    const doc = new DOMParser().parseFromString(String(text), 'image/svg+xml')
    root = doc.documentElement
    if (!root || root.localName !== 'svg' || doc.getElementsByTagName('parsererror').length) return null
  } catch {
    return null
  }
  const vb = (root.getAttribute('viewBox') ?? '').trim().split(/[\s,]+/).map(Number)
  if (vb.length === 4 && vb.every(Number.isFinite) && vb[2] > 0 && vb[3] > 0) return { w: vb[2], h: vb[3] }
  const w = lengthOf(root.getAttribute('width'))
  const h = lengthOf(root.getAttribute('height'))
  return w > 0 && h > 0 ? { w, h } : null
}

// An <img> of an SVG with only a viewBox can report no natural size. Reads
// the size from the file's text (readText() resolves to it) and keeps it on
// the element, where naturalSize finds it, and on any clone of it.
export async function ensureImageSize(img, readText) {
  if (img.naturalWidth > 0 && img.naturalHeight > 0) return
  const size = svgSizeFromText(await readText().catch(() => ''))
  if (!size) return
  img.dataset.naturalWidth = String(size.w)
  img.dataset.naturalHeight = String(size.h)
}

// The natural size: an image's own, else the one ensureImageSize kept; a
// diagram's from its viewBox (Mermaid always sets one).
function naturalSize(el) {
  if (el instanceof HTMLImageElement) {
    if (el.naturalWidth > 0 && el.naturalHeight > 0) return { w: el.naturalWidth, h: el.naturalHeight }
    return { w: Number(el.dataset.naturalWidth) || 300, h: Number(el.dataset.naturalHeight) || 150 }
  }
  const vb = el.viewBox?.baseVal
  if (vb && vb.width > 0 && vb.height > 0) return { w: vb.width, h: vb.height }
  const r = el.getBBox()
  return { w: r.width || 1, h: r.height || 1 }
}

// frame: an element in the document that holds svg (a Mermaid <svg> or an
// <img>, loaded) and clips it.
// options.key: where to keep the view across redraws (none in full screen).
// options.fillHeight: the frame's height is set by CSS (full screen); otherwise
// it is the diagram's height at the frame's width, as before pan and zoom.
// options.onMenu(event, controls): the right-click menu.
export function attachPanZoom(frame, svg, { key = null, fillHeight = false, onMenu } = {}) {
  const { w, h } = naturalSize(svg)
  svg.setAttribute('width', String(w))
  svg.setAttribute('height', String(h))
  svg.style.maxWidth = 'none'
  frame.classList.add('diagram-frame')

  let view = null
  let touched = false // moved by the reader; otherwise it follows the frame's size

  const size = () => ({ fw: frame.clientWidth, fh: frame.clientHeight })
  const setHeight = () => {
    if (!fillHeight) frame.style.height = `${Math.ceil(h * Math.min(1, frame.clientWidth / w))}px`
  }
  const apply = () => {
    svg.style.transform = `translate(${view.x}px, ${view.y}px) scale(${view.s})`
    if (key) views.set(key, { ...view, w, h })
  }
  const fit = () => {
    const { fw, fh } = size()
    const s = Math.min(fw / w, fh / h, fillHeight ? Infinity : 1)
    view = { s, x: (fw - w * s) / 2, y: (fh - h * s) / 2 }
    touched = false
    apply()
  }
  // Scales by factor about the frame point (px, py), within the limits.
  const zoomAt = (factor, px, py) => {
    const s = Math.min(MAX_SCALE, Math.max(MIN_SCALE, view.s * factor))
    const k = s / view.s
    view = { s, x: px - (px - view.x) * k, y: py - (py - view.y) * k }
    touched = true
    apply()
  }
  const point = (e) => {
    const r = frame.getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top]
  }

  setHeight()
  const kept = key && views.get(key)
  if (kept && kept.w === w && kept.h === h) {
    view = { s: kept.s, x: kept.x, y: kept.y }
    touched = true
    apply()
  } else fit()

  // A frame that changes size (the panel resized, full screen arriving)
  // keeps the reader's view, or is fitted again if the reader has not moved it.
  const resizer = new ResizeObserver(() => {
    if (!frame.isConnected) return resizer.disconnect()
    setHeight()
    if (!touched) fit()
  })
  resizer.observe(frame)

  frame.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault()
      // A pinch arrives as a wheel event with ctrlKey and small deltas.
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0025))
      zoomAt(factor, ...point(e))
    },
    { passive: false },
  )

  frame.addEventListener('dblclick', (e) => {
    e.preventDefault()
    zoomAt(STEP, ...point(e))
  })

  frame.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    e.preventDefault()
    frame.setPointerCapture(e.pointerId)
    frame.classList.add('panning')
    let last = [e.clientX, e.clientY]
    const move = (ev) => {
      if (ev.buttons === 0) return end()
      view = { ...view, x: view.x + ev.clientX - last[0], y: view.y + ev.clientY - last[1] }
      last = [ev.clientX, ev.clientY]
      touched = true
      apply()
    }
    // Ends however the pointer is let go, as the panel splitters do.
    const end = () => {
      frame.classList.remove('panning')
      frame.removeEventListener('pointermove', move)
      for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) frame.removeEventListener(type, end)
      if (frame.hasPointerCapture(e.pointerId)) frame.releasePointerCapture(e.pointerId)
    }
    frame.addEventListener('pointermove', move)
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) frame.addEventListener(type, end)
  })

  const controls = { fit, svg }
  frame.addEventListener('contextmenu', (e) => {
    e.preventDefault()
    e.stopPropagation()
    onMenu?.(e, controls)
  })
  return controls
}
