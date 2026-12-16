# Changelog

All notable changes to AnkyLock. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/). A release's notes on GitHub are its section here; a version is released once its heading carries a date instead of `Unreleased`.

## [0.3.0] - 2026-12-16

### Added

- Markdown notes (notes named like `plan.md`) show a live preview you edit in place: headings, bold, italic, strikethrough, inline code, code blocks, quotes, lists, dividers and links look as they read, while the lines with the cursor show their Markdown. Alt+P or the "Preview" button in the status bar turns it off and on for every Markdown note on the device; it starts on. HTML in a note is never rendered and images are never loaded: their alt text or address shows instead. The note itself stays plain Markdown text, synced and encrypted as before.
- To-do lists: `- [ ]` and `- [x]` items show as checkboxes that tick with a click or a tap, or with Ctrl+Enter (⌘+Enter on macOS) on the item's line, and done items are struck through. Enter continues a list and ends it on an empty item; Tab and Shift+Tab indent and outdent list items.
- An insert menu opens with `/` at the start of a line or after a space: to-do, bullet and numbered lists, headings 1 to 3, table, code block, quote, divider and link. Escape closes it and keeps the `/` as typed. A toolbar above Markdown notes has the same elements, and bold, italic, strikethrough, inline code and link, which also have shortcuts in Markdown notes: Ctrl+B, Ctrl+I, Ctrl+Shift+X, Ctrl+E and Ctrl+K (⌘ on macOS).
- Tables: a table shows as a table in the preview, and as its Markdown, lined up in columns, while the cursor is in it; a click on a cell puts the cursor there. Tab and Shift+Tab move between cells and Enter moves down a row, adding a row at the end; Enter on an empty last row leaves the table. The toolbar adds and deletes rows and columns while the cursor is in a table.
- The keyboard shortcut guide (F1) has a filter that finds shortcuts by name or by keys, and its groups open and close; they start closed.

### Fixed

- The keyboard shortcut guide no longer runs past the edge of narrow screens.

## [0.2.7] - 2026-12-16

### Added

- Text files can be imported as notes: drop them on the window, on a folder or a category in the sidebar, or on the editor, or choose them with "Import files…" in the vault menu and the folder and category menus. Each UTF-8 text file of up to 10 MB becomes a note named after the file, encrypted, saved and synced like any other; the folder it goes into opens in the sidebar. Binary files, larger files and folders are skipped, with the reason shown.
- Color themes for the editor and the app. Under "Color themes…" in the vault menu, pick a light theme (Default, GitHub Light, Solarized Light, Catppuccin Latte) and a dark theme (Default, GitHub Dark, Solarized Dark, Catppuccin Mocha, Dracula, One Dark, Nord); the System, Light and Dark mode chooses which one shows. App text stays readable (WCAG AA contrast) in every theme.

### Security

- The desktop window can no longer be sent away from the app: a file dropped where nothing takes it used to open in the window in place of the app.

## [0.2.6] - 2026-12-16

### Changed

- The interface of the desktop app and the web app runs on Solid 2, the new major version of the UI library it is built with. Nothing is meant to look or work differently.
- The project is built with pnpm 12, which waits a day before it installs a newly published release of a dependency.

## [0.2.5] - 2026-12-16

### Added

- An About dialog (the ⓘ button in the status bar, or the button in the keyboard shortcut guide) shows the app's version and its license, with links to the source code, the release notes, the third-party notices, and the privacy and terms pages. It checks for updates on demand: the AppImage installs a newer version after asking, and the web app reloads into it. `.deb` and `.rpm` installs point to their package manager and the download page. A click on the logo plays its lock and unlock animation.

### Fixed

- Markdown notes lost their syntax highlighting in 0.2.4, in the desktop app and on the web, while other languages kept theirs. The 0.2.4 dependency update had left two copies of a library the editor's highlighting depends on.

## [0.2.4] - 2026-12-15

### Fixed

- Updated the `serde_json` library in the desktop app and the relay, because its previous version had security vulnerabilities: parsing untrusted JSON could overflow the stack, and a raw JSON value read from a map skipped validation (RUSTSEC-2026-0649, RUSTSEC-2026-0650, RUSTSEC-2026-0659).

