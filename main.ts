import {
  type App,
  type ButtonComponent,
  type Editor,
  type EditorChange,
  type EditorPosition,
  type EditorSelection,
  type Menu,
  type MenuItem,
  Modal,
  Notice,
  Platform,
  Plugin,
  PluginSettingTab,
  Setting,
  type SettingDefinitionItem,
  SuggestModal,
  TFile,
  TFolder,
  editorLivePreviewField,
} from 'obsidian';
import type { EditorView } from '@codemirror/view';

import { MAX_UNDO_CHARS, parseUndo, planNote, restoreText, toUndoBatch, undoSize } from './src/batch.ts';
import type { NotePlan, UndoBatch } from './src/batch.ts';

import {
  type CaseOptions,
  DEFAULT_STOP_WORDS,
  capitalizeSentences,
  capitalizeWords,
  cycleCase,
  toLowerCase,
  toSentenceCase,
  toTitleCase,
  toUpperCase,
} from './src/case.ts';

import { type IdentifierStyle, toIdentifierCase } from './src/identifier.ts';

import {
  joinWrappedLines,
  linksToPlainText,
  removeInvisibles,
  removeLineHyphenation,
  replaceLigatures,
  straightenPunctuation,
} from './src/cleanup.ts';

import { collapseBlankLines, removeBlankLines, removeDuplicateLines, sortLines } from './src/lines.ts';

import {
  type SavedReplacement,
  newReplacementId,
  normalizeReplacements,
  replacementCommandName,
  replacementError,
  runReplacement,
} from './src/replace.ts';
import { type NameChange, type NameReading, learnNames } from './src/example/names.ts';
import { type PathChange, RenameMemory, orderRenames } from './src/example/renames.ts';
import { exampleExtension, repeatLastEdit } from './src/example/editor.ts';
import { t } from './src/i18n.ts';
import { frontmatterLineCount } from './src/segments.ts';

import {
  TIDY_STEPS,
  TIDY_STEP_LABELS,
  type TidyResult,
  type TidyStep,
  collapseMultipleSpaces,
  endsInsideCode,
  removeTrailingWhitespace,
  tidy,
  wordRangeAt,
} from './src/tidy.ts';
import { moreDefinitions, renderMore } from './src/more-link.ts';
import { SEPARATOR, canUseSubmenus, editorMenuModel, type MenuGroup } from './src/menu.ts';
import { NAMING_CASES, type NameProblem, type RenamePlan, planRename, splitPath } from './src/rename.ts';
import { HINT_DEFAULTS, cleanHintSettings, hintDue, hintUrl, hintsOff, markHintShown, renderHint } from './src/pro-hint.ts';
import type { HintSettings } from './src/pro-hint.ts';
import { isLargeCleanup, sizeOf } from './src/large-cleanup.ts';

interface TextFormatSettings extends HintSettings {
  /** A BCP 47 tag, or '' for the rules of the running system. */
  locale: string;
  preserveAcronyms: boolean;
  /** Comma separated, so the settings field stays a single line. */
  stopWords: string;
  removeHyphenOnJoin: boolean;
  keepImageAltText: boolean;
  /** With no selection, a case command changes the whole line or just the word at the caret. */
  caseTarget: 'line' | 'word';
  tidyInvisibles: boolean;
  tidyLigatures: boolean;
  tidyJoin: boolean;
  tidySpaces: boolean;
  tidyTrailing: boolean;
  tidyBlank: boolean;
  /** Keep two trailing spaces before a line break (a Markdown `<br>`). */
  keepHardBreaks: boolean;
  confirmTidy: boolean;
  cleanOnPaste: boolean;
  /** The user's own find-and-replace commands. None ship by default. */
  replacements: SavedReplacement[];
  /** "Text case" and "Cleanup" in the editor's right-click (long-press) menu. */
  editorMenu: boolean;
  /** A label next to a corrected line when others look like they need the same correction. */
  exampleHints: boolean;
  renameHints: boolean;
}

/** The setting behind each Tidy step. */
const TIDY_KEYS: Record<TidyStep, keyof TextFormatSettings> = {
  invisibles: 'tidyInvisibles',
  ligatures: 'tidyLigatures',
  join: 'tidyJoin',
  spaces: 'tidySpaces',
  trailing: 'tidyTrailing',
  blank: 'tidyBlank',
};

const DEFAULT_SETTINGS: TextFormatSettings = {
  locale: '',
  preserveAcronyms: true,
  stopWords: DEFAULT_STOP_WORDS.join(', '),
  removeHyphenOnJoin: true,
  keepImageAltText: true,
  caseTarget: 'line',
  tidyInvisibles: true,
  tidyLigatures: true,
  tidyJoin: false,
  tidySpaces: true,
  tidyTrailing: true,
  tidyBlank: true,
  keepHardBreaks: true,
  confirmTidy: true,
  cleanOnPaste: false,
  replacements: [],
  editorMenu: true,
  exampleHints: true,
  renameHints: true,
  ...HINT_DEFAULTS,
  proHintShown: {},
};

function chosenSteps(settings: TextFormatSettings): TidyStep[] {
  return TIDY_STEPS.filter((step) => settings[TIDY_KEYS[step]] === true);
}

/**
 * Languages whose case rules differ from the default mapping. Turkish and
 * Azerbaijani have the dotted and dotless i, Lithuanian keeps the dot over a
 * lowercase i under an accent.
 */
const LOCALES: Record<string, string> = {
  '': t('option.systemDefault'),
  tr: t('option.turkish'),
  az: t('option.azerbaijani'),
  lt: t('option.lithuanian'),
};

interface Command {
  id: string;
  name: string;
  /** Shown when the command is put on the mobile toolbar. */
  icon: string;
  run: (text: string, settings: TextFormatSettings) => string;
  /** Offered in the case picker. */
  isCase?: boolean;
  /**
   * Works on whole lines: the selection grows to the lines it touches, and
   * with no selection the command takes the whole note.
   */
  lines?: boolean;
  /** Changes letter case: with no selection it follows the "line or word" setting. */
  casing?: boolean;
  /**
   * Works on the selection exactly as selected, or on the whole note when
   * nothing is selected. A selection that starts or ends inside code is left
   * alone, because the text there cannot be told apart from prose.
   */
  noteWide?: boolean;
}

function identifier(id: string, name: string, icon: string, style: IdentifierStyle): Command {
  return {
    id,
    name,
    icon,
    isCase: true,
    casing: true,
    run: (t, s) => toIdentifierCase(t, style, { locale: caseOptions(s).locale }),
  };
}

function caseOptions(settings: TextFormatSettings): CaseOptions {
  return {
    locale: settings.locale === '' ? undefined : settings.locale,
    preserveAcronyms: settings.preserveAcronyms,
    stopWords: settings.stopWords
      .split(',')
      .map((word) => word.trim())
      .filter((word) => word.length > 0),
  };
}

