---
name: scrinotia-search-report
description: Search a Markdown vault for a subject and write the findings as a search report, an ordinary note whose search-links open each finding at its exact words in Scrinotia. Use when asked to "search the vault for X", "find everything in the Library about X", or to write a search report.
---

# Search report

A search report is an ordinary Markdown note in the vault. Each finding carries a search-link, which Scrinotia follows to the note, scrolls to the exact words and marks them briefly (Scrinotia R4.1). Nothing is stored outside the report, and no other note is changed.

## Where

- **Vault:** the folder the user names. If none is named and the session's working folder is not a vault (a folder holding `.obsidian/` or `.scrinotia/`), ask which vault to search.
- **Folder:** `Search Reports/` at the top of the vault. Create it if it is missing.
- **Name:** `<Subject> (<YYYY-MM-DD>).md`, for example `Search Reports/Backups (2026-12-12).md`. If that name is taken, add ` 2`, ` 3`.

## Searching

Search only Markdown notes (`*.md`). Leave out `.obsidian/`, `.scrinotia/`, `.git/`, `.trash/` and `Search Reports/` itself. Use `grep -rni` (or ripgrep) for the subject, its synonyms and its spellings. Read each candidate in its context before listing it: a finding must actually be about the subject, not merely mention the word. If a search would return more than about 40 findings, ask the user to narrow it before writing.

## Layout

```markdown
# Search: <subject>

Searched for <subject> on <YYYY-MM-DD>, in <vault name>: <the terms and patterns used>. <N> findings in <M> notes.

## <Note name or group>

- [[Note#Heading:~:text=the exact words]]: why this place matters, in one sentence.
- …

## What the findings suggest

- **Conclusion: <one line>.** <What the notes together establish, in a sentence or two.>
- **Inference: <one line>.** <A step beyond what they say, with its basis.>
- **Idea: <one line>.** <A possibility the findings open, untested.>

## Not found or left out

<What was searched for and not found, and anything deliberately left out, with the reason.>
```

Group the findings by note, or by theme where that reads better; order the groups by importance, not alphabetically. Each finding is one list item: the search-link, then a colon and its reason in one sentence. Write the reason from what the note says; do not speculate. The report has no frontmatter.

"What the findings suggest" is where the agent thinks across everything it found: what the notes establish together, where they agree or differ, what is missing or untried, what is waiting on a decision, and what could be done next. Mark each point as a conclusion (follows from the notes), an inference (goes beyond them, with its basis stated) or an idea (a possibility). Before writing an inference about a gap, search the notes for the gap: a proposal may already answer it. Point to the evidence with a search-link where a point rests on one place. Keep it to about four to eight points.

## Writing a search-link

The form is the web's text fragment inside a wikilink:

- With a heading: `[[Note#Heading:~:text=the words]]`
- Without one: `[[Note#:~:text=the words]]`

Scrinotia shows such a link as `Note › Heading`, so it needs no shown text; add `|shown text` only where the plain label would mislead.

1. **Note:** the note's file name without `.md`. Where another file in the vault has the same name, use the shortest end of its path that no other file shares (`Projects/Plan`).
2. **Heading:** the nearest heading above the words, its text exactly as written after the `#`s, last level only (not a path). Leave it out where there is no heading above the words, or where the heading contains `#`, `|`, `[[` or `]]`.
3. **Words:** quote them exactly as they read, case included, with the Markdown formatting left out: for `the **far** block` write `the far block`. Do not percent-encode them. Take four to ten consecutive words from one paragraph or list item, never across a line that holds only other syntax (a heading, a table rule, a code fence).
4. **Unique:** the words must occur once in the section under the heading, and best once in the note. Check by searching the note for them, case ignored; if they occur twice, take more words.
5. **Quoted or forbidden:** words that contain `]`, or begin or end with `"`, go in double quotes, with any `"` inside written `\"`: `[[Note#Heading:~:text="see [x]"]]`. Words containing `|`, `[[` or `]]` cannot be carried; choose other words.

Scrinotia lands in this order: the words under the heading, the words anywhere in the note, the heading alone, the top of the note. A link that misses still opens the right note, but it should not miss.

## Before finishing

Re-read the report. For every search-link, confirm that the note resolves, that the heading exists in it, and that the words occur under that heading. Then tell the user the report's path and the number of findings. Opening it in Scrinotia, where each link lands on its words, is the user's step.
