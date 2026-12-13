// SPDX-FileCopyrightText: 2026 Gary Frattarola <garyf@parkviewlab.ai>
// SPDX-License-Identifier: AGPL-3.0-or-later

// Whether a command-line run (--status, --agent-setup) must start itself again
// with Chromium's headless platform. On Linux it always does: it opens no
// window, and without a display, as over SSH, Chromium would stop before ready;
// which platform Electron picks depends on DISPLAY, WAYLAND_DISPLAY and
// XDG_SESSION_TYPE together, so they are not read (R6.11). A switch appended
// from inside the app comes too late, and Electron sets ozone-platform itself,
// so the original arguments are what is read.
export function needsHeadlessRestart(platform, argv) {
  return platform === 'linux' &&
    (argv.includes('--status') || argv.includes('--agent-setup')) &&
    !argv.some((a) => a === '--ozone-platform' || a.startsWith('--ozone-platform='))
}

// The arguments of the restarted run: the switch goes first, since Chromium
// reads no switch after a bare `--`.
export function headlessArgs(argv) {
  return ['--ozone-platform=headless', ...argv.slice(1)]
}