const COMMANDS: Command[] = [
  { id: 'upper', icon: 'case-upper', name: t('command.upper'), isCase: true, casing: true, run: (t, s) => toUpperCase(t, caseOptions(s)) },
  { id: 'lower', icon: 'case-lower', name: t('command.lower'), isCase: true, casing: true, run: (t, s) => toLowerCase(t, caseOptions(s)) },
  { id: 'title', icon: 'heading', name: t('command.title'), isCase: true, casing: true, run: (t, s) => toTitleCase(t, caseOptions(s)) },
  { id: 'sentence', icon: 'case-sensitive', name: t('command.sentence'), isCase: true, casing: true, run: (t, s) => toSentenceCase(t, caseOptions(s)) },
  {
    id: 'capitalize-words',
    name: t('command.capitalizeWords'),
    icon: 'whole-word',
    isCase: true,
    casing: true,
    run: (t, s) => capitalizeWords(t, caseOptions(s)),
  },
  {
    id: 'capitalize-sentences',
    name: t('command.capitalizeSentences'),
    icon: 'pilcrow',
    isCase: true,
    casing: true,
    run: (t, s) => capitalizeSentences(t, caseOptions(s)),
  },
  { id: 'cycle', icon: 'repeat', name: t('command.cycle'), casing: true, run: (t, s) => cycleCase(t, caseOptions(s)) },
  identifier('camel-case', 'camelCase', 'code', 'camel'),
  identifier('pascal-case', 'PascalCase', 'braces', 'pascal'),
  identifier('snake-case', 'snake_case', 'underline', 'snake'),
  identifier('constant-case', 'CONSTANT_CASE', 'arrow-big-up', 'constant'),
  identifier('kebab-case', 'kebab-case', 'minus', 'kebab'),
  identifier('dot-case', 'dot.case', 'dot', 'dot'),
  identifier('train-case', 'Train-Case', 'train-front', 'train'),
  identifier('pascal-snake-case', 'Pascal_Snake_Case', 'baseline', 'pascal-snake'),
  identifier('path-case', 'path/case', 'slash', 'path'),
  identifier('capital-case', 'Capital Case', 'type', 'capital'),
  identifier('no-case', 'no case', 'text', 'no'),
  identifier('slug', t('command.slug'), 'link', 'slug'),
  {
    id: 'join-lines',
    name: t('command.joinLines'),
    icon: 'merge',
    run: (t, s) => joinWrappedLines(t, { removeHyphen: s.removeHyphenOnJoin }),
  },
  {
    id: 'dehyphenate',
    name: t('command.dehyphenate'),
    icon: 'spell-check',
    run: (t) => removeLineHyphenation(t),
  },
  {
    id: 'strip-invisibles',
    name: t('command.stripInvisibles'),
    icon: 'eraser',
    run: (t) => removeInvisibles(t),
  },
  {
    id: 'replace-ligatures',
    name: t('command.replaceLigatures'),
    icon: 'case-lower',
    run: (t) => replaceLigatures(t),
  },
  {
    id: 'straighten-punctuation',
    name: t('command.straightenPunctuation'),
    icon: 'remove-formatting',
    run: (t) => straightenPunctuation(t),
  },
  { id: 'remove-trailing-whitespace', name: t('command.removeTrailingWhitespace'), icon: 'space', lines: true,
    run: (t, s) => removeTrailingWhitespace(t, { keepHardBreaks: s.keepHardBreaks }) },
  { id: 'collapse-spaces', name: t('command.collapseSpaces'), icon: 'chevrons-left-right', lines: true,
    run: (t) => collapseMultipleSpaces(t) },
  {
    id: 'unlink',
    name: t('command.unlink'),
    icon: 'unlink',
    run: (t, s) => linksToPlainText(t, { keepImageAltText: s.keepImageAltText }),
  },
  {
    id: 'sort-lines',
    name: t('command.sortLines'),
    icon: 'arrow-down-az',
    lines: true,
    run: (t, s) => sortLines(t, 'asc', s.locale === '' ? undefined : s.locale),
  },
  {
    id: 'sort-lines-desc',
    name: t('command.sortLinesDesc'),
    icon: 'arrow-up-za',
    lines: true,
    run: (t, s) => sortLines(t, 'desc', s.locale === '' ? undefined : s.locale),
  },
  { id: 'dedupe-lines', name: t('command.dedupeLines'), icon: 'copy-minus', lines: true, run: (t) => removeDuplicateLines(t) },
  { id: 'remove-blank-lines', name: t('command.removeBlankLines'), icon: 'fold-vertical', lines: true, run: (t) => removeBlankLines(t) },
  {
    id: 'collapse-blank-lines',
    name: t('command.collapseBlankLines'),
    icon: 'between-horizontal-start',
    lines: true,
    run: (t) => collapseBlankLines(t),
  },
];

/** True when `a` comes before `b` in the document. */
function isBefore(a: EditorPosition, b: EditorPosition): boolean {
  return a.line !== b.line ? a.line < b.line : a.ch < b.ch;
}

/** True when `from`..`to` spans the whole note, which a trailing open fence must not block. */
function isWholeNote(editor: Editor, from: EditorPosition, to: EditorPosition): boolean {
  const last = editor.lastLine();
  return from.line === 0 && from.ch === 0 && to.line === last && to.ch === editor.getLine(last).length;
}

/**
 * The text a command works on: the selection, or the whole current line when
 * there is no selection.
 *
 * A caret on a blank line yields nothing, which is why this plugin cannot
 * reproduce upstream #110, where uppercasing an empty line froze the app.
 */
function rangeFor(editor: Editor, selection: EditorSelection, lines = false, word = false, note = false): [EditorPosition, EditorPosition] | null {
  const { anchor, head } = selection;

  if (note) {
    if (anchor.line === head.line && anchor.ch === head.ch) {
      const last = editor.lastLine();
      return [{ line: 0, ch: 0 }, { line: last, ch: editor.getLine(last).length }];
    }
    return isBefore(anchor, head) ? [anchor, head] : [head, anchor];
  }

  if (lines) {
    const empty = anchor.line === head.line && anchor.ch === head.ch;
    if (empty) {
      const last = editor.lastLine();
      return [{ line: 0, ch: 0 }, { line: last, ch: editor.getLine(last).length }];
    }
    const [from, to] = isBefore(anchor, head) ? [anchor, head] : [head, anchor];
    // A selection ending at the start of a line does not take that line.
    const lastLine = to.ch === 0 && to.line > from.line ? to.line - 1 : to.line;
    return [{ line: from.line, ch: 0 }, { line: lastLine, ch: editor.getLine(lastLine).length }];
  }

  if (anchor.line !== head.line || anchor.ch !== head.ch) {
    return isBefore(anchor, head) ? [anchor, head] : [head, anchor];
  }

  const line = editor.getLine(anchor.line);
  if (line.trim().length === 0) return null;

  if (word) {
    const span = wordRangeAt(line, anchor.ch);
    return span === null ? null : [{ line: anchor.line, ch: span[0] }, { line: anchor.line, ch: span[1] }];
  }

  return [{ line: anchor.line, ch: 0 }, { line: anchor.line, ch: line.length }];
}

/** After a rename, wait this long (ms) before offering the rest: several in a row come from a sync or a script. */
const RENAME_SETTLE_MS = 800;

/** Renaming more notes than this says how far it is. */
const LONG_GROUP = 20;

/** A note younger than this (ms) is being given its first name. */
const NEW_NOTE_MS = 2 * 60_000;

export default class TextFormatPlugin extends Plugin {
  settings: TextFormatSettings = { ...DEFAULT_SETTINGS };

  async onload(): Promise<void> {
    await this.loadSettings();

    for (const command of COMMANDS) {
      this.addCommand({
        id: command.id,
        name: command.name,
        icon: command.icon,
        editorCallback: (editor: Editor) => this.apply(editor, command),
      });
    }

    this.addCommand({
      id: 'tidy-note',
      name: t('command.tidyNote'),
      icon: 'sparkles',
      editorCallback: (editor: Editor) => this.tidyNote(editor),
    });

    this.addCommand({
      id: 'tidy-many-notes',
      name: t('command.tidyMany'),
      icon: 'sparkles',
      callback: () => new TidyManyModal(this.app, this).open(),
    });

    this.addCommand({
      id: 'undo-tidy-many-notes',
      name: t('command.undoTidyMany'),
      icon: 'undo-2',
      callback: () => void this.undoBatch(),
    });

    this.registerEditorExtension(exampleExtension({
      hints: () => this.settings.exampleHints,
      drawnAsTable: (state) => state.field(editorLivePreviewField, false) === true,
      onApplied: (count) => new Notice(t('notice.exampleDone', {
        lines: count === 1 ? t('example.oneLine') : t('example.lines', { count }),
      })),
    }));
    this.addCommand({
      id: 'repeat-last-edit',
      name: t('command.repeatEdit'),
      icon: 'wand-2',
      editorCallback: (editor: Editor) => {
        const view = (editor as Editor & { cm?: EditorView }).cm;
        if (!view || !repeatLastEdit(view)) new Notice(t('notice.exampleNothing'), 8000);
      },
    });

    this.registerEvent(this.app.workspace.on('editor-paste', (evt, editor) => this.cleanPaste(evt, editor)));

    // One hotkey for every case, with each result previewed on the
    // selection before it is applied.
    this.addCommand({
      id: 'pick-case',
      name: t('command.pickCase'),
      icon: 'a-large-small',
      editorCallback: (editor: Editor) => {
        this.openCasePicker(editor);
      },
    });

    this.addCommand({
      id: 'run-saved-replacement',
      name: t('command.runSavedReplacement'),
      icon: 'replace-all',
      editorCallback: (editor: Editor) => {
        if (this.settings.replacements.length === 0) {
          new Notice(t('notice.noSavedReplacements'));
          return;
        }
        new ReplacementPicker(this, editor).open();
      },
    });

    // Before the saved replacements: a deleted one stays registered but hidden,
    // and the commands after it would shift on the mobile toolbar.
    this.registerMenus();
    this.syncReplacementCommands();

    this.addSettingTab(new TextFormatSettingTab(this));
  }

