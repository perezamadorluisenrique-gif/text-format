# Changelog

The release workflow uses the section named after the version being released
as the release description, so every version needs one. `npm version <x.y.z>`
renames the `Unreleased` heading below to that version.

## 0.12.0

- New: repeat a rename. Rename one note by hand ("meeting 3-12" to "2026-12-03 Meeting", or just drop the "13. " at the start) and, when other notes in its folder need the same change, a notice offers to rename them too. You see every old and new name first, untick the ones you do not want, and links are updated by Obsidian. One undo takes the whole group back.
- New command "Repeat my last rename on similar notes" does the same at any time, in the folder or the whole vault. Turn the notice off with "Offer to repeat a rename".

## 0.11.5

- Pro links (the Pro tip and "Pro and templates" in settings) open the Pro page in the shop.

## 0.11.4

- New README opening with a short demo, and a clearer description. The README no longer mentions a free trial of the Pro version, which does not exist.

## 0.11.3

- Fixed: on iPhones with an iOS older than 16.4 the plugin did not load since 0.11.0.

## 0.11.2

- Repeat an edit: a list written without bullets ("John Smith" to "Smith, John", one name per line) now gets the label too, when nearly every line would change and there is no prose among them.

## 0.11.1

- Repeat an edit: making a label bold ("**Budget:** 1,200") now only offers lines that have a label, and takes the whole label when it is several words ("**Next step:** ...").

## 0.11.0

- New: repeat an edit. Correct one line by hand (a date, a name turned around, a label in bold, a row of a table) and a small label offers the same correction on the other lines that need it. Click it to see every change in place, leave lines out, and apply them all as one undo step. There is no pattern to write, and nothing changes until you accept.
- New command "Repeat my last edit on similar lines" does the same at any time. Turn the label off with "Offer to repeat an edit".

## 0.10.0

- New command "Tidy many notes…": runs your Tidy note steps over a folder or the whole vault, with a list of every line removed or added, a tick box per note, and one apply. Front matter, code, maths and tables stay as they are; a note edited after the scan is left alone.
- New command "Undo the last \"Tidy many notes\"" puts the whole batch back, except notes you edited since.

## 0.9.0

- Optional, static Pro tip in the Tidy note dialog after a large cleanup. Turn it off with Show Pro tips.

## 0.8.0

- Settings: the first plugin suggested under "More plugins" is now Book Studio (a link you open yourself; nothing is shown or requested otherwise).
- Right-click (long-press on mobile) in a note for Text case and Cleanup submenus; on mobile each opens a short list. Turn it off with "Show in the editor menu".
- New "Rename with case…" in a file's menu, and the command "Rename note with case…": pick a case, see the new name, and links to the note follow. Names that are taken or not valid on Windows or Android are refused.

## 0.7.2

- Settings: a link to more plugins, the optional Pro versions and template vaults (opens a web page when clicked).

## 0.7.1

- Code blocks inside callouts and quotes, Templater commands, HTML attributes, double-backtick code and block ids are no longer recased, joined or tidied.
- A `$$` written in inline code no longer stops the commands from working on the rest of the note.
- “Remove invisible characters” keeps the zero-width joiners that Persian, Hindi and other scripts and emoji need, and no longer changes link targets.
- “Tidy note” gives its final result in one run, and “Remove duplicate lines” and “Remove blank lines” leave display maths alone.

## 0.7.0

- Interface available in 8 more languages (Simplified Chinese, Japanese, Korean, Spanish, German, French, Brazilian Portuguese and Russian), following Obsidian's language setting.

## 0.6.0

- New **Saved replacements** in the settings: keep your own find-and-replace (plain text or regular expression, with `$1` groups and `\n`, optional match case). Each one becomes a command, **Replace: <name>**, and is listed in the new **Run a saved replacement…** picker. It works on the selection or the whole note, skips code and front matter, and is one undo step.
- A notice says how many replacements were made; an invalid regular expression shows an error line in the settings. Nothing is saved by default.

## 0.5.0

- New command **Tidy note**: one button that runs the cleanups chosen in settings (invisible characters, ligatures, joining wrapped lines, multiple spaces, trailing whitespace, extra blank lines) over the selection or the whole note. It shows how many lines each step would change first, and one undo reverts it. Code, maths, front matter, tables, indentation, list markers and hard line breaks are left alone.
- New commands **Remove trailing whitespace** and **Collapse multiple spaces**; **Collapse runs of blank lines** is now named **Remove extra blank lines (keep one)**.
- New opt-in setting **Tidy on paste** (off by default): runs the Tidy steps on pasted plain text, never inside code.
- New setting **With no selection, change case of**: the whole line (default) or the word at the caret.
- **Join wrapped lines** no longer swallows a hard line break at the end of an absorbed line.

## 0.4.0

