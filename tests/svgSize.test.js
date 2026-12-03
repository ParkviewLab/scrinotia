// SPDX-FileCopyrightText: 2026 Gary Frattarola <garyf@parkviewlab.ai>
// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom
import { describe, it, expect } from 'vitest'
import { svgSizeFromText } from '../src/renderer/src/diagramView.js'

const svg = (attrs) => `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}><rect width="1" height="1"/></svg>`

describe('svgSizeFromText', () => {
  it('reads a viewBox, whatever its separators', () => {
    expect(svgSizeFromText(svg('viewBox="0 0 120 80"'))).toEqual({ w: 120, h: 80 })
    expect(svgSizeFromText(svg('viewBox="-5,-5,40.5,20"'))).toEqual({ w: 40.5, h: 20 })
  })
  it('prefers the viewBox to width and height', () => {
    expect(svgSizeFromText(svg('width="10" height="10" viewBox="0 0 300 200"'))).toEqual({ w: 300, h: 200 })
  })
  it('reads width and height with units', () => {
    expect(svgSizeFromText(svg('width="200px" height="100px"'))).toEqual({ w: 200, h: 100 })
    expect(svgSizeFromText(svg('width="96" height="1in"'))).toEqual({ w: 96, h: 96 })
  })
  it('returns null for no size, a percentage, a zero viewBox, or invalid input', () => {
    expect(svgSizeFromText(svg(''))).toBeNull()
    expect(svgSizeFromText(svg('width="100%" height="100%"'))).toBeNull()
    expect(svgSizeFromText(svg('viewBox="0 0 0 0"'))).toBeNull()
    expect(svgSizeFromText('not xml at all <')).toBeNull()
    expect(svgSizeFromText('<html xmlns="http://www.w3.org/1999/xhtml"/>')).toBeNull()
    expect(svgSizeFromText('')).toBeNull()
  })
})
