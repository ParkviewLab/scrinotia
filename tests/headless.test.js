// SPDX-FileCopyrightText: 2026 Gary Frattarola <garyf@parkviewlab.ai>
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect } from 'vitest'
import { needsHeadlessRestart } from '../src/main/headless.js'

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
  it('leaves macOS, Windows and an ordinary launch alone', () => {
    expect(needsHeadlessRestart('darwin', [exe, '--agent-setup'])).toBe(false)
    expect(needsHeadlessRestart('win32', [exe, '--agent-setup'])).toBe(false)
    expect(needsHeadlessRestart('linux', [exe, '--open', 'note.md'])).toBe(false)
  })
})