- New command **Replace ligatures**: turns the single-character ligatures a PDF copy leaves behind (ﬁ, ﬂ, ﬀ, ﬃ, ﬄ, ﬅ, ﬆ) into plain letters, so `ﬁle` becomes `file` and search finds it. The Dutch Ĳ and ĳ are real letters and are left alone, and code and display maths are skipped.
- New cases **Train-Case**, **Pascal_Snake_Case**, **path/case**, **Capital Case** and **no case**, as commands and in the **Change case…** picker.
- Title case, sentence case and **Capitalize each word** keep version numbers such as `v1.2` and more file types (`debug.log`, `notes.ipynb`, `.gov` domains) as written. File names like `main.ts` already kept their case since 0.1.2.

## 0.3.2

- Clears the directory review's type warnings: the TypeScript build now uses ES2019 and no Node typings, exactly as the review does. No change in behaviour.

## 0.3.1

- New command **Straighten quotes and dashes**: curly quotes and primes become
  straight ones, dashes become hyphens (`—` becomes `--`) and `…` three dots,
  for text you are about to paste into code, a terminal or a config file.
  Guillemets are left alone.

## 0.3.0

- New line commands: **Sort lines A to Z**, **Sort lines Z to A**, **Remove
  duplicate lines**, **Remove blank lines** and **Collapse runs of blank
  lines**. They work on the lines the selection touches, or the whole note
  when nothing is selected, never the front matter. Sorting is natural and
  Markdown-aware: list items keep their sub-items, checkboxes and bullets
  don't affect the order, and ordered lists are renumbered. Lines in code
  blocks are never removed.

## 0.2.2

- Title case, sentence case and "Capitalize each word" keep mixed-case names
  as they are written: `iPhone`, `macOS`, `iOS`, `GitHub`, `JavaScript`,
  `McDonald`. They used to come out as `Iphone` or `Github`. This follows the
  "Keep acronyms as they are" setting, and "Cycle case" still flattens them.

## 0.2.1

- Every command has an icon, so the ones you add to the mobile toolbar
  (Settings → Mobile → Manage toolbar options) show what they do instead of
  a question mark. **Change case…** is the one to add if you want a single
  button for every case.

## 0.2.0

- Seven new cases for names rather than prose: camelCase, PascalCase,
  snake_case, CONSTANT_CASE, kebab-case, dot.case, and Slug (lowercase, no
  accents, hyphens). They convert into each other too, so `userAccountId`
  becomes `user_account_id` and back. `XMLHttpRequest` splits as
  `xml_http_request`, and `don't` stays one word.
- Each line converts on its own and keeps its bullet, task box, quote marker
  or heading hashes, so a list of titles becomes a list of slugs rather than
  one long identifier. Inline code, maths, links and URLs stay as they are.
- Slug drops accents (`Café Über Straße` becomes `cafe-uber-strasse`) but
  keeps Cyrillic, Greek, CJK and other scripts with no Latin form.
- New command **Change case…** opens one list of every case, each showing what
  your selection would become. Bind it to one hotkey instead of fourteen.

## 0.1.2

- File names and domains keep their case: Title case made `Main.Ts` of
  `main.ts` and `Obsidian.Md` of `obsidian.md`. A title that ends in a file
  name, a URL or inline code no longer capitalises the stop word before it.

- No command touches a note's frontmatter any more. With the whole note
  selected, Title case capitalised property names (`tags` became `Tags`, which
  Obsidian no longer reads as tags), Join wrapped lines merged every property
  onto one line, and Links to plain text stripped links out of properties. A
  selection that reaches into the frontmatter now starts below it.
- `$$` display maths is left alone, like inline maths already was. Case
  commands recased the LaTeX inside it (`\Sigma` became `\sigma`) and Join
  wrapped lines merged it into the surrounding paragraph.
- A code block fenced with four backticks that quotes a three-backtick fence,
  or a `~~~` block that contains a ```` ``` ```` line, now stays code to its
  real end. The inner fence used to switch the commands back on halfway
  through the block.

## 0.1.1

- Settings are now described with Obsidian 1.13's declarative settings API, so
  they turn up when you search the settings window. The settings themselves,
  and what they do, are unchanged.
- Replaced the `builtin-modules` build dependency with Node's own
  `module.builtinModules`. The plugin itself is unaffected.
- Tidied three regular expressions: redundant escapes in the checkbox pattern,
  and the invisible characters in the cleanup command written as escapes
  rather than as themselves. All three match exactly what they matched before.
- Added linting to the build, and release assets now carry a GitHub build
  provenance attestation.

## 0.1.0

First release.

Eleven commands for the selection, or the current line when nothing is
selected.

Case: uppercase, lowercase, title case, sentence case, capitalize each word,
capitalize sentences leaving the rest alone, and cycle between them. Turkish,
Azerbaijani and Lithuanian casing rules are available, acronyms can be left
alone, and the words title case keeps lowercase are editable.

Cleanup: join wrapped lines, rejoin words split across a line break,
remove invisible characters, and turn links into plain text.

Every command runs as a single undo step and rewrites only the ranges it
changes, so folds, the scroll position and multiple cursors survive.