### Changed

- The relay uses jsonwebtoken 12, and its container image is built with Rust 1.100.

## [0.2.3] - 2026-12-02

### Added

- An "Uncategorized" view under All Notes lists the folders and notes that belong to no category.
- The sidebar filters the current view by note and folder names (the magnifier in the tree header, or Ctrl+Shift+F on the desktop and Alt+Shift+F on the web). Matching notes show inside their folders, opened for the filter; note contents are never searched.
- The AppImage carries its version and update information, so AppImage managers such as Gear Lever show the version and can check for and download updates. A `.zsync` file is published with each release for this, which lets them download only the parts that changed.

## [0.2.2] - 2026-12-02

### Fixed

- Menus opened near the bottom of the window, such as the options of the last notes in the sidebar, were cut off by the window's edge. They now open upwards when they don't fit below.
- Updated the SQLite library built into the desktop app, because its previous version had a security vulnerability (CVE-2026-119375).
- Updated the `url` library in the desktop app and the relay, because its previous version could overflow the stack on nested `blob:` URLs.

### Changed

- The desktop app now uses Tauri 2.13 and GTK 0.19.

## [0.2.1] - 2026-11-05

### Fixed

- Changes made just as the sidebar reloaded after an update from another device could be undone on screen until the next reload: a moved folder or note could appear back in its old place, and a new tab could close. A valid folder move could then be refused as circular. Saved data was not affected.
- Updated async-executor in the desktop app, because its previous version could use freed memory when an executor shut down.

## [0.2.0] - 2026-10-31

### Added

- Syntax highlighting for more than 140 languages, chosen from the note's name (`deploy.sh`, `Dockerfile`) or a shebang on line 1, and available offline. Ctrl+/ comments lines in the note's language.
- Find and replace in the open note (Ctrl+F), with case, regular expression and whole-word matching; Ctrl+D selects the next match and Ctrl+Alt+G goes to a line. On phones and tablets, a search button in the tab bar opens it.
- Multiple cursors: Alt+drag selects a column and edits every line at once, and Ctrl+click adds a cursor.
- Notes can be renamed. The name replaces line 1 as the title and names the exported file; clearing it brings line 1 back. Names are encrypted and synced like the text.
- The sidebar sorts by last change, creation date or name, in either direction, remembered per device.
- A guide to every keyboard shortcut (F1, or the keyboard button in the status bar).
- The web app offers to install itself on phones and tablets.

### Fixed

- A selection within the cursor's line was invisible in the dark theme.
- After opening a vault from Google Drive on a new device, a note renamed or retitled on another device could show its old title until it was opened.

### Security

- Updated seroval, a dependency of Solid, for GHSA-f86p-h4j2-7qgj and GHSA-9wx9-5pv9-3349.

## [0.1.1] - 2026-10-28

### Fixed

- The Linux AppImage opens the browser again for Google sign-in and for links in notes. Before, the browser could fail to start, so "Use my existing vault" waited until sign-in timed out.
- Google sign-in on the web app ends on an AnkyLock page instead of a bare redirect, which Chrome had flagged as deceptive.

## [0.1.0] - 2026-10-27

The first public release: the desktop app for Linux (AppImage, .deb, .rpm) and the web app at app.ankylock.com.

### Added

- Vaults encrypted on the device with AES-256-GCM, under a key derived from the vault's passphrase (PBKDF2-SHA-256, 600,000 iterations) that is never stored or sent.
- A scratchpad that saves itself: new tabs are notes, and line 1 becomes the title.
- Folders up to three levels deep, categories, Archive, and a Trash that empties itself after 28 days (configurable).
- Sync and backup through the user's own Google Drive (the app's hidden folder only), merging edits from several devices through Yjs; an optional relay of one's own for instant sync on the desktop.
- Export of a note, a folder or a vault as plain text, optionally in an AES-256 protected zip; deleting a vault, or all of AnkyLock's data, from Google Drive.
- A CodeMirror editor with Tab indenting, word wrap and clickable links; light, dark and system themes; English and Turkish.
- Updates for the AppImage, signed and installed only after the user agrees.