  /**
   * The editor menu ("Text case" and "Cleanup") and "Rename with case…" in a
   * file's menu, plus the same rename as a command for the active note.
   */
  private registerMenus(): void {
    this.registerEvent(this.app.workspace.on('editor-menu', (menu, editor) => this.fillEditorMenu(menu, editor)));

    this.registerEvent(this.app.workspace.on('file-menu', (menu, file) => {
      if (!(file instanceof TFile)) return;
      menu.addItem((item) => item
        .setTitle(t('menu.renameWithCase'))
        .setIcon('pencil')
        .setSection('action')
        .onClick(() => new RenamePicker(this, file).open()));
    }));

    this.addCommand({
      id: 'rename-with-case',
      name: t('command.renameWithCase'),
      icon: 'pencil',
      checkCallback: (checking: boolean) => {
        const file = this.app.workspace.getActiveFile();
        if (file === null) return false;
        if (!checking) new RenamePicker(this, file).open();
        return true;
      },
    });

    this.addCommand({
      id: 'repeat-last-rename',
      name: t('command.repeatRename'),
      icon: 'list-restart',
      callback: () => this.repeatRename(),
    });

    this.addCommand({
      id: 'undo-group-rename',
      name: t('command.undoRepeatRename'),
      icon: 'undo-2',
      checkCallback: (checking: boolean) => {
        if (this.groupRename.length === 0 || this.renamingGroup) return false;
        if (!checking) void this.undoGroupRename();
        return true;
      },
    });

    this.registerEvent(this.app.vault.on('rename', (file, oldPath) => {
      if (file instanceof TFile) this.noteRenamed(file, oldPath);
    }));
    this.register(() => window.clearTimeout(this.renameTimer));
  }

  /** What the user renamed by hand, for "Repeat my last rename". */
  private renames = new RenameMemory();
  /** The last group renamed, for its undo. Lasts until Obsidian closes. */
  private groupRename: PathChange[] = [];
  /** While this plugin renames a group, its own renames teach nothing. */
  private renamingGroup = false;
  private renameTimer = 0;
  /** Renames that came together: more than one was not a hand. */
  private renamesTogether = 0;

  private noteRenamed(file: TFile, oldPath: string): void {
    if (this.renamingGroup) return;
    const folder = this.renames.add(oldPath, file.path);
    if (folder === null) return;
    this.renamesTogether++;
    window.clearTimeout(this.renameTimer);
    this.renameTimer = window.setTimeout(() => {
      const alone = this.renamesTogether === 1;
      this.renamesTogether = 0;
      // A note just created gets its first name, which says nothing about the others.
      const named = Date.now() - file.stat.ctime < NEW_NOTE_MS;
      if (alone && !named && this.settings.renameHints) this.offerRename(folder);
    }, RENAME_SETTLE_MS);
  }

  private offerRename(folder: string): void {
    const last = this.renames.last();
    if (last === null || last.folder !== folder || !this.renames.mayOffer(folder)) return;
    const reading = learnNames(last.renamed, this.namesIn(folder)).find((r) => r.hint);
    const sample = reading?.changes[0];
    if (reading === undefined || sample === undefined) return;
    this.renames.offered(folder);
    const count = reading.changes.length;
    const message = createFragment();
    message.createDiv({ text: count === 1 ? t('rename.offerOne') : t('rename.offer', { count }) });
    message.createDiv({ text: `${sample.from} → ${sample.to}`, cls: 'text-format-rename-sample' });
    const show = message.createEl('button', { text: t('rename.show'), cls: 'mod-cta text-format-rename-button' });
    const notice = new Notice(message, 15000);
    show.addEventListener('click', () => {
      notice.hide();
      new RenameManyModal(this, folder, last.renamed, reading).open();
    });
  }

  private repeatRename(): void {
    const last = this.renames.last();
    if (last === null) new Notice(t('notice.renameNothing'), 8000);
    else new RenameManyModal(this, last.folder, last.renamed).open();
  }

  /** The different names of the notes right in a folder (with its trailing slash, '' for the root), or of the whole vault. */
  namesIn(folder: string | null): string[] {
    return [...new Set(this.notesIn(folder).map((f) => f.basename))].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }

  private notesIn(folder: string | null): TFile[] {
    const files = this.app.vault.getMarkdownFiles();
    return folder === null ? files : files.filter((f) => splitPath(f.path).folder === folder);
  }

  /** What a reading does to each note of the folder, or of the vault: several folders can have a note with the same name. */
  pathsFor(folder: string | null, changes: readonly NameChange[]): PathChange[] {
    const notes = new Map<string, TFile[]>();
    for (const file of this.notesIn(folder)) notes.set(file.basename, [...(notes.get(file.basename) ?? []), file]);
    return changes.flatMap(({ from, to }) => (notes.get(from) ?? [])
      .map((f) => ({ from: f.path, to: `${splitPath(f.path).folder}${to}.${f.extension}` })));
  }

  /** Renames those notes with Obsidian's own rename, which updates the links. */
  async renameGroup(learntIn: string, changes: readonly PathChange[]): Promise<void> {
    if (this.renamingGroup) return;
    const done: PathChange[] = [];
    this.groupRename = done;
    const left = changes.length - await this.renamePaths(changes, (change) => done.push(change));
    if (done.length > 0) this.renames.forget(learntIn);
    const message = createFragment();
    message.createDiv({ text: t('notice.renamedMany', { count: done.length }) + (left > 0 ? ' ' + t('notice.renameLeft', { count: left }) : '') });
    if (done.length === 0) {
      new Notice(message);
      return;
    }
    const undo = message.createEl('button', { text: t('rename.undo'), cls: 'text-format-rename-button' });
    const notice = new Notice(message, 12000);
    undo.addEventListener('click', () => {
      notice.hide();
      if (this.groupRename === done) void this.undoGroupRename();
    });
  }

  /** Gives the last group its old names back; a note renamed or moved since stays. */
  private async undoGroupRename(): Promise<void> {
    if (this.renamingGroup) return;
    const back = this.groupRename.map(({ from, to }) => ({ from: to, to: from }));
    const count = await this.renamePaths(back, (change) => {
      this.groupRename = this.groupRename.filter((c) => c.to !== change.from);
    });
    const left = this.groupRename.length;
    this.groupRename = [];
    new Notice(t('notice.renameUndone', { count }) + (left > 0 ? ' ' + t('notice.renameLeft', { count: left }) : ''));
  }

  /** Renames one note after another and gives how many it could. `renamed` hears of each at once, so that closing or failing half-way loses none. */
  private async renamePaths(changes: readonly PathChange[], renamed: (change: PathChange) => void): Promise<number> {
    const { ready } = orderRenames(changes, this.app.vault.getAllLoadedFiles().map((f) => f.path));
    const progress = ready.length > LONG_GROUP ? new Notice('', 0) : null;
    let count = 0;
    this.renamingGroup = true;
    try {
      for (const change of ready) {
        if (count % 10 === 0) progress?.setMessage(t('notice.renaming', { number: count, count: ready.length }));
        const file = this.app.vault.getAbstractFileByPath(change.from);
        if (!(file instanceof TFile)) continue;
        try {
          await this.app.fileManager.renameFile(file, change.to);
          renamed(change);
          count++;
        } catch {
          // Counted among those left as they were.
        }
      }
    } finally {
      this.renamingGroup = false;
      progress?.hide();
    }
    return count;
  }

  /**
   * Two items, each a submenu on desktop. Obsidian's mobile menu is a sheet
   * without real submenus, so there each item opens a searchable list instead.
   */
  private fillEditorMenu(menu: Menu, editor: Editor): void {
    if (!this.settings.editorMenu) return;
    const hasSelection = editor.somethingSelected();

    for (const id of ['case', 'cleanup'] as const) {
      menu.addItem((item) => {
        const submenus = canUseSubmenus(Platform.isMobile, item);
        const group = editorMenuModel({ enabled: true, hasSelection, submenus })?.groups.find((g) => g.id === id);
        if (group === undefined) return;
        item.setIcon(id === 'case' ? 'case-sensitive' : 'sparkles').setSection('selection');

        if (submenus) {
          item.setTitle(id === 'case' ? t('menu.textCase') : t('menu.cleanup'));
          this.fillSubmenu((item as MenuItem & { setSubmenu(): Menu }).setSubmenu(), group, editor);
        } else {
          item.setTitle(id === 'case' ? t('menu.textCasePicker') : t('menu.cleanupPicker'));
          item.onClick(() => {
            if (id === 'case') this.openCasePicker(editor);
            else new ActionPicker(this, editor, group.entries).open();
          });
        }
      });
    }
  }

  private fillSubmenu(submenu: Menu, group: MenuGroup, editor: Editor): void {
    for (const entry of group.entries) {
      if (entry === SEPARATOR) {
        submenu.addSeparator();
        continue;
      }
      submenu.addItem((item) => item
        .setTitle(entryTitle(entry))
        .setIcon(entryIcon(entry))
        .onClick(() => this.runEntry(editor, entry)));
    }
  }

  /** Runs a menu entry: a command from the table, Tidy note, or the case picker. */
  runEntry(editor: Editor, entry: string): void {
    if (entry === 'tidy-note') this.tidyNote(editor);
    else if (entry === 'pick-case') this.openCasePicker(editor);
    else {
      const command = COMMANDS.find((c) => c.id === entry);
      if (command !== undefined) this.apply(editor, command);
    }
  }

  private openCasePicker(editor: Editor): void {
    new CasePicker(this, editor, COMMANDS.filter((command) => command.isCase)).open();
  }

