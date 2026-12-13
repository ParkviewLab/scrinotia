// SPDX-FileCopyrightText: 2026 Gary Frattarola <garyf@parkviewlab.ai>
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { needsHeadlessRestart, headlessArgs } from '../src/main/headless.js'

const exe = '/opt/Scrinotia/scrinotia'
describe('needsHeadlessRestart (R6.11)', () => {
  it('restarts a command-line run on Linux', () => {
    expect(needsHeadlessRestart('linux', [exe, '--agent-setup'])).toBe(true)
    expect(needsHeadlessRestart('linux', [exe, '--status'])).toBe(true)
  })
  it('does not restart the restarted run, or one given a platform', () => {
    expect(needsHeadlessRestart('linux', [exe, '--agent-setup', '--ozone-platform=headless'])).toBe(false)
    expect(needsHeadlessRestart('linux', [exe, '--ozone-platform', 'x11', '--status'])).toBe(false)
  })
  it('is not put off by --ozone-platform-hint', () => {
    expect(needsHeadlessRestart('linux', [exe, '--ozone-platform-hint=auto', '--agent-setup'])).toBe(true)
  })
  it('leaves macOS, Windows and an ordinary launch alone', () => {
    expect(needsHeadlessRestart('darwin', [exe, '--agent-setup'])).toBe(false)
    expect(needsHeadlessRestart('win32', [exe, '--agent-setup'])).toBe(false)
    expect(needsHeadlessRestart('linux', [exe, '--open', 'note.md'])).toBe(false)
  })
})

describe('headlessArgs', () => {
  it('puts the switch first, ahead of any bare --', () => {
    expect(headlessArgs([exe, '--agent-setup', '--', 'x'])).toEqual(['--ozone-platform=headless', '--agent-setup', '--', 'x'])
  })
  it('keeps the app path of a run from source', () => {
    expect(headlessArgs(['/path/electron', '.', '--status'])).toEqual(['--ozone-platform=headless', '.', '--status'])
  })
})
