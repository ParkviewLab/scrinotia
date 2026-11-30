// SPDX-FileCopyrightText: 2026 Gary Frattarola <garyf@parkviewlab.ai>
// SPDX-License-Identifier: AGPL-3.0-or-later
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, rm, mkdir, writeFile, readFile, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createState, keepsVaultOnClose, statusReport } from '../src/main/state.js'

let base, dir, legacy
beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), 'scrinotia-state-'))
  dir = join(base, 'Scrinotia')
  legacy = join(base, 'granite-vaulting')
})
afterEach(async () => {
  await rm(base, { recursive: true, force: true })
})

describe('machine state', () => {
  it('keeps workspace recognition off until it is turned on (R2.8)', async () => {
    const state = createState(dir, legacy)
    expect(await state.prefs()).toEqual({ workspaces: false })
    await state.setPrefs({ workspaces: true })
    expect(await createState(dir, legacy).prefs()).toEqual({ workspaces: true })
    expect(await state.recentVaults()).toEqual([])
  })
  it('keeps each tab\'s history with the tabs (R2.5.1)', async () => {
    const state = createState(dir, legacy)
    const hist = [{ back: [{ path: 'a.md', scroll: 120 }], fwd: [{ path: 'c.md', scroll: 0 }] }, { back: [], fwd: [] }]
    await state.setTabsFor('/v', { list: ['b.md', 'd.md'], active: 0, hist })
    expect(await state.tabsFor('/v')).toEqual({ list: ['b.md', 'd.md'], active: 0, hist })
  })
  it('reads tabs saved before histories as having none', async () => {
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, 'state.json'), JSON.stringify({ tabs: { '/v': { list: ['a.md', 'b.md'], active: 1 } } }))
    expect(await createState(dir).tabsFor('/v')).toEqual({ list: ['a.md', 'b.md'], active: 1, hist: [{ back: [], fwd: [] }, { back: [], fwd: [] }] })
  })
  it('starts empty when neither folder has state', async () => {
    const state = createState(dir, legacy)
    expect(await state.recentVaults()).toEqual([])
    expect(await state.tabsFor('/v')).toEqual({ list: [], active: -1, hist: [] })
  })
  it('reads the state left by the app before its rename', async () => {
    await mkdir(legacy)
    await writeFile(join(legacy, 'state.json'), JSON.stringify({ recentVaults: ['/v'], tabs: { '/v': { list: ['a.md'], active: 0 } }, layout: { leftOpen: false } }))
    const state = createState(dir, legacy)
    expect(await state.recentVaults()).toEqual(['/v'])
    expect(await state.tabsFor('/v')).toEqual({ list: ['a.md'], active: 0, hist: [{ back: [], fwd: [] }] })
    expect(await state.layout()).toEqual({ leftOpen: false })
  })
  it('writes to the new folder and reads it from then on, leaving the old one alone', async () => {
    await mkdir(legacy)
    await writeFile(join(legacy, 'state.json'), JSON.stringify({ recentVaults: ['/v'] }))
    const state = createState(dir, legacy)
    await state.addRecentVault('/w')
    expect(JSON.parse(await readFile(join(dir, 'state.json'), 'utf8')).recentVaults).toEqual(['/w', '/v'])
    await state.removeRecentVault('/v')
    expect(await state.recentVaults()).toEqual(['/w'])
    expect(await readdir(legacy)).toEqual(['state.json'])
  })
  it('keeps the open vaults through unrelated changes (R2.12)', async () => {
    const state = createState(dir, legacy)
    expect(await state.openVaults()).toEqual([])
    await state.addOpenVault('/a')
    await state.addOpenVault('/b')
    await state.addOpenVault('/a')
    await state.addRecentVault('/a')
    await state.setTabsFor('/a', { list: ['x.md'], active: 0 })
    await state.setLayout({ leftOpen: true })
    await state.setPrefs({ workspaces: true })
    expect(await createState(dir, legacy).openVaults()).toEqual(['/b', '/a'])
    await state.removeOpenVault('/b')
    expect(await state.openVaults()).toEqual(['/a'])
  })
  it('makes simultaneous changes one after another, losing none', async () => {
    const state = createState(dir, legacy)
    const roots = ['/a', '/b', '/c', '/d', '/e', '/f']
    await Promise.all(roots.flatMap((r) => [state.addOpenVault(r), state.addRecentVault(r), state.setTabsFor(r, { list: [], active: -1 })]))
    expect([...(await state.openVaults())].sort()).toEqual(roots)
    expect([...(await state.recentVaults())].sort()).toEqual(roots)
    expect((await readdir(dir)).sort()).toEqual(['state.json'])
  })
  it('ignores an open-vaults entry that is not a list of paths', async () => {
    await mkdir(dir, { recursive: true })
    await writeFile(join(dir, 'state.json'), JSON.stringify({ openVaults: ['/a', 3, null] }))
    expect(await createState(dir).openVaults()).toEqual(['/a'])
    await writeFile(join(dir, 'state.json'), JSON.stringify({ openVaults: '/a' }))
    expect(await createState(dir).openVaults()).toEqual([])
  })
})

describe('keepsVaultOnClose (R2.12)', () => {
  it('keeps the vault of the last window and of every window whilst quitting', () => {
    expect(keepsVaultOnClose({ quitting: false, otherWindows: 0 })).toBe(true)
    expect(keepsVaultOnClose({ quitting: true, otherWindows: 2 })).toBe(true)
  })
  it('forgets the vault of a window closed whilst others stay open', () => {
    expect(keepsVaultOnClose({ quitting: false, otherWindows: 1 })).toBe(false)
  })
})

describe('statusReport (R2.13)', () => {
  it('is one line of JSON with the four keys', () => {
    const line = statusReport({ version: '1.2.3', running: true, openVaults: ['/v'], recentVaults: ['/v', '/w'] })
    expect(line).not.toContain('\n')
    expect(JSON.parse(line)).toEqual({ version: '1.2.3', running: true, openVaults: ['/v'], recentVaults: ['/v', '/w'] })
  })
  it('reports empty lists when nothing is open or recent', () => {
    expect(JSON.parse(statusReport({ version: '1.2.3', running: false, openVaults: [], recentVaults: [] }))).toEqual({ version: '1.2.3', running: false, openVaults: [], recentVaults: [] })
  })
})
