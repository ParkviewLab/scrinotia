# Scrinotia

<img src="build/icon.png" alt="The Scrinotia icon" width="128" align="right">

A local-first, utilitarian Markdown notes client for macOS, Ubuntu and Windows. It opens a vault (a folder of Markdown notes, such as an existing Obsidian vault) without altering it, and offers a rendered preview, a split source editor, wikilinks with backlinks, search, and table views of `.base` files.

Documentation: https://parkviewlab.github.io/scrinotia/

## The name

Scrinotia joins two Latin words: *scrinium*, the case in which Romans kept scrolls and documents (the root of English "shrine"), and *notitia*, knowledge and also a record of it. The repeated syllable of *scri-no-ti-tia* is dropped, as Latin itself does in *nutrix* from *nutri-trix*, giving "the scroll-case of knowledge": a vault that holds writing worth keeping.

It is pronounced skri-NO-tee-a (/skrɪˈnoʊ.ti.ə/), with a hard *t* as in classical Latin, not "sha". [`brand/scrinotia-icon-kit/NAME.md`](brand/scrinotia-icon-kit/NAME.md) gives the full account; the project was first called granite-vaulting.

## Status

Version 0.36.0 (versions before 0.7.0 were released as granite-vaulting). The requirements are in [`docs/requirements.md`](docs/requirements.md); what this version covers of them:

- **Vaults:** open a folder, recent vaults, several vaults at once with one window each, those open at quit reopened at the next start; the file tree follows each folder's described order (the list in its `00 - <folder>` note; Alphabetical is a setting), lists unlisted files before subfolders, draws lines connecting each item to its folder, and hides dot-folders such as `.obsidian/`, which are never read or written.
- **Workspaces:** with a setting turned on (off by default), a folder of repositories in the worktree layout, such as a whole GitHub organisation's clones, opens read-only, showing each repository's worktrees by name and only their notes and `docs/`.
- **Notes:** three modes, cycled with Cmd/Ctrl+E, each filling the width of the pane: a read-only rendered preview; a split view, the Markdown source on the left and the preview on the right, with a divider that can be dragged and the two panes scrolled together by source line; and the source alone. Saving is automatic after an edit, keeps the note's line endings, and never happens merely because a note was opened. In the preview, task boxes can be ticked, and fenced code is coloured by its language. Print (File, Print…, or Cmd/Ctrl+P) prints the open note as rendered, under its name and in the light theme's colours, without the Properties block.
- **Source editor:** frontmatter shown as YAML; wikilinks, highlights and comments coloured, Markdown's marks dimmed and headings sized by level; completion of notes, headings and block ids after `[[`, and of tags after `#`; Tab and Shift+Tab (or Cmd/Ctrl+] and [) nest and un-nest list items and renumber ordered lists; Cmd/Ctrl+B, I, K, Shift+C and Shift+H for bold, italic, a link, code and a highlight, and Cmd/Ctrl+Enter for a task box; folding of sections, lists and the frontmatter (Cmd/Ctrl+Alt+[ and ], or the marker on the cursor's line); a right-click menu with Cut, Copy, Paste, Follow link and spelling suggestions; Cmd/Ctrl+click follows a link; and an image pasted from the clipboard is saved to `attachments/` and embedded. Spelling is checked in notes (a setting), with the system's dictionaries on macOS and Windows and an English dictionary bundled for Ubuntu, so nothing is downloaded.
- **Links:** wikilinks (`[[note]]`, `[[note#heading|alias]]`, `![[image.png]]`) and local Markdown links are followed on click, landing on the heading or block they name; a search-link (`[[note#heading:~:text=the words]]`) opens the note at those words and marks them, and Copy Link to Selection (right-click, or Edit) writes one for selected words; backlinks, unlinked mentions and outgoing links are listed beside the note; renaming or moving a note updates the links that point to it, and nothing else in those notes.
- **Dropping files:** drag files onto a note to copy them into `attachments/` and link them; drag a file from the tree or search results to link it; a folder is refused, since a note links to files only. Drag files of any type from the file manager onto a folder in the file tree to copy them into that folder (a dropped folder is refused).
- **Attachments:** images, PDFs, audio, video, text, HTML (scripts sandboxed) and STL models (a 3D viewer with orbit, zoom and pan, lit from above and to the right of the view with cast shadows, so that relief shows) are shown in the pane and embedded in notes; an SVG opened in the pane pans by dragging and zooms smoothly by scrolling, pinching or double-clicking, as diagrams do; JSON, JSONC and JSON5 files are shown read-only, coloured, with every object and array foldable and searchable with Find; other files show their details and open in the system's application.
- **Math and diagrams:** `$…$` and `$$…$$` math (KaTeX) and `mermaid` code blocks (Mermaid, without its ELK layout) are rendered in the preview; a diagram pans by dragging and zooms by scrolling, pinching or double-clicking, and its right-click menu offers Zoom to fit and Full screen, as do STL models (Full screen also for HTML files).
- **Embedded notes:** `![[Note]]`, `![[Note#Heading]]` and `![[Note#^id]]` show the note, section or block in a box, one level deep, with Show all for long notes.
- **Search:** results shown as a tree of the folders that hold them, in the file tree's order, each note with its matching lines beneath it; a click opens the note at the line and marks the matched text in yellow, fading after about two seconds; ranked best match first (BM25+); words (prefixes, and typos in longer words, still match), `"phrases"`, `/regular expressions/`, `-exclusions`, `tag:`, `file:`, `path:` and `field:value` for any list in a note's frontmatter (`keywords:flint`); the displayed text of HTML attachments is searched too.
- **Agents:** Help, Agent Set-up… installs or updates Scrinotia's Claude Code plugin (R6.10), whose skill `scrinotia-search-report` writes a search report of search-links.
- **Bookmarks:** select text in a note and choose Bookmark selection (right-click, or Edit, Bookmark Selection); Bookmarks in the left panel's pull-down lists them newest first, draggable, each with an optional nickname, and a click opens the note at the passage and marks it. Where it is safe a bookmark writes a hidden comment pair around the words and a block id (`^name`) other notes can link to; it also remembers the words and heading, so it finds its place after edits.
- **`.base` files:** table, cards and list views with filters, formulas (the full function library of the references, including dates and durations), note, file and formula properties, sorts, limits, grouping, summaries and display names; a value that cannot be computed is marked in its cell; a base can be edited in the split mode beside its views, and embedded in a note with `![[Name.base]]` or `![[Name.base#View]]`. Requirement R3.6 gives the scope and R3.6.1 the choices made where the references are silent.
- **Settings:** a dark and a light theme, dark by default; and, in the Settings dialog (Cmd/Ctrl+,), the colour of STL models (hue, saturation and lightness) and the fonts of the interface, the preview's body text and headings, and monospaced text, chosen from those installed. All are kept per vault in `.scrinotia/` so that a synchronisation tool such as Syncthing carries them with the vault. A vault's `.granite-vaulting/` folder, from before the rename, is read until the first change of a setting moves it to `.scrinotia/`; recent vaults, tabs and panel widths carry over too.