  /** What renaming `file` with one of the naming cases would do. */
  planCaseRename(file: TFile, caseId: string): RenamePlan | null {
    const command = COMMANDS.find((c) => c.id === caseId);
    if (command === undefined) return null;
    const existing = this.app.vault.getAllLoadedFiles().map((f) => f.path);
    return planRename(file.path, (name) => command.run(name, this.settings), existing);
  }

  /** Renames through Obsidian, so links to the note follow the user's "update links" preference. */
  async renameWithCase(file: TFile, caseId: string): Promise<void> {
    const plan = this.planCaseRename(file, caseId);
    if (plan === null) return;
    if (!plan.ok) {
      new Notice(renameReason(plan));
      return;
    }
    try {
      await this.app.fileManager.renameFile(file, plan.path);
      new Notice(t('notice.renamed', { name: plan.name }));
    } catch (error) {
      new Notice(t('notice.renameFailed', { problem: error instanceof Error ? error.message : String(error) }));
    }
  }

  /**
   * Makes the command list match the saved replacements: one "Replace: name"
   * command each, so adding, renaming or deleting one in the settings takes
   * effect at once. A command's id comes from the replacement's own id, so a
   * hotkey survives a rename. Registering an id again replaces its name; a
   * command whose replacement was deleted, or has no name, hides itself
   * (the check below returns false) rather than being removed, because
   * `removeCommand` needs a newer Obsidian than this plugin supports.
   */
  syncReplacementCommands(): void {
    for (const replacement of this.settings.replacements) {
      if (replacement.name.trim() === '') continue;

      const id = `replace-${replacement.id}`;
      this.addCommand({
        id,
        name: replacementCommandName(replacement),
        icon: 'replace',
        editorCheckCallback: (checking: boolean, editor: Editor) => {
          const current = this.settings.replacements.find((r) => r.id === replacement.id);
          if (current === undefined || current.name.trim() === '') return false;
          if (!checking) this.runSavedReplacement(editor, current.id);
          return true;
        },
      });
    }
  }

  /**
   * Runs one saved replacement over the selection, or the whole note, as one
   * transaction. It is looked up by id when it runs, so edits made in the
   * settings apply without re-registering the command.
   */
  runSavedReplacement(editor: Editor, id: string): void {
    const replacement = this.settings.replacements.find((r) => r.id === id);
    if (replacement === undefined) return;

    const problem = replacementError(replacement);
    if (problem !== null) {
      new Notice(t('notice.replacementProblem', { name: replacement.name.trim() || t('notice.unnamed'), problem }));
      return;
    }

    let total = 0;
    const command: Command = {
      id: `replace-${id}`,
      name: replacementCommandName(replacement),
      icon: 'replace',
      noteWide: true,
      run: (text) => {
        const result = runReplacement(text, replacement);
        total += result.count;
        return result.text;
      },
    };

    const changes = this.plan(editor, command);
    if (changes.length === 0) {
      new Notice(this.skippedInCode
        ? t('notice.skippedInCode')
        : t('notice.noMatches', { name: replacement.name.trim() }));
      return;
    }

    editor.transaction({ changes });
    new Notice(total === 1 ? t('notice.replacements.one') : t('notice.replacements.other', { count: total }));
  }

  /**
   * Rewrites every selection in one editor transaction.
   *
   * One transaction is one undo step, and every change is a range edit, so
   * the document is never replaced wholesale. Replacing it would throw away
   * the undo history, the folds and the scroll position — the mistake this
   * repository already made once in `snap-markers`.
   */
  apply(editor: Editor, command: Command): void {
    const changes = this.plan(editor, command);

    if (changes.length === 0) {
      new Notice(t('notice.nothingToFormat'));
      return;
    }

    // No `selections` is deliberate: the editor maps the existing ones
    // through the changes, which is what keeps a multi-cursor edit sane.
    editor.transaction({ changes });
  }

  /**
   * Tidy note: the steps chosen in settings, over the selection or the whole
   * note. What each step would change is shown first, and the edit is one
   * transaction, so one undo reverts all of it.
   */
  tidyNote(editor: Editor): void {
    const totals = new Map<TidyStep, number>();
    const command: Command = {
      id: 'tidy-note',
      name: t('command.tidyNote'),
      icon: 'sparkles',
      lines: true,
      run: (text, settings) => {
        const result = tidy(text, this.tidyOptions(settings));
        for (const { step, count } of result.report) totals.set(step, (totals.get(step) ?? 0) + count);
        return result.text;
      },
    };

    if (chosenSteps(this.settings).length === 0) {
      new Notice(t('notice.noTidySteps'));
      return;
    }

    const changes = this.plan(editor, command);
    if (changes.length === 0) {
      new Notice(t('notice.nothingToTidy'));
      return;
    }

    const report = TIDY_STEPS
      .filter((step) => totals.has(step))
      .map((step) => ({ step, count: totals.get(step) ?? 0 }));
    const apply = (): void => editor.transaction({ changes });

    if (this.settings.confirmTidy) {
      // A big cleanup is where a tip about cleaning many notes at once is relevant; decided once, as the dialog opens.
      const large = isLargeCleanup(sizeOf(changes.map((change) => editor.getRange(change.from, change.to ?? change.from))));
      const tip = large && this.takeProTip();
      new TidyModal(this, report, apply, tip).open();
    }
    else apply();
  }


  /** The note at `path`, or null (older Obsidian versions have no getFileByPath). */
  private fileAt(path: string): TFile | null {
    const file = this.app.vault.getAbstractFileByPath(path);
    return file instanceof TFile ? file : null;
  }

  /** Where the last batch is kept so it can be undone (the plugin's folder in the vault). */
  private undoPath(): string {
    return `${this.manifest.dir ?? ''}/undo.json`;
  }

  /** The plan for every note of `folder` ('' for the vault) that the chosen Tidy note steps would change. */
  async scanNotes(folder: string, onProgress: (done: number, total: number) => void): Promise<{ plans: NotePlan[]; total: number }> {
    const files = this.app.vault.getMarkdownFiles().filter((f) => folder === '' || f.path.startsWith(folder + '/'));
    const options = this.tidyOptions(this.settings);
    const plans: NotePlan[] = [];
    for (let i = 0; i < files.length; i++) {
      const text = await this.app.vault.cachedRead(files[i]);
      const plan = planNote(files[i].path, text, options);
      if (plan) plans.push(plan);
      if (i % 40 === 39) {
        onProgress(i + 1, files.length);
        await new Promise((resolve) => window.setTimeout(resolve, 0));
      }
    }
    return { plans, total: files.length };
  }

  /** Writes the chosen plans. A note edited since the scan is left alone. */
  async applyPlans(plans: NotePlan[]): Promise<void> {
    const done: NotePlan[] = [];
    let edited = 0;
    for (const plan of plans) {
      const file = this.fileAt(plan.path);
      if (!file) {
        edited++;
        continue;
      }
      // Only a note that still reads exactly as scanned is written.
      if ((await this.app.vault.read(file)) === plan.original) {
        await this.app.vault.modify(file, plan.result);
        done.push(plan);
      } else edited++;
    }
    if (done.length > 0) await this.app.vault.adapter.write(this.undoPath(), JSON.stringify(toUndoBatch(done, Date.now())));
    new Notice(t('notice.batchDone', { count: done.length }) + (edited > 0 ? ' ' + t('notice.batchEdited', { count: edited }) : ''));
  }

  /** Puts the last batch back, note by note; a note edited since is never overwritten. */
  private async undoBatch(): Promise<void> {
    const adapter = this.app.vault.adapter;
    const path = this.undoPath();
    let batch: UndoBatch | null = null;
    try {
      if (await adapter.exists(path)) batch = parseUndo(JSON.parse(await adapter.read(path)) as unknown);
    } catch {
      batch = null;
    }
    if (!batch) {
      new Notice(t('notice.undoNothing'));
      return;
    }
    let restored = 0;
    let kept = 0;
    for (const entry of batch.entries) {
      const file = this.fileAt(entry.path);
      if (!file) {
        kept++;
        continue;
      }
      const back = restoreText(await this.app.vault.read(file), entry);
      if (back === null) kept++;
      else {
        await this.app.vault.modify(file, back);
        restored++;
      }
    }
    await adapter.remove(path);
    new Notice(t('notice.undoDone', { count: restored }) + (kept > 0 ? ' ' + t('notice.undoKept', { count: kept }) : ''));
  }

  /** True when the dialog may show its Pro tip now; if so, remembers that it did (at most once every 14 days). */
  takeProTip(): boolean {
    if (!hintDue(this.settings, 'tc-cleanup')) return false;
    Object.assign(this.settings, markHintShown(this.settings, 'tc-cleanup'));
    void this.saveSettings();
    return true;
  }

  async proTipsOff(): Promise<void> {
    Object.assign(this.settings, hintsOff(this.settings));
    await this.saveSettings();
  }

