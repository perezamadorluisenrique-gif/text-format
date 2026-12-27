# Text Case and Cleanup

You fix one line, and then the same thing by hand on twenty more. Fix the first one and let the rest follow.

[![Install free](https://raw.githubusercontent.com/perezamadorluisenrique-gif/text-format/main/docs/install-free.svg)](https://obsidian.md/plugins?id=text-format)

![A date is corrected by hand in one line of a list; a label offers the same fix on three more lines, the changes are shown in place and applied](https://raw.githubusercontent.com/perezamadorluisenrique-gif/text-format/main/docs/cover.gif)

Free and open source, on desktop and mobile. Also changes case, cleans up text pasted from a PDF, and tidies a whole note in one step.

## Text Case Pro: your own cleanup, on autopilot

[![Text pasted from a PDF with broken words and stray spaces on the left, and the same text clean on the right](https://raw.githubusercontent.com/perezamadorluisenrique-gif/text-format/main/docs/pro.png)](https://plugins.bolsterfy.com/plugins/text-case-pro?ref=readme-text-format)

- **Recipes.** Chain cleanups, case changes and replacements into one command, or attach them to a folder and new notes arrive clean.
- **Find and replace across the vault**, with every match shown first and one-step undo.
- **Paste from a PDF or an email and it knows what to clean.** Broken lines, reply marks and signatures go; "self-service" keeps its hyphen.

[![See Text Case Pro](https://raw.githubusercontent.com/perezamadorluisenrique-gif/text-format/main/docs/see-pro.svg)](https://plugins.bolsterfy.com/plugins/text-case-pro?ref=readme-text-format)

**$12, one-time payment.** No subscription: it is yours to keep on up to 3 devices, with a year of updates. For Obsidian on a computer. It adds to the free plugin, so install that one first.

## How it works

Correct one line and get the same fix on the others, change the case of the
text you have selected, and clean up prose that came out of a PDF, a scan or a
web page.

Everything runs on the text in front of you. There is no network access, no
telemetry and no AI, and no text of yours changes unless you ask. Each change
is a single undo step.
The one optional exception is **Tidy on paste**, which is off until you turn it
on.

![Selecting a note and running Title case from the command palette](https://raw.githubusercontent.com/perezamadorluisenrique-gif/text-format/main/docs/title-case.gif)

## Installing

[![Latest release](https://img.shields.io/github/v/release/perezamadorluisenrique-gif/text-format?sort=semver)](https://github.com/perezamadorluisenrique-gif/text-format/releases/latest)
[![Downloads](https://img.shields.io/badge/dynamic/json?logo=obsidian&color=%23483699&label=downloads&query=%24%5B%22text-format%22%5D.downloads&url=https%3A%2F%2Fraw.githubusercontent.com%2Fobsidianmd%2Fobsidian-releases%2Fmaster%2Fcommunity-plugin-stats.json)](https://obsidian.md/plugins?id=text-format)
[![CI](https://github.com/perezamadorluisenrique-gif/text-format/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/perezamadorluisenrique-gif/text-format/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/github/license/perezamadorluisenrique-gif/text-format)](LICENSE)

In Obsidian, open Settings -> Community plugins -> Browse, search for
Text Case and Cleanup, then install and enable it.

To install it by hand instead:

1. Download `main.js`, `manifest.json` and `styles.css` from the
   [latest release](https://github.com/perezamadorluisenrique-gif/text-format/releases/latest).
2. Put the three files in `<your vault>/.obsidian/plugins/text-format/`.
3. Reload Obsidian and turn the plugin on under Settings -> Community plugins.

It needs Obsidian 1.0.0 or newer, and works on desktop and mobile alike.

## Repeat an edit

You correct one line of a list, and forty more need the same correction. There
is no pattern to write: the line you corrected is the pattern.

1. **Correct one line** as you always do. Turn `3/12/2024` into `2024-03-12`,
   put a label in bold, make `Ana Ruiz: Madrid` into `Ruiz, Ana (Madrid)`.
2. When other lines of the note look like they need the same, a small label
   appears after yours: **Same fix on 12 more lines**. Ignore it, and it goes
   away as you carry on. Its **×** also keeps this note free of labels until
   you open it again.
3. **Click it** to see every change where it would happen, the old text struck
   through next to the new. Click a change to leave that line out.
4. **Enter** (or **Apply**) makes them, **Escape** makes none. One undo takes
   them all back.

It works in lists, tasks, tables, headings, quotes, properties and plain lines.
Some corrections it understands:

| You change | into | and another line |
| --- | --- | --- |
| `3/12/2024 Rent` | `2024-03-12 Rent` | `11/9/2024 Dentist` → `2024-11-09 Dentist` |
| `Ana Ruiz: Madrid` | `Ruiz, Ana (Madrid)` | `Bo Lee: Oslo` → `Lee, Bo (Oslo)` |
| `Milk: 2 bottles` | `**Milk**: 2 bottles` | `Bread: 1 loaf` → `**Bread**: 1 loaf` |
| `[Site](https://a.org)` | `Site` | `[Docs](https://b.org)` → `Docs` |
| `$1,200.50` | `1200.50 USD` | `$89.00` → `89.00 USD` |

**If the first guess is not what you meant**, correct a second line by hand and
it learns from both, or use the ‹ › arrows when there is more than one way to
read your edit. It is a guess from one example and it can be wrong, which is why
it never changes anything before you have seen it.

**The command** *Repeat my last edit on similar lines* does the same without
waiting for the label, and also for the edits that get none: most of what you
correct is about one line only (another day for a task, another name, a word
less), so the label is kept for a new way of writing the same thing, for
capitals such as `GitHub`, and for lists where nearly every line has the shape
of yours. To have
no label at all, turn off **Offer to repeat an edit** in the settings: the
command still works.

What it leaves alone: fenced code, unless that is where you made the
correction, table headers, and the inside of links, addresses and `code`. A
correction of a date, a time or a word goes for the whole note, from the
headings to the quotes; one that depends on the shape of the line goes only for
the lines of the same list, table or block. A date such as `3/4/2024` is read
the way your correction was; if that one could be read two ways too, there is no
label, and the arrows of the command show both. No fix takes a word or a figure
away from another line unless yours did, makes a date that does not exist, or
moves a block id or the dates of a task from the end of their line. Files changed by sync are never
learned from, nor what another plugin writes on a line you are not on.
Everything is worked out on your device, from the note you have open.

### Repeat a rename

The same with the names of your notes. Rename one by hand, and when others in
its folder need the same change, a notice asks: **Rename 17 more notes the same
way?**

![A window with the note renamed by hand on top and, below, every other note of the folder with its old name, its new name and a tick](https://raw.githubusercontent.com/perezamadorluisenrique-gif/text-format/main/docs/rename.png)

| You rename | to | and another note |
| --- | --- | --- |
| `13. Coverage tools` | `Coverage tools` | `2. Mocks` → `Mocks` |
| `Meeting 2026-12-03` | `2026-12-03 Meeting` | `Meeting 2026-12-10` → `2026-12-10 Meeting` |
| `git-cheat-sheet` | `git` | `docker-cheat-sheet` → `docker` |

You see every old and new name before anything changes, untick the ones you do
not want, and can ask for another reading of your rename. Obsidian does the
renaming, so links are updated (turn on **Automatically update internal links**
in Settings -> Files and links, or it asks once per note). **Undo** in the
notice, or the command *Undo the last group rename*, gives every note its old
name back until you close Obsidian.

*Repeat my last rename on similar notes* does it at any time, also across the
whole vault, and for renames that get no notice: most are about one note only.
It never gives two notes the same name, nor copies a number you typed for one
note onto the others, except a year. If the first try is not what you meant, rename a second
note by hand: two examples say much more than one.

## Commands

Each command works on every selection you have. With no selection it works on
the current line, and on a blank line it does nothing.

### Case

| Command | `the lord of the rings` becomes |
| --- | --- |
| Uppercase | `THE LORD OF THE RINGS` |
| Lowercase | `the lord of the rings` |
| Title case | `The Lord of the Rings` |
| Sentence case | `The lord of the rings` |
| Capitalize each word | `The Lord Of The Rings` |
| Capitalize sentences, leaving the rest | `The lord of the rings` |
| Cycle case | lowercase, then Title Case, then UPPERCASE, then round again |

### Names: variables, file names, tags, anchors

| Command | `user account ID` becomes |
| --- | --- |
| camelCase | `userAccountId` |
| PascalCase | `UserAccountId` |
| snake_case | `user_account_id` |
| CONSTANT_CASE | `USER_ACCOUNT_ID` |
| kebab-case | `user-account-id` |
| dot.case | `user.account.id` |
| Train-Case | `User-Account-Id` |
| Pascal_Snake_Case | `User_Account_Id` |
| path/case | `user/account/id` |
| Capital Case | `User Account Id` |
| no case | `user account id` |
| Slug (lowercase, no accents, hyphens) | `user-account-id`, and `Café Über Straße` becomes `cafe-uber-strasse` |

They read each other as well as prose: `userAccountId`, `user_account_id` and
`USER-ACCOUNT-ID` all give the same words, `XMLHttpRequest` splits as
`xml_http_request`, and `don't` stays one word. Each line converts on its own
and keeps its bullet, task box or heading hashes, so a list of titles becomes a
list of slugs, not one long identifier. Links, URLs, inline code and maths are
left in place.

### One hotkey for all of them

**Change case…** lists every case with a preview of what your selection would
become. Type a few letters to filter (`snake`, `kebab`), then Enter.

![The Change case picker, previewing each case on the selected heading](https://raw.githubusercontent.com/perezamadorluisenrique-gif/text-format/main/docs/case-picker.png)

**Sentence case** lowers everything first and then raises the opening word of
each sentence. **Capitalize sentences** only raises the opening word, so proper
nouns you already typed survive.

### From the right-click menu

Right-click in a note (long-press on a phone or tablet) and two entries are
there: **Text case** (Uppercase, Lowercase, Title case, Sentence case,
Capitalize each word, Slug and **Change case…** for the rest) and **Cleanup**
(Tidy note, Join wrapped lines, Remove invisible characters, Straighten quotes
and dashes, Links to plain text, Sort lines, Remove duplicate lines, Remove
extra blank lines). Each one does exactly what the command of the same name
does, on the selection, and is one undo step. Without a selection, Join wrapped
lines is left out, since one line has nothing to join.

On desktop the two entries open submenus. Obsidian's mobile menu has no real
submenus, so there each one opens a short searchable list instead. Turn the
entries off with **Show in the editor menu**.

### Rename a note in another case

**Rename with case…** is in a file's menu (right-click it in the file explorer,
or the ⋯ menu of an open note), and **Rename note with case…** is a command
for the active note. Pick Title case, Sentence case, Capitalize each word,
lowercase, kebab-case, slug, snake_case, camelCase or PascalCase: each row
shows the new name before anything changes. Only the name changes, never the
folder or the extension. The rename goes through Obsidian, so links to the note
are updated as your "Automatically update internal links" setting says (with
it off, Obsidian asks first).

A case is refused, with the reason on its row, when the new name is already
taken in that folder (ignoring capitals, since Windows and macOS cannot keep
`Plan.md` and `plan.md` side by side), or when it would not be a valid file name
on Windows or Android (`< > : " / \ | ? *`, a trailing dot or space, `CON`,
`NUL` and the like). It renames one file at a time.

### Cleanup

| Command | What it does |
| --- | --- |
| Join wrapped lines | Merges a hard-wrapped paragraph back into one line, rejoining any word split across the break |
| Rejoin words split across lines | Undoes the hyphenation without touching the line breaks |
| Remove invisible characters | Strips soft hyphens, zero-width marks and byte order marks, and turns non-breaking and exotic spaces into ordinary ones |
| Replace ligatures | Turns the single-character ligatures a PDF copy leaves behind (`ﬁ`, `ﬂ`, `ﬀ`, `ﬃ`, `ﬄ`, `ﬅ`, `ﬆ`) into plain letters, so `ﬁle` becomes `file` and search finds it. The Dutch `Ĳ` and `ĳ` are real letters and stay. Code and display maths are left alone |
| Straighten quotes and dashes | Turns curly quotes and primes into straight ones, dashes into hyphens (`—` into `--`) and `…` into three dots, for text headed into code, a terminal or a config file. Guillemets are left alone |
| Links to plain text | Replaces every link with the text it displays |

![A hard-wrapped, hyphenated paragraph pasted from a PDF, joined into one line with Join wrapped lines](https://raw.githubusercontent.com/perezamadorluisenrique-gif/text-format/main/docs/join-lines.gif)

### Tidy note

One command, **Tidy note**, runs the cleanups you pick in the settings over
the selection, or the whole note when nothing is selected. A small window first
says how many lines each step would change (and a notice says "Nothing to
tidy" when it would change none); confirming applies everything as one undo
step.

Steps: remove invisible characters, replace ligatures, join wrapped lines,
collapse multiple spaces, remove trailing whitespace, remove extra blank lines.
All but joining wrapped lines are on by default.

It leaves fenced code, inline code, display maths, front matter and tables
alone, never touches indentation, list markers or blockquote depth, and keeps
Markdown hard line breaks (two trailing spaces before another line of text).

Each of three steps is also a command of its own: **Remove trailing
whitespace**, **Collapse multiple spaces** (indentation stays) and **Remove
extra blank lines (keep one)**.

**Tidy on paste** (off by default) runs the same steps on plain text you paste.
It does nothing inside code or front matter, leaves pastes that carry
formatting (HTML, files) to Obsidian, never changes the clipboard, steps aside
if another plugin already handled the paste, and is one undo step.

### Tidy many notes

The command **Tidy many notes…** runs the steps you chose for Tidy note over a folder or the whole vault:

1. Pick a folder (or the whole vault) and press **Find changes**.
2. Look at the list: each note opens to show the lines removed and added. Untick any note you want to skip.
3. Press **Apply**. Notes edited since the scan are left alone.

The front matter is kept byte for byte, and code, maths and tables are not touched, as in Tidy note. A note that already uses Windows line endings keeps them. Running it twice changes nothing more.

**Undo:** the command **Undo the last "Tidy many notes"** puts back every note of the last batch, except one you edited afterwards. The text kept for undo is stored in `undo.json` inside this plugin's folder in your vault and never leaves your computer; a batch of more than about 40 million characters cannot be undone, so the window asks for a smaller folder first.

### Your own find-and-replace

For the fix you make again and again, keep it as a command. In the settings,
under **Saved replacements**, add a replacement with a name, the text to find,
the text to put in its place, and two options: **Regular expression** and
**Match case**. Each one becomes its own command, **Replace: <name>**, which
you can give a hotkey, and is also listed in **Run a saved replacement…**.
Adding, renaming or deleting one takes effect at once, without a reload.

A replacement works on the selection, or on the whole note when nothing is
selected. It is one undo step, and a notice says how many replacements it made.
Nothing is saved by default.

Example: a replacement named `Dates to ISO`, with **Regular expression** on,
that finds `(\d{2})/(\d{2})/(\d{4})` and replaces it with `$3-$2-$1`, turns
`31/12/2026` into `2026-12-31`.

- Without **Regular expression**, the find and replace text are taken exactly as
  typed, so `.` and `$` mean themselves.
- With it, `$1`, `$2`... are the groups of the match, `$&` is the whole match,
  and `\n` in the replace text is a line break. An empty replace text deletes
  the matches.
- **Match case** is off by default, so `cat` also finds `Cat`.
- A regular expression that is not valid shows an error line under it in the
  settings, and its command only shows a notice; it never changes the note.
- Matches never span two lines. A selection that starts or ends inside code is
  left alone.

### Lines

| Command | What it does |
| --- | --- |
| Sort lines A to Z | Sorts naturally (`item 2` before `item 10`), ignoring case and accents. A list item moves with the lines indented under it, items are compared by their text rather than the bullet or checkbox, and an ordered list is renumbered |
| Sort lines Z to A | The same, in reverse |
| Remove duplicate lines | Keeps the first of each repeated line |
| Remove blank lines | Removes every empty line |
| Remove extra blank lines (keep one) | Leaves at most one empty line between paragraphs |

These work on every line the selection touches, or on the whole note when
nothing is selected. The front matter is never included, lines inside code
blocks are never removed, and one undo puts everything back.

## What these commands will not touch

- **Fenced code blocks and inline code** are copied through untouched, as is
  inline maths. Saved replacements skip code and front matter too.
- **URLs, wikilinks, autolinks and e-mail addresses** keep their case, because
  lowering a URL can break it.
- **A line's markdown prefix** — quote markers, bullets, ordered numbers, task
  checkboxes, heading hashes — is never rewritten. `- [x] buy milk` becomes
  `- [x] Buy milk`, never `- [X] Buy Milk`.
- **Abbreviations and decimals** (`e.g.`, `U.S.A.`, `3.14`) do not end a
  sentence and keep their own capitals.

![Before and after Title case: the heading marks, task boxes, URL, quote marker and inline code are unchanged](https://raw.githubusercontent.com/perezamadorluisenrique-gif/text-format/main/docs/title-case-before-after.png)

## Settings

| Setting | Default | What it is for |
| --- | --- | --- |
| Language rules | System default | Turkish and Azerbaijani map the dotted and dotless i differently from every other language; Lithuanian keeps the dot over an accented lowercase i |
| Keep acronyms as they are | On | Leaves acronyms such as `NASA` and `PDF`, and mixed-case names such as `iPhone`, `macOS` and `GitHub`, alone. It is ignored when the whole selection is already uppercase, since then every word looks like an acronym |
| Words title case keeps lowercase | A practical list | No two style guides agree here, so the list is yours to edit. The first and last word of a title are always capitalized whatever the list says |
| Drop the hyphen when joining lines | On | A PDF breaks a word as `trans-` and `lation`. Turn this off for text where a real compound such as `well-known` is likelier than a broken word |
| With no selection, change case of | Whole line | Or only the word at the caret |
| Tidy steps | All on except Join wrapped lines | Which steps Tidy note and Tidy on paste run |
| Keep hard line breaks | On | Trailing whitespace removal keeps two trailing spaces before a line of text |
| Confirm before tidying | On | Shows the per-step counts before applying |
| Tidy on paste | Off | Runs the Tidy steps on plain text you paste |
| Saved replacements | None | Your own find-and-replace commands, described above |
| Keep image alt text | On | Leaves the description behind when an image becomes plain text |
| Offer to repeat a rename | On | The notice after you rename a note when others in its folder need the same change (see **Repeat a rename**) |
| Offer to repeat an edit | On | The small label after you correct a line that others resemble (see **Repeat an edit**) |
| Show in the editor menu | On | Adds Text case and Cleanup to the editor's right-click (long-press) menu |
| Show Pro tips | On | A one-line tip about Text Case Pro in the Tidy note dialog, after a large cleanup (see **Pro**). Off hides it for good |

## Scope

This is a rebuild of the uncontested half of
[Text Format](https://github.com/Benature/obsidian-text-format), whose last
release was in July 2024. It deliberately leaves out:

- **Automatic format-on-save.** Whitespace cleanup is a command, and pasting
  can be tidied only if you opt in; nothing rewrites your notes unasked.
- **The original's grab bag** — callouts, Anki, LaTeX conversion, table to
  list, heading level shifting, API requests. Those are separate tools wearing
  one name.

## Bugs it does not reproduce

These are open issues on the original. They are fixed here by design, and each
one has a test naming it.

| Issue | Symptom there |
| --- | --- |
| [#33](https://github.com/Benature/obsidian-text-format/issues/33) | `don't` became `Don'T`, because the apostrophe started a new word |
| [#103](https://github.com/Benature/obsidian-text-format/issues/103) | Removing a wikilink failed when it contained a `#` |
| [#110](https://github.com/Benature/obsidian-text-format/issues/110) | Uppercasing an empty line froze the app |
| [#112](https://github.com/Benature/obsidian-text-format/issues/112) | Capitalizing a sentence rewrote the `[x]` of a task |
| [#114](https://github.com/Benature/obsidian-text-format/issues/114) | Title case mangled Vietnamese |
| [#115](https://github.com/Benature/obsidian-text-format/issues/115) | Removing a link left fragments when it held brackets or parentheses |
| [#118](https://github.com/Benature/obsidian-text-format/issues/118) | Turkish `i` did not become `İ` |
| [#120](https://github.com/Benature/obsidian-text-format/issues/120) | No way to unwrap a hard-wrapped paragraph |
| [#121](https://github.com/Benature/obsidian-text-format/issues/121) | Title case lowered the first word when it was on the ignore list |

## Building and testing

```
npm install
npm test     # the logic, under plain Node
npm run build
```

The logic lives in `src/case.ts`, `src/cleanup.ts` and `src/example/` and imports nothing from
Obsidian, so it runs and is tested under plain Node. `main.ts` and `src/example/editor.ts` are the only files
that talk to the editor, and it edits by range inside one
`editor.transaction`, so a command is one undo step and never replaces the
document.

## Pro

[Text Case Pro](https://plugins.bolsterfy.com/plugins/text-case-pro?ref=readme-text-format) is an optional paid companion (one-time payment): recipes (named chains of cleanups, case changes and your saved replacements) with their own commands and hotkeys, a report of what each step changed, paste profiles for text from a PDF or an email, and find and replace across the vault. Everything described above stays free in this plugin, and this plugin never needs Pro.

**Pro tips (static, inside this plugin only).** Text Case and Cleanup shows one line of text about Text Case Pro in one place, its own **Tidy note** dialog (the one that lists what each step would change): only when the selection or note being tidied has 40 lines or more, or 3,000 characters or more, and at most once every 14 days. The text is fixed and ships with the plugin: nothing is loaded from the internet, nothing is counted or sent, and **Learn more** only opens the Pro page in your browser. **Don't show again** on the tip, or the **Show Pro tips** setting, turns it off for good. With **Confirm before tidying** off there is no dialog, so no tip.

**Interface languages:** English, 简体中文, 日本語, 한국어, Español, Deutsch, Français, Português (Brasil) and Русский, following Obsidian's language setting. A translation that reads wrong? [Open an issue](https://github.com/perezamadorluisenrique-gif/text-format/issues/new/choose) with the text and what it should say.

## More plugins by Siulved54

| Plugin | What it does | Source |
| --- | --- | --- |
| [Shared Blocks](https://obsidian.md/plugins?id=shared-blocks) | Write a block of text once and reuse it in any note. Edit the source and every reference re-renders live. | [shared-blocks](https://github.com/perezamadorluisenrique-gif/shared-blocks) |
| [Typography as You Type](https://obsidian.md/plugins?id=typography-as-you-type) | Curly quotes, dashes and ellipses as you type, kept out of code and maths, with Backspace to take one back. | [smart-typography-plugin](https://github.com/perezamadorluisenrique-gif/smart-typography-plugin) |
| [Section Numbering](https://obsidian.md/plugins?id=section-numbering) | Number headings as an outline (1, 1.1, 1.2) and keep every link to them working when they renumber. | [section-numbering](https://github.com/perezamadorluisenrique-gif/section-numbering) |
| [Spreadsheet to Table](https://obsidian.md/plugins?id=spreadsheet-to-table) | Paste cells from Excel or Google Sheets as a Markdown table with a real header, insert CSV files, and copy tables back out. | [spreadsheet-to-table](https://github.com/perezamadorluisenrique-gif/spreadsheet-to-table) |
| [Hybrid Line Numbers](https://obsidian.md/plugins?id=hybrid-line-numbers) | Relative and hybrid line numbers for Vim-style jumps, where a folded section counts as one line. | [hybrid-line-numbers](https://github.com/perezamadorluisenrique-gif/hybrid-line-numbers) |
| [List Item Callouts](https://obsidian.md/plugins?id=list-item-callouts) | Colour a single list item as a callout by starting it with a character such as `&`, `!` or `?`. | [list-item-callouts](https://github.com/perezamadorluisenrique-gif/list-item-callouts) |
| [Folder Counts](https://obsidian.md/plugins?id=folder-counts) | See how many notes or files each folder holds, right in the file explorer, with a vault total and folder exclusions. | [folder-counts](https://github.com/perezamadorluisenrique-gif/folder-counts) |
| [Note Reading Time](https://obsidian.md/plugins?id=note-reading-time) | Reading time of the current note or your selection in the status bar, optionally saved to a property. | [note-reading-time](https://github.com/perezamadorluisenrique-gif/note-reading-time) |
| [Task Rollover](https://obsidian.md/plugins?id=task-rollover) | Roll unfinished tasks from your last daily note into today's when it is created, with a real undo. | [task-rollover](https://github.com/perezamadorluisenrique-gif/task-rollover) |
| [Zoom Into Section](https://obsidian.md/plugins?id=zoom-into-section) | Zoom into a heading or list item to see only it and its contents, with a breadcrumb bar to climb back out. | [zoom-into-section](https://github.com/perezamadorluisenrique-gif/zoom-into-section) |
| [Link Title on Paste](https://obsidian.md/plugins?id=link-title-on-paste) | Paste a web address and get a Markdown link with the page's title, fetched in the background and undone in one step. | [link-title-on-paste](https://github.com/perezamadorluisenrique-gif/link-title-on-paste) |
| [Update Radar](https://obsidian.md/plugins?id=update-radar) | Checks your installed community plugins for updates in the background, shows what changed, and flags the ones that look abandoned. | [community-update-checker](https://github.com/perezamadorluisenrique-gif/community-update-checker) |
| [Dataview to Bases](https://obsidian.md/plugins?id=dataview-to-bases) | Convert Dataview queries into Bases blocks, and see which queries in your vault can be converted. | [dataview-to-bases](https://github.com/perezamadorluisenrique-gif/dataview-to-bases) |
| [Line Editing Commands](https://obsidian.md/plugins?id=line-editing-commands) | Duplicate, join, sort and reverse lines, insert blank lines and jump to a line number, with multi-cursor support. | [line-editing-commands](https://github.com/perezamadorluisenrique-gif/line-editing-commands) |
| [Note Mover Rules](https://obsidian.md/plugins?id=note-mover-rules) | Move notes into folders by ordered rules on tags, properties, titles and paths, with a preview before any bulk move. | [note-mover-rules](https://github.com/perezamadorluisenrique-gif/note-mover-rules) |
| [Tab History](https://obsidian.md/plugins?id=tab-history) | Keeps each tab's back and forward history across restarts, and adds commands to move, maximize and close tabs. | [tab-history](https://github.com/perezamadorluisenrique-gif/tab-history) |
| [URL Cards](https://obsidian.md/plugins?id=url-cards) | Shows web addresses as cards with title, description and image, and reads existing cardlink blocks. | [url-cards](https://github.com/perezamadorluisenrique-gif/url-cards) |
| [Vim Config](https://obsidian.md/plugins?id=vim-config) | Loads a vimrc-style file from your vault so your key mappings and editor commands are ready when vim mode starts. | [vim-config](https://github.com/perezamadorluisenrique-gif/vim-config) |
| [Task Archive](https://obsidian.md/plugins?id=task-archive) | Moves completed tasks, with their sub-items, into an archive section or note. | [task-archive](https://github.com/perezamadorluisenrique-gif/task-archive) |
| [Revisit Later](https://obsidian.md/plugins?id=revisit-later) | Link the current note into a future daily note, with a date typed in plain English, so it comes back when you want to review it. | [revisit-later](https://github.com/perezamadorluisenrique-gif/revisit-later) |
| [Explorer Colors Plus](https://obsidian.md/plugins?id=explorer-colors-plus) | Color files and folders in the file explorer, with a palette, cascading to children, and import from File Color. | [explorer-colors-plus](https://github.com/perezamadorluisenrique-gif/explorer-colors-plus) |
| [Book Lookup](https://obsidian.md/plugins?id=book-lookup) | Create book notes from Open Library or Google Books, with cover images, ISBN search and Book Search compatible templates. | [book-lookup](https://github.com/perezamadorluisenrique-gif/book-lookup) |
| [Web Search Menu](https://obsidian.md/plugins?id=web-search-menu) | Search the web for selected text or the note title from the right-click menu, with engines you define. | [web-search-menu](https://github.com/perezamadorluisenrique-gif/web-search-menu) |
| [Word Lookup](https://obsidian.md/plugins?id=word-lookup) | Look up any word in a sidebar dictionary with definitions, phonetics, synonyms and antonyms, or create a note for it. | [word-lookup](https://github.com/perezamadorluisenrique-gif/word-lookup) |
| [Quick Translate](https://obsidian.md/plugins?id=quick-translate) | Translate the selection or a whole note into another language with no account, keeping links, code and front matter untouched. | [quick-translate](https://github.com/perezamadorluisenrique-gif/quick-translate) |
| [Dice Rolls](https://obsidian.md/plugins?id=dice-rolls) | Inline dice rolls you click to reroll, in Live Preview and Reading view, with full dice notation, a roll dialog and a roll history. Reads Dice Roller notes. | [dice-rolls](https://github.com/perezamadorluisenrique-gif/dice-rolls) |
| [Claude Studio](https://obsidian.md/plugins?id=claude-studio) | Notion-style AI writing, chat and vault tools powered by your local Claude Code CLI. | [claude-studio](https://github.com/perezamadorluisenrique-gif/claude-studio) |
| [Book Studio](https://obsidian.md/plugins?id=book-studio) | Turn notes into a print-ready paperback PDF and an EPUB 3, entirely on your device. | [book-studio](https://github.com/perezamadorluisenrique-gif/book-studio) |
| [Emoji Search](https://obsidian.md/plugins?id=emoji-search) | Insert emojis from a searchable picker or by typing a :shortcode. | [emoji-search](https://github.com/perezamadorluisenrique-gif/emoji-search) |
| [Inline TOC](https://obsidian.md/plugins?id=inline-toc) | Show a live table of contents inside any note with a toc code block, or insert a plain Markdown one. | [inline-toc](https://github.com/perezamadorluisenrique-gif/inline-toc) |
| [Run Code Blocks](https://obsidian.md/plugins?id=run-code-blocks) | Adds a Run button to code blocks and shows the output right below, for JavaScript, Python, shell and more. | [run-code-blocks](https://github.com/perezamadorluisenrique-gif/run-code-blocks) |
| [Canvas Finder](https://obsidian.md/plugins?id=canvas-finder) | Fuzzy-search the cards and files on a canvas and jump straight to the match. | [canvas-finder](https://github.com/perezamadorluisenrique-gif/canvas-finder) |
| [Folder Index Notes](https://obsidian.md/plugins?id=folder-index-notes) | Keeps an index note in each folder up to date with links to the notes and subfolders inside it. | [folder-index-notes](https://github.com/perezamadorluisenrique-gif/folder-index-notes) |
| [Random Note Filters](https://obsidian.md/plugins?id=random-note-filters) | Open or link a random note from a folder, tag, property or the current search results. | [random-note-filters](https://github.com/perezamadorluisenrique-gif/random-note-filters) |
| [Split by Heading](https://obsidian.md/plugins?id=split-by-heading) | Split a note into one note per heading, with links back in the source. | [split-by-heading](https://github.com/perezamadorluisenrique-gif/split-by-heading) |

All of them are in the community directory: Settings -> Community plugins ->
Browse, then search for the name. Demos and install links for every one:
[the catalog](https://perezamadorluisenrique-gif.github.io/catalog/).

### Pro and templates

Optional paid extras, one-time payment. Everything in the free plugins stays free.

- [Update Radar Pro](https://perezamadorluisenrique-gif.github.io/pro/update-radar/): A copy before every update, undo a whole update session, safe start after a broken update.
- [Book Studio Pro](https://perezamadorluisenrique-gif.github.io/pro/book-studio/): Genre themes, a back-of-book index, box sets, several editions and a sales kit for Book Studio.
- [Section Numbering Pro](https://perezamadorluisenrique-gif.github.io/pro/section-numbering/): Numbering profiles, cross-references, multi-note documents and Word export.
- [Typography Pro](https://perezamadorluisenrique-gif.github.io/pro/typography/): Your own typography profiles and dialogue dashes for Typography as You Type.
- [Text Case Pro](https://perezamadorluisenrique-gif.github.io/pro/text-case/): Vault-wide find and replace and per-folder recipes for Text Case.
- [Dataview to Bases Pro](https://perezamadorluisenrique-gif.github.io/pro/dataview-to-bases/): Fixes property types and checks the values before you switch to Bases.
- [KDP Book Vault](https://perezamadorluisenrique-gif.github.io/pro/kdp-book-vault/): A ready-made book vault for Book Studio, with two sample books.
- [Thesis and Report Vault](https://perezamadorluisenrique-gif.github.io/pro/thesis-vault/): A thesis and report vault numbered with Section Numbering.
- [Writer bundle](https://perezamadorluisenrique-gif.github.io/pro/bundles/writer/): Typography Pro and Text Case Pro together.
- [Author bundle](https://perezamadorluisenrique-gif.github.io/pro/bundles/author/): Book Studio Pro, KDP Book Vault and Typography Pro together.
- [Academic bundle](https://perezamadorluisenrique-gif.github.io/pro/bundles/academic/): Section Numbering Pro, the Thesis and Report Vault and Typography Pro together.
- [All Obsidian bundle](https://perezamadorluisenrique-gif.github.io/pro/bundles/all-obsidian/): Every Obsidian Pro and template in one purchase.

Follow new plugins and updates on X: [@luenpereza](https://x.com/luenpereza)

## Licence

MIT, see [LICENSE](LICENSE).