## Install

Download the installer for your system from the [download page](https://parkviewlab.github.io/scrinotia/downloads/), or from the repository's [Releases page](https://github.com/ParkviewLab/scrinotia/releases).

- **macOS (Apple silicon):** open the `.dmg` and drag Scrinotia to Applications. The build is signed and notarised.
- **Ubuntu:** install the `.deb` with `sudo apt install ./scrinotia-<version>-amd64.deb`, or make the `.AppImage` executable (`chmod +x`) and run it.
- **Windows:** run `scrinotia-<version>-setup.exe`. The installer is not signed, so SmartScreen warns on first launch; choose More info, then Run anyway.

## Use

The side panels are drawers: open and close them with the buttons at either end of the note's header or Cmd/Ctrl+\ and Cmd/Ctrl+Shift+\, and drag the bar beside a panel to resize it. About Scrinotia and the open-source licences are in the Help menu (and, on macOS, the application menu), and Agent Set-up is in the Help menu; Escape closes any of these windows. Opening About is the only time the app checks GitHub for a newer version, and it says whether one is available, with a link to the download page when there is.

Open a vault from the start screen, or a second vault in a new window (File, New Window, or Cmd/Ctrl+Shift+N). At start Scrinotia reopens the vaults that were open when it last quit, each in its own window with its tabs; a window closed whilst others stay open forgets its vault, and Switch vault returns to the start screen. Cmd/Ctrl+O opens the quick switcher: type part of a name and press Enter. Select a note to see its preview. Each tab has Back and Forward, like a browser tab: the arrows in the note's header (hold one for the list), Cmd+[ and Cmd+] (Alt+Left and Alt+Right on Ubuntu and Windows), the mouse's side buttons, or a trackpad swipe. To open a note or link in a new tab, right-click it and choose Open in new tab (or Cmd/Ctrl+click it); right-clicking a folder in the tree offers New Note and New Sub Folder, and right-clicking a file in the tree or an open tab also offers Reveal in Finder (Show in File Explorer on Windows, Open containing folder on Linux); a file or folder in the tree or an open tab also offers Copy Pathname, which puts its full path in the clipboard; and an open tab offers Reveal in file tree; Cmd/Ctrl+W closes a tab, and each vault's tabs are restored the next time it opens; choose Edit (split) or Source to change it, or press Cmd/Ctrl+E. The panel on the right shows the note's outline (click a heading to go to it) and lists its backlinks, unlinked mentions and outgoing links. Click the heading of any of these four sections to roll it up or down; the choice is remembered. Cmd/Ctrl+F finds in the open note, in the editor or the preview, and Cmd/Ctrl+G and Shift+Cmd/Ctrl+G step through the matches. Type in the search box above the file tree (Cmd/Ctrl+Shift+F) to search the vault; Escape clears it. The results appear as a tree of only the folders that hold a match; click a folder to fold it, a note to open it, or one of its matching lines to open the note at that line. The pull-down above it chooses what the panel lists: Files, the vault's tags, or any other frontmatter property that holds a list (`keywords`, `aliases` and so on), each with its values and the number of notes that have them; clicking a value searches for it. A `#` followed by exactly six or eight hexadecimal digits is a colour, not a tag.

## Opening a note or a vault from another program

Another program can ask Scrinotia to open a file, at a heading or a line and with a text found in it, or a vault by its folder, whether Scrinotia is running or not (R2.11). The link is the form for programs:

```text
scrinotia://open?path=<absolute path>&heading=<heading text>
scrinotia://open?path=<absolute path>&line=<line number>
scrinotia://open?path=<absolute path>&line=<line number>&find=<text>
scrinotia://open?path=<absolute path>&reveal=1
scrinotia://open?path=<absolute path of a vault folder>
```

Each value is percent-encoded, and `heading`, `line`, `find` and `reveal` are optional. `reveal=1` also shows the file in the file tree, as an open tab's Reveal in file tree does: the left panel and its Files list opened if need be, the file's folders expanded and the file selected. `find` opens the note's find (Cmd/Ctrl+F) with that text, every match marked, the current one the first below the heading or the nearest to the line; send the text as it reads on the page, without Markdown syntax. A path that names a folder opens that folder as a vault, with its tabs as they were left; the vault is then among those reopened at every start (R2.12) until its window is closed whilst another stays open. Hand the link to the system's opener: `open '<link>'` on macOS, `xdg-open '<link>'` on Ubuntu. The same request as a command line:

```text
scrinotia --open <absolute path> [--heading <text>] [--line <n>] [--find <text>] [--reveal]
```

On Ubuntu `scrinotia` is on the path; on macOS the program is `/Applications/Scrinotia.app/Contents/MacOS/Scrinotia` (`open -a Scrinotia --args …` does not reach a copy that is already running). The file opens in the vault that holds it: an open or recent vault or workspace first, then the nearest folder above the file that is a vault or a folder of repositories, then the file's own folder.

To ask which vaults are open, without opening a window or changing anything (R2.13):

```text
scrinotia --status
```

It prints one line of JSON and exits with status 0, for example:

```json
{"version":"x.y.z","running":true,"openVaults":["/Users/me/LibraryVault"],"recentVaults":["/Users/me/LibraryVault"]}
```

`openVaults` lists the vaults open in Scrinotia's windows, or, when `running` is false, those it will reopen at its next start; `recentVaults` lists the recent vaults, newest first. Paths are absolute, without a trailing separator. On macOS run the program inside the bundle, as for `--open`; `open -a` does not return its output.

To install or update Scrinotia's Claude Code plugin without opening a window, as Help, Agent Set-up… does (R6.11), for example from a machine's set-up:

```text
scrinotia --agent-setup
```

It works whether or not Scrinotia is running, prints one line of JSON and exits with status 0 when every step succeeded and the plugin is now current, 1 otherwise, for example:

```json
{"app":"scrinotia","appVersion":"x.y.z","pluginBefore":"x.y.w","pluginAfter":"x.y.z","state":"version","disabled":false,"marketplace":"same","action":"update","commands":[{"args":"plugin marketplace update scrinotia","ok":true},{"args":"plugin update scrinotia@scrinotia","ok":true}],"ok":true}
```

`state` is the plugin's state before (`missing`, `version`, `ok` or `newer`), `action` what was run for it (`install`, `update` or `null`), and `commands` each Claude Code command run, with an `error` where one failed; when `ok` is false an `error` names the step that failed. A plugin newer than the app, or already current, is left as it is, and one turned off stays off. On macOS run the program inside the bundle, as for `--open`.

## Develop

```bash
npm ci
node node_modules/electron/install.js
npm run dev
```

`npm run lint`, `npm test` and `npm run build` are the checks CI runs; `npm run build:dist` packages installers locally.

## Releasing

Releases are cut from the CLI and published by the tag-driven workflow, as the ParkviewLab handbook's `releases.md` describes.

## Relation to Obsidian

Scrinotia reads vaults and `.base` files in the formats used by Obsidian, a product of Dynalist Inc. Scrinotia is an independent project, not affiliated with or endorsed by Dynalist Inc. The `.base` file format is implemented from two MIT-licensed references, the Obsidian API type definitions (Dynalist Inc.) and the obsidian-bases skill (Steph Ango), kept in [`docs/references/`](docs/references/README.md).

## Contributing

See [`docs/CONTRIBUTING.md`](docs/CONTRIBUTING.md). The client is licensed under AGPL-3.0-or-later, and a commercial licence is available; see [`LICENSING.md`](LICENSING.md). The name Scrinotia and its icon identify this project and are not covered by that licence: a modified version must use another name and icon.

---
<sub>© 2026 Gary Frattarola · Licensed under [CC-BY-4.0](LICENSES/CC-BY-4.0.txt)</sub>