  private tidyOptions(settings: TextFormatSettings) {
    return {
      steps: chosenSteps(settings),
      keepHardBreaks: settings.keepHardBreaks,
      removeHyphen: settings.removeHyphenOnJoin,
    };
  }

  /**
   * Clean on paste, off unless turned on. Only a plain-text paste: anything
   * with HTML or files is left to Obsidian, which converts it itself, and
   * so is anything another handler already took. The clipboard is read, never
   * written, and nothing happens inside code or frontmatter.
   */
  cleanPaste(evt: ClipboardEvent, editor: Editor): void {
    if (!this.settings.cleanOnPaste || evt.defaultPrevented) return;

    const data = evt.clipboardData;
    if (data === null || data.files.length > 0 || data.types.includes('text/html')) return;

    const pasted = data.getData('text/plain');
    if (pasted === '') return;

    const lineCount = editor.lineCount();
    const bodyStart = frontmatterLineCount((i) => (i < lineCount ? editor.getLine(i) : undefined));

    for (const { anchor, head } of editor.listSelections()) {
      const start = isBefore(anchor, head) ? anchor : head;
      if (start.line < bodyStart || endsInsideCode(editor.getRange({ line: 0, ch: 0 }, start))) return;
    }

    const result = tidy(pasted, this.tidyOptions(this.settings));
    if (result.text === pasted) return;

    evt.preventDefault();
    editor.replaceSelection(result.text);
  }

  /** Set by `plan` when a selection was passed over because it begins or ends inside code. */
  private skippedInCode = false;

  private endsInCode(editor: Editor, from: EditorPosition, to: EditorPosition): boolean {
    const start = { line: 0, ch: 0 };
    return endsInsideCode(editor.getRange(start, from)) || endsInsideCode(editor.getRange(start, to));
  }

  /** The edits a command would make, without making them. */
  plan(editor: Editor, command: Command): EditorChange[] {
    const changes: EditorChange[] = [];
    const seen = new Set<string>();
    this.skippedInCode = false;

    // Frontmatter is data, not prose: a selection that reaches into it,
    // Select all being the usual one, is trimmed to start below it.
    const lineCount = editor.lineCount();
    const bodyStart = frontmatterLineCount((i) => (i < lineCount ? editor.getLine(i) : undefined));

    for (const selection of editor.listSelections()) {
      const range = rangeFor(editor, selection, command.lines, command.casing === true && this.settings.caseTarget === 'word', command.noteWide === true);
      if (range === null) continue;

      const [start, to] = range;
      let from = start;
      if (from.line < bodyStart) {
        if (to.line < bodyStart) continue;
        from = { line: bodyStart, ch: 0 };
        if (!isBefore(from, to)) continue;
      }
      const key = `${from.line}:${from.ch}-${to.line}:${to.ch}`;
      if (seen.has(key)) continue;
      seen.add(key);

      if (command.noteWide === true && !isWholeNote(editor, from, to) && this.endsInCode(editor, from, to)) {
        this.skippedInCode = true;
        continue;
      }

      const original = editor.getRange(from, to);
      const formatted = command.run(original, this.settings);

      // Writing text identical to what is there would still cost an undo
      // step, so a command that changes nothing does nothing.
      if (formatted === original) continue;

      changes.push({ from, to, text: formatted });
    }

    return changes;
  }

  async loadSettings(): Promise<void> {
    // `loadData()` is typed `any`, and whatever is on disk was written by
    // some earlier version of this plugin, so it is read as `unknown` and
    // narrowed before it is merged over the defaults.
    const stored = (await this.loadData()) as Partial<TextFormatSettings> | null;
    this.settings = { ...DEFAULT_SETTINGS, ...stored, ...cleanHintSettings(stored) };
    this.settings.replacements = normalizeReplacements(stored?.replacements);
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
  }
}

/** Confirms a tidy: what each step would change, then Tidy or Cancel. */
/** The window behind "Tidy many notes": pick a folder, see what would change, tick the notes, apply. */
class TidyManyModal extends Modal {
  private plans: NotePlan[] = [];
  private chosen = new Set<string>();
  private folder = '';

  constructor(
    app: App,
    private plugin: TextFormatPlugin,
  ) {
    super(app);
  }

  onOpen(): void {
    this.setTitle(t('batch.title'));
    this.render(null);
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private render(summary: { total: number } | null, progress?: string): void {
    const el = this.contentEl;
    el.empty();
    el.createEl('p', { text: t('batch.intro') });
    const folders = this.app.vault
      .getAllLoadedFiles()
      .filter((f): f is TFolder => f instanceof TFolder)
      .map((f) => f.path)
      .filter((p) => p !== '/')
      .sort((a, b) => a.localeCompare(b));
    new Setting(el)
      .setName(t('batch.scope'))
      .addDropdown((dd) => {
        dd.addOption('', t('batch.wholeVault'));
        for (const f of folders) dd.addOption(f, f);
        dd.setValue(this.folder).onChange((v) => (this.folder = v));
      })
      .addButton((b) =>
        b
          .setButtonText(t('batch.find'))
          .setCta()
          .onClick(() => void this.scan()),
      );
    if (progress) el.createEl('p', { text: progress, cls: 'text-format-batch-note' });
    if (!summary) return;

    const lines = this.plans.reduce((n, p) => n + p.lines.length, 0);
    el.createEl('p', { text: t('batch.summary', { notes: this.plans.length, lines, total: summary.total }) });
    if (this.plans.length === 0) return;

    let applyButton: ButtonComponent | null = null;
    const isTooBig = () => undoSize(this.plans.filter((p) => this.chosen.has(p.path))) > MAX_UNDO_CHARS;
    const refreshApply = () => {
      if (applyButton) {
        applyButton.setButtonText(t('batch.apply', { count: this.chosen.size }));
        applyButton.buttonEl.disabled = this.chosen.size === 0 || isTooBig();
      }
      warning.toggle(isTooBig());
    };
    const list = el.createDiv({ cls: 'text-format-batch-list' });
    for (const plan of this.plans) {
      const row = list.createEl('details', { cls: 'text-format-batch-row' });
      const head = row.createEl('summary');
      const box = head.createEl('input', { type: 'checkbox' });
      box.checked = this.chosen.has(plan.path);
      box.addEventListener('click', (e) => e.stopPropagation());
      box.addEventListener('change', () => {
        if (box.checked) this.chosen.add(plan.path);
        else this.chosen.delete(plan.path);
        refreshApply();
      });
      head.createSpan({ text: ` ${plan.path} (${plan.lines.length})` });
      for (const change of plan.lines.slice(0, 15)) {
        const diff = row.createDiv({ cls: 'text-format-batch-diff' });
        if (change.before !== null) diff.createDiv({ text: `− ${change.before === '' ? t('batch.blankLine') : change.before}`, cls: 'text-format-batch-before' });
        if (change.after !== null) diff.createDiv({ text: `+ ${change.after === '' ? t('batch.blankLine') : change.after}`, cls: 'text-format-batch-after' });
      }
      if (plan.lines.length > 15) row.createEl('p', { text: t('batch.more', { count: plan.lines.length - 15 }) });
    }

    const warning = el.createEl('p', { text: t('batch.tooBig'), cls: 'mod-warning' });
    new Setting(el)
      .setDesc(t('batch.undoHint'))
      .addButton((b) =>
        (applyButton = b)
          .setButtonText(t('batch.apply', { count: this.chosen.size }))
          .setCta()
          .onClick(() => {
            const picked = this.plans.filter((p) => this.chosen.has(p.path));
            this.close();
            void this.plugin.applyPlans(picked);
          }),
      );
    refreshApply();
  }

  private async scan(): Promise<void> {
    this.render(null, t('batch.scanning'));
    const { plans, total } = await this.plugin.scanNotes(this.folder, (done, all) =>
      this.render(null, t('batch.progress', { done, total: all })),
    );
    this.plans = plans;
    this.chosen = new Set(plans.map((p) => p.path));
    this.render({ total });
  }
}

class TidyModal extends Modal {
  private report: TidyResult['report'];
  private onConfirm: () => void;
  private plugin: TextFormatPlugin;
  private tip: boolean;

  constructor(plugin: TextFormatPlugin, report: TidyResult['report'], onConfirm: () => void, tip = false) {
    super(plugin.app);
    this.plugin = plugin;
    this.report = report;
    this.onConfirm = onConfirm;
    this.tip = tip;
  }

