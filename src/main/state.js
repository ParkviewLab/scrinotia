// SPDX-FileCopyrightText: 2026 Gary Frattarola <garyf@parkviewlab.ai>
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// Machine-specific application state, kept outside every vault (R6.5).
// legacyDir is the folder the app used before its rename; its state.json is
// read until this one is first written, so recent vaults, tabs and layout
// carry over.

import { readFile, writeFile, rename, mkdir } from 'node:fs/promises'
import { join } from 'node:path'

const MAX_RECENT = 10

// Whether a window's vault stays on the list of open vaults when the window
// closes (R2.12): yes whilst the app quits, and for the last window, whose
// closing ends the app on Ubuntu and Windows and leaves it windowless on
// macOS; no when other windows stay open.
export function keepsVaultOnClose({ quitting, otherWindows }) {
  return quitting || otherWindows === 0
}

// The report of `scrinotia --status` (R2.13), one line of JSON.
export function statusReport({ version, running, openVaults, recentVaults }) {
  return JSON.stringify({ version, running: running === true, openVaults: [...openVaults], recentVaults: [...recentVaults] })
}

export function createState(dir, legacyDir) {
  const file = join(dir, 'state.json')

  async function readState() {
    try {
      return await readFile(file, 'utf8')
    } catch (err) {
      if (err.code !== 'ENOENT' || !legacyDir) throw err
      return readFile(join(legacyDir, 'state.json'), 'utf8')
    }
  }

  async function load() {
    try {
      const data = JSON.parse(await readState())
      return {
        recentVaults: Array.isArray(data.recentVaults) ? data.recentVaults : [],
        tabs: data.tabs && typeof data.tabs === 'object' && !Array.isArray(data.tabs) ? data.tabs : {},
        layout: data.layout && typeof data.layout === 'object' && !Array.isArray(data.layout) ? data.layout : {},
        prefs: data.prefs && typeof data.prefs === 'object' && !Array.isArray(data.prefs) ? data.prefs : {},
        openVaults: Array.isArray(data.openVaults) ? data.openVaults.filter((r) => typeof r === 'string') : [],
      }
    } catch {
      return { recentVaults: [], tabs: {}, layout: {}, prefs: {}, openVaults: [] }
    }
  }

  async function save(state) {
    await mkdir(dir, { recursive: true })
    const tmp = `${file}.tmp`
    await writeFile(tmp, JSON.stringify(state, null, 2) + '\n', 'utf8')
    await rename(tmp, file)
  }

  // Every change reads, alters and saves the whole file, so changes are made
  // one after another: windows that open their vaults together (R2.12) would
  // otherwise lose each other's changes, or share the temporary file.
  let queue = Promise.resolve()
  function change(fn) {
    const run = queue.then(async () => {
      const state = await load()
      const result = await fn(state)
      await save(state)
      return result
    })
    queue = run.catch(() => {})
    return run
  }

  return {
    async recentVaults() {
      return (await load()).recentVaults
    },
    addRecentVault(root) {
      return change((state) => (state.recentVaults = [root, ...state.recentVaults.filter((r) => r !== root)].slice(0, MAX_RECENT)))
    },
    // The vaults open in the windows (R2.12), in the order they were opened;
    // the list a start reopens. A window closed whilst others stay open
    // takes its vault off; quitting, or closing the last window, does not.
    async openVaults() {
      return (await load()).openVaults
    },
    addOpenVault(root) {
      return change((state) => (state.openVaults = [...state.openVaults.filter((r) => r !== root), root]))
    },
    removeOpenVault(root) {
      return change((state) => (state.openVaults = state.openVaults.filter((r) => r !== root)))
    },
    // Open tabs per vault (R2.5): { list: [vault paths], active: index }.
    // The side drawers (R6.7): { leftOpen, rightOpen, leftWidth, rightWidth }.
    async layout() {
      return (await load()).layout
    },
    setLayout(layout) {
      return change((state) => {
        state.layout = layout
      })
    },
    // Each tab's history (R2.5.1) is kept alongside it: { back, fwd }, lists
    // of { path, scroll }.
    async tabsFor(root) {
      const t = (await load()).tabs[root]
      if (!t || !Array.isArray(t.list)) return { list: [], active: -1, hist: [] }
      const steps = (a) => (Array.isArray(a) ? a.filter((st) => st && typeof st.path === 'string').map((st) => ({ path: st.path, scroll: Number.isFinite(st.scroll) ? st.scroll : 0 })) : [])
      const pairs = t.list.map((p, i) => [p, t.hist?.[i]]).filter(([p]) => typeof p === 'string')
      return {
        list: pairs.map(([p]) => p),
        active: Number.isInteger(t.active) ? t.active : 0,
        hist: pairs.map(([, h]) => ({ back: steps(h?.back), fwd: steps(h?.fwd) })),
      }
    },
    setTabsFor(root, tabs) {
      return change((state) => {
        state.tabs[root] = { list: tabs.list, active: tabs.active, ...(Array.isArray(tabs.hist) ? { hist: tabs.hist } : {}) }
      })
    },
    // Preferences of this computer rather than of a vault (R6.5): whether a
    // folder of repositories opens as a workspace (R2.8), off by default.
    async prefs() {
      const p = (await load()).prefs
      return { workspaces: p.workspaces === true }
    },
    async setPrefs(changes) {
      await change((state) => {
        state.prefs = { ...state.prefs, ...changes }
      })
      return this.prefs()
    },
    removeRecentVault(root) {
      return change((state) => (state.recentVaults = state.recentVaults.filter((r) => r !== root)))
    },
  }
}
