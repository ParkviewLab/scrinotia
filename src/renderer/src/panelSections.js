// SPDX-FileCopyrightText: 2026 Gary Frattarola <garyf@parkviewlab.ai>
// SPDX-License-Identifier: AGPL-3.0-or-later
//
// The sections of the right panel roll up and down (R6.7): a click on a
// section's heading, or Enter or Space on it, hides or shows the section's
// list. A section is an element with data-section="<id>" holding a button
// of class "section-head" and the list; rolled up, it has the class
// "rolled" and its button says aria-expanded="false".

export const SECTION_IDS = ['outline', 'backlinks', 'unlinked', 'outgoing']

// The saved list of rolled-up sections, cleaned: known ids only, each once,
// in the panel's order. Anything that is not a list gives none.
export function cleanRolled(saved) {
  return Array.isArray(saved) ? SECTION_IDS.filter((id) => saved.includes(id)) : []
}

// Wire the headings of the sections under root. onChange(ids) is called with
// the rolled-up sections after each click. Returns { set(ids), rolled() }:
// set applies a saved state without calling onChange.
export function panelSections(root, onChange) {
  const sections = new Map()
  for (const el of root.querySelectorAll('[data-section]')) {
    const head = el.querySelector('.section-head')
    if (!SECTION_IDS.includes(el.dataset.section) || !head) continue
    sections.set(el.dataset.section, { el, head })
    head.addEventListener('click', () => {
      roll(el.dataset.section, !el.classList.contains('rolled'))
      onChange?.(rolled())
    })
  }

  function roll(id, up) {
    const section = sections.get(id)
    if (!section) return
    section.el.classList.toggle('rolled', up)
    section.head.setAttribute('aria-expanded', String(!up))
  }

  function rolled() {
    return SECTION_IDS.filter((id) => sections.get(id)?.el.classList.contains('rolled'))
  }

  function set(ids) {
    const up = cleanRolled(ids)
    for (const id of sections.keys()) roll(id, up.includes(id))
  }

  return { set, rolled }
}