  onOpen(): void {
    const { contentEl } = this;
    this.setTitle(t('command.tidyNote'));

    const list = contentEl.createEl('ul');
    for (const { step, count } of this.report) {
      list.createEl('li', {
        text: count === 1
          ? t('modal.tidy.line.one', { step: TIDY_STEP_LABELS[step] })
          : t('modal.tidy.line.other', { step: TIDY_STEP_LABELS[step], count }),
      });
    }

    new Setting(contentEl)
      .addButton((button) => button
        .setButtonText(t('modal.tidy.confirm'))
        .setCta()
        .onClick(() => {
          this.close();
          this.onConfirm();
        }))
      .addButton((button) => button.setButtonText(t('modal.tidy.cancel')).onClick(() => this.close()));

    // Decided when the dialog was created, so redrawing it never adds a second one.
    if (this.tip && this.plugin.settings.proHints) {
      renderHint(
        contentEl,
        { line: t('proHint.cleanup'), more: t('proHint.more'), off: t('proHint.off') },
        hintUrl('text-case', 'tc-cleanup'),
        () => this.plugin.proTipsOff(),
      );
    }
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

/** How much of the converted selection a picker row shows. */
const PREVIEW_LENGTH = 60;

/**
 * Every case command in one list, each row showing what the first selection
 * would become, so choosing between snake_case and kebab-case needs no
 * trial and undo.
 */
class CasePicker extends SuggestModal<Command> {
  private plugin: TextFormatPlugin;
  private editor: Editor;
  private commands: Command[];

  constructor(plugin: TextFormatPlugin, editor: Editor, commands: Command[]) {
    super(plugin.app);
    this.plugin = plugin;
    this.editor = editor;
    this.commands = commands;
    this.setPlaceholder(t('modal.pickCase'));
  }

  getSuggestions(query: string): Command[] {
    const wanted = query.toLowerCase().replace(/[\s_.-]+/g, '');
    return this.commands.filter((command) =>
      command.name.toLowerCase().replace(/[\s_.-]+/g, '').includes(wanted));
  }

  renderSuggestion(command: Command, el: HTMLElement): void {
    el.createDiv({ text: command.name });
    el.createEl('small', { text: this.preview(command), cls: 'text-format-preview' });
  }

  onChooseSuggestion(command: Command): void {
    this.plugin.apply(this.editor, command);
  }

  private preview(command: Command): string {
    const change = this.plugin.plan(this.editor, command)[0];
    if (change === undefined) return t('modal.noChange');

    const text = change.text.split('\n').find((line) => line.trim().length > 0) ?? change.text;
    const chars = Array.from(text.trim());
    return chars.length > PREVIEW_LENGTH ? chars.slice(0, PREVIEW_LENGTH).join('') + '…' : chars.join('');
  }
}

/** A menu entry's label: the command's name, or Tidy note or the case picker. */
function entryTitle(entry: string): string {
  if (entry === 'tidy-note') return t('command.tidyNote');
  if (entry === 'pick-case') return t('command.pickCase');
  return COMMANDS.find((c) => c.id === entry)?.name ?? entry;
}

function entryIcon(entry: string): string {
  if (entry === 'tidy-note') return 'sparkles';
  if (entry === 'pick-case') return 'a-large-small';
  return COMMANDS.find((c) => c.id === entry)?.icon ?? 'text';
}

/** The mobile stand-in for a submenu: the same entries as a searchable list. */
class ActionPicker extends SuggestModal<string> {
  private plugin: TextFormatPlugin;
  private editor: Editor;
  private entries: string[];

  constructor(plugin: TextFormatPlugin, editor: Editor, entries: string[]) {
    super(plugin.app);
    this.plugin = plugin;
    this.editor = editor;
    this.entries = entries.filter((entry) => entry !== SEPARATOR);
    this.setPlaceholder(t('modal.pickCleanup'));
  }

  getSuggestions(query: string): string[] {
    const wanted = query.toLowerCase().trim();
    return this.entries.filter((entry) => entryTitle(entry).toLowerCase().includes(wanted));
  }

  renderSuggestion(entry: string, el: HTMLElement): void {
    el.createDiv({ text: entryTitle(entry) });
  }

  onChooseSuggestion(entry: string): void {
    this.plugin.runEntry(this.editor, entry);
  }
}

function problemText(problem: NameProblem): string {
  switch (problem.kind) {
    case 'empty': return t('rename.empty');
    case 'forbidden': return t('rename.forbidden', { chars: problem.chars });
    case 'control': return t('rename.control');
    case 'reserved': return t('rename.reserved');
    case 'trailing': return t('rename.trailing');
    case 'leadingDot': return t('rename.leadingDot');
    case 'tooLong': return t('rename.tooLong');
  }
}

/** Why a rename cannot be made, for a picker row or a notice. */
function renameReason(plan: RenamePlan): string {
  if (plan.ok) return '';
  if (plan.reason === 'invalid') return problemText(plan.problem);
  return plan.reason === 'unchanged' ? t('rename.unchanged') : t('rename.taken', { name: plan.name });
}

/**
 * The naming cases for one file, each row showing the new name, or why that
 * case cannot be used (the name is taken, or not allowed on Windows or
 * Android), before anything is renamed.
 */
class RenamePicker extends SuggestModal<string> {
  private plugin: TextFormatPlugin;
  private file: TFile;

  constructor(plugin: TextFormatPlugin, file: TFile) {
    super(plugin.app);
    this.plugin = plugin;
    this.file = file;
    this.setPlaceholder(t('modal.renameWithCase', { name: file.name }));
  }

  getSuggestions(query: string): string[] {
    const wanted = query.toLowerCase().replace(/[\s_.-]+/g, '');
    return NAMING_CASES.filter((id) => entryTitle(id).toLowerCase().replace(/[\s_.-]+/g, '').includes(wanted));
  }

  renderSuggestion(caseId: string, el: HTMLElement): void {
    el.createDiv({ text: entryTitle(caseId) });
    const plan = this.plugin.planCaseRename(this.file, caseId);
    if (plan === null) return;
    el.createEl('small', {
      text: plan.ok ? plan.name : renameReason(plan),
      cls: plan.ok ? 'text-format-preview' : 'text-format-preview text-format-blocked',
    });
  }

  onChooseSuggestion(caseId: string): void {
    void this.plugin.renameWithCase(this.file, caseId);
  }
}

/**
 * The window of "Repeat my last rename": what the user renamed, every other
 * note that would change with its new name, and a tick for each. Nothing is
 * renamed until the button is pressed.
 */
class RenameManyModal extends Modal {
  private wholeVault = false;
  private readings: NameReading[] = [];
  private current = 0;
  private rows: PathChange[] = [];
  private left = new Set<string>();
  private apply: ButtonComponent | null = null;

  constructor(
    private plugin: TextFormatPlugin,
    private folder: string,
    private renamed: readonly NameChange[],
    /** The reading the offer was about: it goes first. */
    private offered: NameReading | null = null,
  ) {
    super(plugin.app);
  }

  onOpen(): void {
    this.modalEl.addClass('text-format-rename-modal');
    this.setTitle(t('rename.title'));
    this.read();
  }

  onClose(): void {
    this.contentEl.empty();
  }

  private place(): string | null {
    return this.wholeVault ? null : this.folder;
  }

  private read(): void {
    const found = learnNames(this.renamed, this.plugin.namesIn(this.place()), { asked: true, budget: 1500 });
    const first = this.wholeVault ? null : this.offered;
    const isFirst = (r: NameReading): boolean => first !== null
      && r.changes.length === first.changes.length && r.changes.every((c, i) => c.to === first.changes[i].to);
    this.readings = first === null ? found : [first, ...found.filter((r) => !isFirst(r))];
    this.show(0);
  }

  private reading(): NameReading | null {
    return this.current < this.readings.length ? this.readings[this.current] : null;
  }

  private show(index: number): void {
    this.current = index;
    this.rows = this.plugin.pathsFor(this.place(), this.reading()?.changes ?? []);
    this.left.clear();
    this.draw();
  }

  private draw(): void {
    const el = this.contentEl;
    el.empty();
    this.apply = null;

    const example = el.createDiv({ cls: 'text-format-rename-example' });
    example.createDiv({ text: t('rename.youDid'), cls: 'text-format-rename-label' });
    for (const change of this.renamed) this.pair(example, change);

    new Setting(el).setName(t('rename.scope')).addDropdown((dd) => dd
      .addOption('folder', t('rename.thisFolder'))
      .addOption('vault', t('rename.wholeVault'))
      .setValue(this.wholeVault ? 'vault' : 'folder')
      .onChange((value) => {
        this.wholeVault = value === 'vault';
        this.read();
      }));

    if (this.rows.length === 0) {
      el.createEl('p', { text: t('rename.none'), cls: 'text-format-batch-note' });
      return;
    }

    const list = el.createDiv({ cls: 'text-format-batch-list text-format-rename-list' });
    for (const change of this.rows) {
      const row = list.createEl('label', { cls: 'text-format-rename-row' });
      const box = row.createEl('input', { type: 'checkbox' });
      box.checked = true;
      box.addEventListener('change', () => {
        if (box.checked) this.left.delete(change.from);
        else this.left.add(change.from);
        this.count();
      });
      const { folder, basename } = splitPath(change.from);
      const names = this.pair(row, { from: basename, to: splitPath(change.to).basename });
      if (this.wholeVault && folder !== '') names.createDiv({ text: folder.slice(0, -1), cls: 'text-format-rename-folder' });
    }

    if (this.readings.length > 1) {
      new Setting(el)
        .setDesc(t('rename.reading', { number: this.current + 1, count: this.readings.length }))
        .addButton((b) => b
          .setButtonText(t('rename.otherReading'))
          .onClick(() => this.show((this.current + 1) % this.readings.length)));
    }
    const always = (this.app.vault as unknown as { getConfig?: (key: string) => unknown }).getConfig?.('alwaysUpdateLinks') === true;
    new Setting(el)
      .setDesc(always ? t('rename.linksUpdated') : t('rename.linksAsk'))
      .addButton((b) => {
        this.apply = b.setCta().onClick(() => {
          const chosen = this.rows.filter((c) => !this.left.has(c.from));
          this.close();
          void this.plugin.renameGroup(this.folder, chosen);
        });
      });
    this.count();
    // Enter does it, with the names in front of the reader.
    (this.apply as ButtonComponent | null)?.buttonEl.focus();
  }

  private pair(parent: HTMLElement, { from, to }: NameChange): HTMLElement {
    const names = parent.createDiv({ cls: 'text-format-rename-pair' });
    names.createSpan({ text: from, cls: 'text-format-rename-from' });
    names.createSpan({ text: '→', cls: 'text-format-rename-arrow' });
    names.createSpan({ text: to, cls: 'text-format-rename-to' });
    return names;
  }

  private count(): void {
    if (this.apply === null) return;
    const count = this.rows.length - this.left.size;
    this.apply.setButtonText(t('rename.apply', { count }));
    this.apply.buttonEl.disabled = count === 0;
  }
}

/** Every saved replacement in one list, for one hotkey that reaches all of them. */
class ReplacementPicker extends SuggestModal<SavedReplacement> {
  private plugin: TextFormatPlugin;
  private editor: Editor;

  constructor(plugin: TextFormatPlugin, editor: Editor) {
    super(plugin.app);
    this.plugin = plugin;
    this.editor = editor;
    this.setPlaceholder(t('modal.pickReplacement'));
  }

  getSuggestions(query: string): SavedReplacement[] {
    const wanted = query.toLowerCase().trim();
    return this.plugin.settings.replacements.filter((r) =>
      `${r.name} ${r.find}`.toLowerCase().includes(wanted));
  }

  renderSuggestion(replacement: SavedReplacement, el: HTMLElement): void {
    el.createDiv({ text: replacement.name.trim() === '' ? t('modal.noName') : replacement.name });
    el.createEl('small', {
      text: `${replacement.find} → ${replacement.replace}`,
      cls: 'text-format-preview',
    });
  }

  onChooseSuggestion(replacement: SavedReplacement): void {
    this.plugin.runSavedReplacement(this.editor, replacement.id);
  }
}

/**
 * Each setting's name and description, written once. The declarative
 * definitions below and the `display()` fallback both read from here, so the
 * two renderings cannot drift apart.
 */
const SETTING_TEXT: Record<Exclude<keyof TextFormatSettings, 'replacements' | 'proHintShown'>, { name: string; desc: string }> = {
  locale: { name: t('setting.locale.name'), desc: t('setting.locale.desc') },
  preserveAcronyms: { name: t('setting.preserveAcronyms.name'), desc: t('setting.preserveAcronyms.desc') },
  stopWords: { name: t('setting.stopWords.name'), desc: t('setting.stopWords.desc') },
  removeHyphenOnJoin: { name: t('setting.removeHyphenOnJoin.name'), desc: t('setting.removeHyphenOnJoin.desc') },
  caseTarget: { name: t('setting.caseTarget.name'), desc: t('setting.caseTarget.desc') },
  tidyInvisibles: { name: t('setting.tidyInvisibles.name'), desc: t('setting.tidyInvisibles.desc') },
  tidyLigatures: { name: t('setting.tidyLigatures.name'), desc: t('setting.tidyLigatures.desc') },
  tidyJoin: { name: t('setting.tidyJoin.name'), desc: t('setting.tidyJoin.desc') },
  tidySpaces: { name: t('setting.tidySpaces.name'), desc: t('setting.tidySpaces.desc') },
  tidyTrailing: { name: t('setting.tidyTrailing.name'), desc: t('setting.tidyTrailing.desc') },
  tidyBlank: { name: t('setting.tidyBlank.name'), desc: t('setting.tidyBlank.desc') },
  keepHardBreaks: { name: t('setting.keepHardBreaks.name'), desc: t('setting.keepHardBreaks.desc') },
  confirmTidy: { name: t('setting.confirmTidy.name'), desc: t('setting.confirmTidy.desc') },
  cleanOnPaste: { name: t('setting.cleanOnPaste.name'), desc: t('setting.cleanOnPaste.desc') },
  keepImageAltText: { name: t('setting.keepImageAltText.name'), desc: t('setting.keepImageAltText.desc') },
  editorMenu: { name: t('setting.editorMenu.name'), desc: t('setting.editorMenu.desc') },
  renameHints: { name: t('setting.renameHints.name'), desc: t('setting.renameHints.desc', { command: t('command.repeatRename') }) },
  exampleHints: { name: t('setting.exampleHints.name'), desc: t('setting.exampleHints.desc') },
  proHints: { name: t('setting.proHints.name'), desc: t('setting.proHints.desc') },
};

/** The Tidy settings that are plain on/off switches, in the order shown. */
const TIDY_TOGGLES = [
  'tidyInvisibles', 'tidyLigatures', 'tidyJoin', 'tidySpaces', 'tidyTrailing', 'tidyBlank',
  'keepHardBreaks', 'confirmTidy', 'cleanOnPaste',
] as const;

const REPLACEMENTS_DESC = t('replacements.desc');

class TextFormatSettingTab extends PluginSettingTab {
  private plugin: TextFormatPlugin;

  constructor(plugin: TextFormatPlugin) {
    super(plugin.app, plugin);
    this.plugin = plugin;
  }

  /**
   * The settings, described rather than drawn.
   *
   * Obsidian 1.13 and later renders this itself and, the reason for writing
   * it, indexes it so the settings turn up in the settings search. Older
   * versions know nothing about this method and fall back to `display()`.
   */
  getSettingDefinitions(): SettingDefinitionItem[] {
    return [
      {
        type: 'group',
        heading: t('heading.case'),
        items: [
          {
            ...SETTING_TEXT.locale,
            control: {
              type: 'dropdown',
              key: 'locale',
              options: LOCALES,
              defaultValue: DEFAULT_SETTINGS.locale,
            },
          },
          {
            ...SETTING_TEXT.preserveAcronyms,
            control: {
              type: 'toggle',
              key: 'preserveAcronyms',
              defaultValue: DEFAULT_SETTINGS.preserveAcronyms,
            },
          },
          {
            ...SETTING_TEXT.caseTarget,
            control: {
              type: 'dropdown',
              key: 'caseTarget',
              options: { line: t('option.wholeLine'), word: t('option.wordAtCaret') },
              defaultValue: DEFAULT_SETTINGS.caseTarget,
            },
          },
          {
            ...SETTING_TEXT.stopWords,
            control: {
              type: 'textarea',
              key: 'stopWords',
              placeholder: DEFAULT_STOP_WORDS.join(', '),
              // The list is a sentence's worth of text, not one word.
              rows: 4,
              defaultValue: DEFAULT_SETTINGS.stopWords,
            },
          },
        ],
      },
      {
        type: 'group',
        heading: t('heading.cleanup'),
        items: [
          {
            ...SETTING_TEXT.removeHyphenOnJoin,
            control: {
              type: 'toggle',
              key: 'removeHyphenOnJoin',
              defaultValue: DEFAULT_SETTINGS.removeHyphenOnJoin,
            },
          },
          {
            ...SETTING_TEXT.keepImageAltText,
            control: {
              type: 'toggle',
              key: 'keepImageAltText',
              defaultValue: DEFAULT_SETTINGS.keepImageAltText,
            },
          },
        ],
      },
      {
        type: 'group',
        heading: t('heading.tidy'),
        items: TIDY_TOGGLES.map((key) => ({
          ...SETTING_TEXT[key],
          control: { type: 'toggle', key, defaultValue: DEFAULT_SETTINGS[key] },
        })),
      },
      {
        type: 'group',
        heading: t('heading.replacements'),
        items: [
          {
            name: t('replacements.name'),
            desc: REPLACEMENTS_DESC,
            aliases: ['find', 'replace', 'regex', 'regular expression', 'substitute'],
            // The editor draws its own rows inside this one.
            render: (setting) => {
              this.renderReplacements(setting.settingEl);
            },
          },
        ],
      },
      {
        type: 'group',
        heading: t('heading.example'),
        items: [
          {
            ...SETTING_TEXT.exampleHints,
            control: { type: 'toggle', key: 'exampleHints', defaultValue: DEFAULT_SETTINGS.exampleHints },
          },
          {
            ...SETTING_TEXT.renameHints,
            control: { type: 'toggle', key: 'renameHints', defaultValue: DEFAULT_SETTINGS.renameHints },
          },
        ],
      },
      {
        type: 'group',
        heading: t('heading.menus'),
        items: [
          {
            ...SETTING_TEXT.editorMenu,
            control: { type: 'toggle', key: 'editorMenu', defaultValue: DEFAULT_SETTINGS.editorMenu },
          },
        ],
        },
        {
        ...SETTING_TEXT.proHints,
        control: { type: 'toggle', key: 'proHints', defaultValue: DEFAULT_SETTINGS.proHints },
      },
      ...(moreDefinitions() as SettingDefinitionItem[]),
    ];
  }

  /**
   * Persists a change made through a declarative control.
   *
   * The inherited version writes to `plugin.settings` too, but routing it
   * through `saveSettings()` keeps one path to disk for both renderings.
   */
  async setControlValue(key: string, value: unknown): Promise<void> {
    Object.assign(this.plugin.settings, { [key]: value });
    await this.plugin.saveSettings();
  }

  /**
   * The pre-1.13 rendering. Obsidian skips this entirely once
   * `getSettingDefinitions()` returns anything, so it is dead code on a
   * current app and only runs for users below the 1.13 line.
   */
  display(): void {
    const { containerEl } = this;
    const settings = this.plugin.settings;
    containerEl.empty();

    new Setting(containerEl).setName(t('heading.case')).setHeading();

    new Setting(containerEl)
      .setName(SETTING_TEXT.locale.name)
      .setDesc(SETTING_TEXT.locale.desc)
      .addDropdown((dropdown) => {
        for (const [value, label] of Object.entries(LOCALES)) dropdown.addOption(value, label);

        dropdown.setValue(settings.locale).onChange(async (value) => {
          settings.locale = value;
          await this.plugin.saveSettings();
        });
      });

    new Setting(containerEl)
      .setName(SETTING_TEXT.preserveAcronyms.name)
      .setDesc(SETTING_TEXT.preserveAcronyms.desc)
      .addToggle((toggle) => toggle
        .setValue(settings.preserveAcronyms)
        .onChange(async (value) => {
          settings.preserveAcronyms = value;
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName(SETTING_TEXT.caseTarget.name)
      .setDesc(SETTING_TEXT.caseTarget.desc)
      .addDropdown((dropdown) => dropdown
        .addOption('line', t('option.wholeLine'))
        .addOption('word', t('option.wordAtCaret'))
        .setValue(settings.caseTarget)
        .onChange(async (value) => {
          settings.caseTarget = value === 'word' ? 'word' : 'line';
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName(SETTING_TEXT.stopWords.name)
      .setDesc(SETTING_TEXT.stopWords.desc)
      .addTextArea((text) => {
        text.inputEl.addClass('text-format-stop-words');

        text
          .setPlaceholder(DEFAULT_STOP_WORDS.join(', '))
          .setValue(settings.stopWords)
          .onChange(async (value) => {
            settings.stopWords = value;
            await this.plugin.saveSettings();
          });
      });

    new Setting(containerEl).setName(t('heading.cleanup')).setHeading();

    new Setting(containerEl)
      .setName(SETTING_TEXT.removeHyphenOnJoin.name)
      .setDesc(SETTING_TEXT.removeHyphenOnJoin.desc)
      .addToggle((toggle) => toggle
        .setValue(settings.removeHyphenOnJoin)
        .onChange(async (value) => {
          settings.removeHyphenOnJoin = value;
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName(SETTING_TEXT.keepImageAltText.name)
      .setDesc(SETTING_TEXT.keepImageAltText.desc)
      .addToggle((toggle) => toggle
        .setValue(settings.keepImageAltText)
        .onChange(async (value) => {
          settings.keepImageAltText = value;
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl).setName(t('heading.tidy')).setHeading();

    for (const key of TIDY_TOGGLES) {
      new Setting(containerEl)
        .setName(SETTING_TEXT[key].name)
        .setDesc(SETTING_TEXT[key].desc)
        .addToggle((toggle) => toggle
          .setValue(settings[key])
          .onChange(async (value) => {
            settings[key] = value;
            await this.plugin.saveSettings();
          }));
    }

    new Setting(containerEl).setName(t('heading.replacements')).setHeading();
    this.renderReplacements(containerEl.createDiv());

    new Setting(containerEl).setName(t('heading.example')).setHeading();

    new Setting(containerEl)
      .setName(SETTING_TEXT.exampleHints.name)
      .setDesc(SETTING_TEXT.exampleHints.desc)
      .addToggle((toggle) => toggle
        .setValue(settings.exampleHints)
        .onChange(async (value) => {
          settings.exampleHints = value;
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName(SETTING_TEXT.renameHints.name)
      .setDesc(SETTING_TEXT.renameHints.desc)
      .addToggle((toggle) => toggle
        .setValue(settings.renameHints)
        .onChange(async (value) => {
          settings.renameHints = value;
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl).setName(t('heading.menus')).setHeading();
    new Setting(containerEl)
      .setName(SETTING_TEXT.editorMenu.name)
      .setDesc(SETTING_TEXT.editorMenu.desc)
      .addToggle((toggle) => toggle
        .setValue(settings.editorMenu)
        .onChange(async (value) => {
          settings.editorMenu = value;
          await this.plugin.saveSettings();
        }));

    new Setting(containerEl)
      .setName(SETTING_TEXT.proHints.name)
      .setDesc(SETTING_TEXT.proHints.desc)
      .addToggle((toggle) => toggle
        .setValue(settings.proHints)
        .onChange(async (value) => {
          settings.proHints = value;
          await this.plugin.saveSettings();
        }));

    renderMore(this.containerEl, (el) => new Setting(el));
  }

  /**
   * The list editor for saved replacements, drawn into `host`. Both the
   * declarative settings and the older `display()` use it, and it redraws
   * itself after adding or deleting a row.
   */
  private renderReplacements(host: HTMLElement): void {
    host.empty();
    host.addClass('text-format-replacements');
    const plugin = this.plugin;
    const redraw = (): void => this.renderReplacements(host);

    host.createEl('p', { text: REPLACEMENTS_DESC, cls: 'setting-item-description' });

    for (const replacement of plugin.settings.replacements) {
      const card = host.createDiv({ cls: 'text-format-replacement' });
      const error = card.createDiv({ cls: 'text-format-replacement-error' });
      const showError = (): void => {
        const problem = replacement.find === '' ? null : replacementError(replacement);
        error.setText(problem ?? '');
        error.toggleClass('is-hidden', problem === null);
      };

      new Setting(card)
        .setName(t('replacements.nameField'))
        .setDesc(t('replacements.nameDesc'))
        .addText((text) => text
          .setPlaceholder(t('replacements.namePlaceholder'))
          .setValue(replacement.name)
          .onChange(async (value) => {
            replacement.name = value;
            await plugin.saveSettings();
            plugin.syncReplacementCommands();
          }))
        .addExtraButton((button) => button
          .setIcon('trash-2')
          .then((b) => b.extraSettingsEl.setAttribute('aria-label', t('replacements.delete')))
          .onClick(async () => {
            plugin.settings.replacements = plugin.settings.replacements.filter((r) => r.id !== replacement.id);
            await plugin.saveSettings();
            plugin.syncReplacementCommands();
            redraw();
          }));

      new Setting(card)
        .setName(t('replacements.find'))
        .addText((text) => text
          .setValue(replacement.find)
          .onChange(async (value) => {
            replacement.find = value;
            await plugin.saveSettings();
            showError();
          }));

      new Setting(card)
        .setName(t('replacements.replaceWith'))
        .setDesc(t('replacements.replaceWithDesc'))
        .addText((text) => text
          .setValue(replacement.replace)
          .onChange(async (value) => {
            replacement.replace = value;
            await plugin.saveSettings();
          }));

      new Setting(card)
        .setName(t('replacements.regex'))
        .addToggle((toggle) => toggle
          .setValue(replacement.regex)
          .onChange(async (value) => {
            replacement.regex = value;
            await plugin.saveSettings();
            showError();
          }));

      new Setting(card)
        .setName(t('replacements.matchCase'))
        .addToggle((toggle) => toggle
          .setValue(replacement.matchCase)
          .onChange(async (value) => {
            replacement.matchCase = value;
            await plugin.saveSettings();
          }));

      showError();
    }

    new Setting(host)
      .addButton((button) => button
        .setButtonText(t('replacements.add'))
        .setCta()
        .onClick(async () => {
          plugin.settings.replacements.push({
            id: newReplacementId(plugin.settings.replacements),
            name: '',
            find: '',
            replace: '',
            regex: false,
            matchCase: false,
          });
          await plugin.saveSettings();
          redraw();
        }));
  }
}
