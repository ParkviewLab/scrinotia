# Changelog

All notable changes to this project are recorded here.

## [Unreleased]

## [v0.36.1] - 2026-12-30

### Highlights

This release fixes the note pane so that it is cleared whenever no file is to be shown. Switching to a vault with no remembered tabs no longer leaves the previous vault's note on display, and closing the last tab of an attachment such as an image, PDF or JSON file now empties the pane instead of leaving the attachment visible without a tab.

### Bug fixes

- The pane is emptied when no file is to be shown (#192)

### Docs

- README version line for v0.36.1 (#193)

## [v0.36.0] - 2026-12-22

### Highlights

JSON, JSONC and JSON5 files now open read-only with syntax colouring that matches fenced code, plus a fold gutter for every object and array that spans lines, both in the pane and when embedded in a note; previously `.json` and `.jsonc` showed as plain text and `.json5` was not shown at all. A single JavaScript-based grammar covers all three, so comments, unquoted keys, single quotes, hex numbers and trailing commas are read correctly, and a file with invalid syntax is still displayed. The find bar searches these files directly, marking every match and unfolding a fold to reach the current one; the existing 2 MB limit for text files still applies.

### Features

- JSON, JSONC and JSON5 files shown coloured and foldable (R2.6) (#189)

### Docs

- R2.6, JSON, JSONC and JSON5 previews (#188)
- README version line for v0.36.0 (#190)

## [v0.35.0] - 2026-12-20

### Highlights

Opening a file via URL or the command line can now also reveal it in the file tree: add `reveal=1` to a `scrinotia://open` request, or pass `--reveal`, and the left panel and Files list are opened if needed, the file's folders expanded, and the file selected and scrolled into view. The behaviour is opt-in, so requests without it — including the links in search reports — leave the tree untouched, and it is ignored for folders.

### Features

- Reveal=1 and --reveal show the requested file in the file tree (#186)

## [v0.34.1] - 2026-12-16

### Highlights

Renaming a note or folder to change only the capitalisation of its name now works on case-insensitive filesystems such as those on macOS, where it was previously refused with an "already exists" error. Renames onto a genuinely different existing entry are still refused as before. The only other change is a README version line update.

### Bug fixes

- A rename that changes only the capitals of a name (#183)

### Docs

- README version line for v0.34.1 (#184)

## [v0.34.0] - 2026-12-13

### Highlights

The right panel's four sections — Outline, Backlinks, Unlinked mentions and Outgoing links — now roll up and down with a click on the heading or Enter or Space, with a marker matching the one folders have in the file tree; a rolled-up section shows just its heading and count, and which sections are rolled up is saved with the rest of the layout, per vault, on the machine. A tab's right-click menu also gains Copy Pathname, below the system's reveal item, matching the file tree's menu. The README's version line has been brought up to date.

### Features

- Sections of the right panel roll up; Copy Pathname on a tab's menu (#180)

### Docs

- README version line for v0.34.0 (#181)

## [v0.33.1] - 2026-12-13

### Highlights

On Linux, `--agent-setup` and `--status` now work on machines with no display, such as over SSH, where they previously failed with "Missing X server or $DISPLAY" and exited without printing their JSON output. Command-line runs on Linux relaunch themselves in headless mode and pass through the result and exit code, regardless of the `DISPLAY`, `WAYLAND_DISPLAY` and `XDG_SESSION_TYPE` settings. macOS and Windows behaviour is unchanged.

### Bug fixes

- --agent-setup and --status need no display on Linux (R6.11) (#178)

## [v0.33.0] - 2026-12-13

### Highlights

This release adds a `--scrinotia --agent-setup` command — more precisely, `scrinotia --agent-setup` — which performs the same install or update of the Claude Code plugin as the Install or Update button in Help, Agent Set-up…, but without opening a window: it prints a single line of JSON describing what it did and exits 0 when the plugin is current afterwards and 1 when it is not, and it leaves any running copy of the app alone. A plugin that was disabled now stays disabled after the marketplace is moved, and the by-hand instructions for that move now list remove, add and install rather than omitting the install step.

### Features

- --agent-setup installs or updates the Claude Code plugin without a window (R6.11) (#176)

### Bug fixes

- A moved plugin stays off if it was off; a run from source keeps its own folder (R6.10) (#175)

## [v0.32.0] - 2026-12-12

### Highlights

Scrinotia now ships a Claude Code plugin containing the `scrinotia-search-report` skill, copying it to its own folder at each start, and adds a Help entry, Agent Set-up…, which reports whether Claude Code is present and what state the plugin is in and runs Claude Code's own `claude plugin` commands to install or update it; Scrinotia writes nothing under Claude Code's configuration folder itself. If an existing installation points at an older plugin folder, Agent Set-up offers an update that moves it, and because removing a marketplace also uninstalls its plugins, such moves now finish with a fresh install rather than a failing update.

### Features

- Scrinotia carries its Claude Code plugin and offers Agent Set-up (R6.10) (#172)

### Bug fixes

- Agent Set-up installs afresh after moving the marketplace (R6.10) (#173)

## [v0.31.0] - 2026-12-12

### Highlights

Links to headings and blocks now scroll to their target rather than opening the note at the top, and a new search-link form (`[[Note#Heading:~:text=the words]]` and its Markdown-link equivalent) opens a note at the matching words, highlighting them as a search result without the find bar; if the place is missing, the note opens at its top with a message. Copy Link to Selection, available from the Edit menu and both right-click menus, writes such a link for the selected text, and is offered only when following it would land back on that selection. Wikilinks written inside tables with an escaped alias pipe (`\|`) are now parsed correctly, so they resolve, appear in outgoing links and backlinks, and are updated on rename instead of pointing at a note name ending in a backslash.

### Features

- Search-links, and links that land on headings and blocks (R4.1) (#169)

### Bug fixes

- Follow a wikilink whose alias pipe is escaped in a table (#168)

### Docs

- README version line for v0.31.0 (#170)

## [v0.30.1] - 2026-12-12

### Highlights

The preview no longer strips non-link attributes during sanitisation, so table column alignment from the delimiter row (`:--`, `:-:`, `--:`) is applied again, ordered lists start at the number written rather than 1, and `width`, `height`, `colspan`, `rowspan`, `valign`, `dir` and `lang` survive in HTML written inside a note. Scripts, event handlers and links using other schemes are still removed. The rest of the release is a README version update.

### Bug fixes

- The preview keeps table alignment, list start and layout attributes (R3.2) (#165)

### Docs

- README version line for v0.30.1 (#166)

## [v0.30.0] - 2026-12-04

### Highlights

Open requests can now carry a text to find: both the `scrinotia://open` URL scheme and the `--find` command-line option accept a search string, which opens the note's find bar above the preview (or the editor's find panel in Source mode) with that query already entered and every match marked. The match selected is the first at or below a given heading, the nearest to a given line, or otherwise the first in the note, and the note scrolls to it; if nothing matches, the note stays where the heading, line or top placed it and the find bar simply reports zero results.

### Features

- Open requests can carry a text to find (R2.11) (#162)

### Docs

- README version line for v0.30.0 (#163)

## [v0.29.0] - 2026-12-02

### Highlights

Notes now fill the width of their pane rather than being capped at a fixed column, with 48 px margins when the preview or source has the pane to itself and the existing 32 px and 20 px margins in split view. SVG files opened in the pane are still rendered as images, but now sit in a frame with the same pan and zoom as diagrams: fitted on open, dragging to pan, scroll, pinch or double-click to zoom about the pointer, and a right-click menu offering Zoom to fit and Full screen. An SVG without a declared size is sized from its own viewBox; embedded SVGs and other image formats are unchanged. The README has been updated to match.

### Features

- A note fills its pane's width, inside margins (#158)
- Pan and zoom an SVG image opened in the pane (#159)

### Docs

- README for v0.29.0 (#160)

## [v0.28.0] - 2026-11-29

### Highlights

Scrinotia now remembers which vaults are open in its windows and reopens them, each in its own window with its tabs as they were left, at the next start instead of showing the start screen; the start screen remains available through Switch vault and File, New Window. The `scrinotia://open` URL and `--open` flag now accept a folder path, opening that folder as a vault and adding it to the recent and reopened lists, and a new `scrinotia --status` command prints a single line of JSON reporting the running state, the open vaults and the recent vaults without opening a window. The rest of the release is documentation: a record of why the STL viewer reads file bytes over IPC, and a README update.

### Features

- Reopen the open vaults at start, open a vault by its folder, scrinotia --status (#155)

### Docs

- Record how the STL viewer reads a file's bytes (#154)
- README for v0.28.0 (#156)

## [v0.27.0] - 2026-11-29

### Highlights

Other programs can now open a note in Scrinotia at a specific heading or line, either through a `scrinotia://open?path=...` link handled by `open` or `xdg-open`, or by running `scrinotia --open <path>` with optional `--heading` and `--line`. Scrinotia now runs as a single instance, so a second launch hands its request to the already running copy and exits; the vault is picked from open or recent vaults and workspaces that list the file, falling back to the nearest folder marked as a vault or to the file's own folder, with a message if the file is missing or hidden. The README documents the new behaviour in a section on opening a note from another program.

### Features

- Open a note at a heading or line on request from another program (R2.11) (#151)

### Docs

- README for v0.27.0 (#152)

## [v0.26.0] - 2026-11-27

### Highlights

The file tree's right-click menu now includes a Copy Pathname item, placed just below Reveal in Finder (Show in File Explorer / Open containing folder on other platforms), for every file and folder, including those in read-only workspaces. Selecting it copies the item's full path on disk to the clipboard, resolved within the vault the same way Reveal is. The README has been updated to document the new menu item.

### Features

- Copy Pathname in the file tree's right-click menu (#148)

### Docs

- README for v0.26.0 (#149)

## [v0.25.0] - 2026-11-16

### Highlights

You can now bookmark a selected passage in a note: select text in the preview or the source and use the right-click menu or Edit, Bookmark Selection. In writable Markdown notes, and only where it is safe to do so, the bookmark is recorded in the file itself as a comment pair around the words plus a block id on the block where they start, and the surrounding text, heading path and line are also stored in `.scrinotia/bookmarks.json` so the passage can still be found if the file changes; opening a bookmark highlights the words the way a search result is highlighted. Bookmarks appear newest-first in a pull-down in the left panel, where rows can be reordered by dragging and given a nickname, deleting one also removes the markers it added, and bookmarks pointing at a missing note are dimmed; renaming or moving a note carries its bookmarks with it.

### Features

- Bookmarks of a selected passage in a note (#145)

### Docs

- In-flight idea, bookmarks of places in a note (#144)
- README for v0.25.0 (#146)

## [v0.24.0] - 2026-11-16

### Highlights

Files dragged in from outside the vault can now be dropped onto a folder in the file tree to copy them into it — originals are left in place, name clashes get a numbered suffix, and files dropped on empty space land in the vault root; the target folder is highlighted during the drag and opens to show what arrived. Dropped folders are refused with a message naming them, though any files alongside them are still copied, and nothing is copied in a read-only workspace. Dragging rows within the tree still moves them, and dragging a row onto a note still links it. Folder triangles are drawn about 1.5 times larger, in the text colour, at a fixed width.

### Features

- Copy files dropped on a folder into it, and larger folder triangles (#141)

### Docs

- README for v0.24.0 (#142)

## [v0.23.1] - 2026-11-06

### Highlights

This release fixes the application icon on Linux: the Debian package previously installed the icon only at 1024x1024, a size the hicolor theme does not list, so desktop environments fell back to the default icon. The icon is now installed at sizes from 16 to 512 px, and the launcher entry sets StartupWMClass to scrinotia so it matches the window's app_id.

### Bug fixes

- Install the icon in the sizes the Linux icon theme lists, and name the window (#138)

### Docs

- Describe version 0.23.1 in the README (#139)

## [v0.23.0] - 2026-11-02

### Highlights

Vault search results now appear as a tree of the folders that contain them, mirroring the file tree in ordering, selection, right-click and drag behaviour, with each note's matching lines as child rows; best-match ranking still selects the 200 results kept and is shown as a tooltip. Clicking a matching line opens the note scrolled to that line, briefly tinting the surrounding block in the preview or scrolling the editor to it in source mode. A folder's right-click menu gains New Note and New Sub Folder, each creating the entry and starting a rename, except in read-only workspaces and the search tree. The find bar now reports that find is not available for files it cannot search, such as HTML and PDF, instead of reporting no matches.

### Features

- Show the search results as a tree of the folders that hold them (#132)
- A click on a search result scrolls to the matching line and marks it (#134)
- New Note and New Sub Folder in a folder's right-click menu (#135)

### Bug fixes

- Say that find is not available for a file it cannot search (#133)

### Docs

- Describe version 0.23.0 in the README (#136)

## [v0.22.0] - 2026-11-02

### Highlights

Any frontmatter property whose value is a list is now indexed the way `tags` always was: a pull-down above the file tree, replacing the Files and Tags buttons, lets you pick a field and browse its values with per-value note counts, and each value can be searched as `field:value`. Single-valued properties are not indexed, apart from `tags`, and list items that are maps or nested lists are skipped. Tags are displayed without a leading `#`, and a `#rrggbb` or `#rrggbbaa` colour written in a note's text is no longer treated as a tag. The README has been updated to describe this behaviour.

### Features

- Index every listed frontmatter field, chosen from a pull-down above the file tree (#129)

### Docs

- Describe version 0.22.0 in the README (#130)

## [v0.21.0] - 2026-10-24

### Highlights

Find now works inside the open note: Cmd/Ctrl+F opens CodeMirror's find panel in the editor (with match case, regular expressions, whole word and replace, the last disabled in a read-only workspace) or a find bar over the preview that highlights and counts matches, while Cmd/Ctrl+Shift+F jumps to the vault search box, opening the left panel if it is closed, and Cmd/Ctrl+G and Shift+Cmd/Ctrl+G step through matches of whichever find is open. The Settings dialog has been reorganised into This computer and This vault groups laid out in three columns so it no longer scrolls at a usual window size, it can now be opened with no vault open, and Done is now Save with the colour reset relabelled Reset colour. The download page's buttons also now link straight to the installers for the release the page was built from, instead of querying the GitHub API and falling back to the release page when its rate limit runs out.

### Features

- Find in the open note, and a shortcut to the vault search (#124)
- Find Next and Find Previous (Cmd/Ctrl+G, Shift+Cmd/Ctrl+G) (#126)

### Bug fixes

- Download links built from the page's release, without the GitHub API (#123)
- The Settings dialog, grouped, in three columns, and open with no vault (#125)

### Docs

- Describe version 0.21.0 in the README (#127)

## [v0.20.0] - 2026-10-24

### Highlights

Scrinotia can now open a folder of repositories as a read-only workspace, enabled by a new "Open a folder of repositories as a read-only workspace" checkbox under "This computer" in Settings, off by default; such a folder is detected when at least half its visible subfolders are repositories, and the tree, index, search and links then cover each worktree's root notes and `docs/` while skipping code, bare clones, `node_modules` and loose top-level files. Everything that would write to a workspace is refused — the editor is not editable, create, rename, trash, drops and pasted images are unavailable, and the title is marked "(read-only)" — though `.scrinotia/` settings are still stored in the workspace folder itself. The README now links the documentation site and points to the download page for installs.

### Features

- Open a folder of repositories as a read-only workspace (#120)

### Docs

- Link the documentation site and download page from the README (#119)
- Describe version 0.20.0 in the README (#121)

## [v0.19.0] - 2026-10-23

### Highlights

This release adds a documentation site with a download page offering the macOS `.dmg`, Windows `.exe`, Ubuntu `.deb` and Linux AppImage of the newest release, and the About window's update notice now points there. The project has moved to the ParkviewLab organisation, so update checks, the download link and the About window's source link use the new address; installed copies of earlier versions keep the old one and rely on GitHub's redirect. The macOS build is now signed and notarised, so the Control-click workaround described in the README no longer applies, and a commercial licence is offered alongside AGPL-3.0-or-later. The repository also gains issue forms for reporting problems and requesting features and a security policy for private reports, though outside pull requests are not accepted for now.

### Features

- A download page on the documentation site, linked from About (#113)

### Bug fixes

- Show the pronunciation in its own case on the download page (#115)

### Docs

- Prepare the repository for the move to ParkviewLab (#112)
- Leave Obsidian off the download page and the site's front page (#114)
- Issue forms, a security policy, and no outside pull requests for now (#116)
- Describe version 0.19.0 in the README (#117)

## [v0.18.0] - 2026-10-22

### Highlights

_Highlights were not generated for this release._

### Features

- Scroll the editor and the preview together by source line (#101)
- Wikilink and tag completion in the source editor (#102)
- Task boxes ticked from the preview (#103)
- Formatting commands, folding and pasted images (#104)
- A divider and a Source mode for the split view (#105)
- Highlighted code fences in the editor and the preview (#106)
- A context menu and spell checking in the source editor (#108)
- Print the open note (#109)

### Bug fixes

- Refuse a folder dropped into a note (#98)
- Undo after Load from disk, and the deferred conflict check (#99)
- Frontmatter, vault syntax and list indentation in the source editor (#100)

### Performance

- Redraw the preview by block (#107)

### Docs

- Add the family's documentation as one vault to the in-flight ideas (#97)
- Describe version 0.18.0 in the README (#110)

## [v0.17.0] - 2026-10-19

### Highlights

_Highlights were not generated for this release._

### Features

- Order the file tree by each folder's described order (#92)
- Back and forward through each tab's history (#93)

### Bug fixes

- Legible syntax colours in the dark theme's editor (#94)

### Docs

- Describe version 0.17.0 in the README (#95)

## [v0.16.0] - 2026-10-18

### Highlights

_Highlights were not generated for this release._

### Features

- Pan, zoom and full screen for diagrams, STL models and HTML files (#89)

### Docs

- Describe version 0.16.0 in the README (#90)

## [v0.15.0] - 2026-10-18

### Highlights

_Highlights were not generated for this release._

### Features

- Show a file in the system's file manager from the tree's menu (#85)
- Reveal a tab's file in the file tree or the system's file manager (#86)

### Docs

- Describe version 0.15.0 in the README (#87)

## [v0.14.1] - 2026-10-18

### Highlights

_Highlights were not generated for this release._

### Docs

- Describe Scrinotia as a local-first, utilitarian notes client (#82)
- Describe version 0.14.1 in the README (#83)

## [v0.14.0] - 2026-10-18

### Highlights

_Highlights were not generated for this release._

### Features

- Show the name card at the top of the right panel (#79)

### Bug fixes

- End a splitter drag however the pointer is let go (#78)

### Docs

- Describe version 0.14.0 in the README (#80)

## [v0.13.0] - 2026-10-18

### Highlights

_Highlights were not generated for this release._

### Features

- Open notes with the Properties drawer closed (#74)
- Darker main background in the dark theme (#75)

### Docs

- Describe version 0.13.0 in the README (#76)

## [v0.12.0] - 2026-10-18

### Highlights

_Highlights were not generated for this release._

### Features

- Connecting lines and a wider indent in the file tree (#70)
- Brighter connecting lines in the file tree (#71)

### Docs

- Describe version 0.12.0 in the README (#72)

## [v0.11.0] - 2026-10-18

### Highlights

_Highlights were not generated for this release._

### Features

- List files before folders in the file tree (#67)

### Docs

- Describe version 0.11.0 in the README (#68)

## [v0.10.0] - 2026-10-18

### Highlights

_Highlights were not generated for this release._

### Features

- Light STL models from 45° up-right with cast shadows (#64)

### Docs

- Describe version 0.10.0 in the README (#65)

## [v0.9.0] - 2026-10-18

### Highlights

_Highlights were not generated for this release._

### Features

- Show the name card at the top of About (#59)
- Fit the About window to its content on a midnight ground (#61)

### Docs

- Trim the name note (#58)
- Describe version 0.9.0 in the README (#62)

### Maintenance

- Add the sputnik model to brand/ (#60)

## [v0.8.0] - 2026-10-18

### Highlights

_Highlights were not generated for this release._

### Features

- Say in About whether a newer version is available (#50)
- Set the colour of STL models in a Settings dialog (#51)
- Choose the interface, body, heading and monospace fonts in Settings (#52)
- Explain the name in About and fold away the .base statement (#55)

### Bug fixes

- Close the About window with Escape (#53)
- Close the Open Source Licenses window with Escape (#54)

### Docs

- Describe version 0.8.0 in the README (#56)

## [v0.7.0] - 2026-10-18

### Highlights

_Highlights were not generated for this release._

### Features

- Rename the app to Scrinotia (#46)

### Docs

- State that the Scrinotia artwork is all rights reserved (#47)
- Describe version 0.7.0 and the use of the name and icon (#48)

## [v0.6.0] - 2026-10-18

### Highlights

_Highlights were not generated for this release._

### Features

- Drop files on a note to copy them in and link them (#43)

### Docs

- Describe version 0.6.0 in the README (#44)

## [v0.5.0] - 2026-10-18

### Highlights

_Highlights were not generated for this release._

### Features

- Remember tabs per vault, and Open in new tab on right click (#35)
- Math (KaTeX) and Mermaid diagrams in the preview (#36)
- Search the displayed text of HTML attachments (#37)
- STL model viewer for attachments (#38)
- Side panels as drawers with resizable widths (#40)

### Docs

- Start in-flight ideas with a render-only canvas viewer (#34)
- Describe version 0.5.0 in the README (#41)

### Maintenance

- Bundle every dependency and package no node_modules (#39)

## [v0.4.0] - 2026-10-18

### Highlights

_Highlights were not generated for this release._

### Features

- The app icon (#25)
- Embedded notes, one level deep (#26)
- Quick switcher (#27)
- Outline panel (#28)
- Tabs (#29)
- Tags pane (#30)
- Ranked search (BM25+ with MiniSearch) and regular expressions (#31)

### Docs

- Describe version 0.4.0 in the README (#32)

## [v0.3.0] - 2026-10-18

### Highlights

_Highlights were not generated for this release._

### Features

- .base summaries and grouping (#17)
- .base cards and list views, and editing a base in the split mode (#18)
- Embed bases in notes (#20)
- Show attachments in the pane and embedded in notes (#21)
- About window, Help menu and Open Source Licenses window (#22)

### Docs

- Describe version 0.3.0 in the README (#23)

## [v0.2.0] - 2026-10-17

### Highlights

_Highlights were not generated for this release._

### Features

- .base formulas, file properties and typed values (#15)

### Bug fixes

- Cover CHANGELOG.md in REUSE.toml (#13)

### Docs

- Vendor the two MIT .base references and amend R3.6, R7.3 and Q1 (#14)
- Describe version 0.2.0 in the README (#16)

## [v0.1.1] - 2026-10-17

### Highlights

_Highlights were not generated for this release._

### Bug fixes

- Build unsigned macOS installers when no signing secrets are set (#11)
