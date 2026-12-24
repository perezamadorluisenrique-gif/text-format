/**
 * Remembers what a line said before the user touched it, and the last few
 * lines they finished correcting. Only text: it never changes anything.
 */
import { type ChangeSet, type EditorState, StateEffect, StateField, type Text, Transaction } from '@codemirror/state';

import type { Example } from './guards.ts';

/** An edit made by this feature itself: nothing to learn from it. */
export const applied = StateEffect.define();

interface Edited {
  /** Where the line starts, in the document as it is now. */
  pos: number;
  before: string;
  after: string;
}

export interface Watch {
  /** The line being edited, with its text from before. */
  open: { pos: number; before: string } | null;
  /** Lines edited and left, oldest first. */
  done: Edited[];
}

const NONE: Watch = { open: null, done: [] };
const KEEP = 4;

/**
 * A table row without its padding. Obsidian lines up the bars of the whole
 * table while one cell is being edited, and that is not a correction.
 */
const bare = (text: string): string => (text.includes('|')
  ? text.split('|').map((cell) => cell.trim().replace(/^(:?)-+(:?)$/, '$1-$2')).join('|')
  : text);

/** What the line said at first: a line edited in two goes is one correction. */
const firstText = (watch: Watch, open: { pos: number; before: string }): string =>
  watch.done.find((e) => e.pos === open.pos && bare(e.after) === bare(open.before))?.before ?? open.before;

/** Text moves from `open` to `done` when the caret goes to another line. */
function settle(watch: Watch, doc: Text): Watch {
  const { open } = watch;
  if (!open) return watch;
  const line = doc.lineAt(Math.min(open.pos, doc.length));
  if (line.from !== open.pos || bare(line.text) === bare(open.before)) return { open: null, done: watch.done };
  const before = firstText(watch, open);
  const done = watch.done.filter((e) => e.pos !== open.pos);
  if (bare(line.text) === bare(before) || line.text.trim() === '' || before.trim() === '') return { open: null, done };
  return { open: null, done: [...done, { pos: open.pos, before, after: line.text }].slice(-KEEP) };
}

/** Rows realigned at once are compared one by one up to this many. */
const MAX_ROWS = 2000;

/** The start of the one line that says something else now; `none` if only padding moved, `many` if several lines did. */
function touched(changes: ChangeSet, old: Text, doc: Text): number | 'none' | 'many' {
  const lines = new Set<number>();
  let single = true;
  let padding = old.lines === doc.lines;
  changes.iterChanges((fromA, toA, fromB, _toB, inserted) => {
    const first = old.lineAt(fromA);
    const last = old.lineAt(toA);
    if (last.number !== first.number || inserted.lines > 1) single = false;
    if (doc.lineAt(fromB).number !== first.number || inserted.lines !== last.number - first.number + 1) padding = false;
    if (last.number - first.number + lines.size > MAX_ROWS) padding = false;
    if (padding) for (let n = first.number; n <= last.number; n++) lines.add(n);
    else lines.add(first.number);
  });
  if (single && lines.size === 1) return old.line([...lines][0]).from;
  if (!padding) return 'many';
  if (![...lines].every((n) => old.line(n).text.includes('|'))) return 'many';
  const changed = [...lines].filter((n) => bare(old.line(n).text) !== bare(doc.line(n).text));
  return changed.length === 0 ? 'none' : changed.length === 1 ? old.line(changed[0]).from : 'many';
}

/** Whether the user wrote something: not another plugin, and not a table lining up its bars. */
export const typed = (tr: Transaction): boolean =>
  tr.docChanged && tr.annotation(Transaction.userEvent) !== undefined && touched(tr.changes, tr.startState.doc, tr.state.doc) !== 'none';

function next(watch: Watch, tr: Transaction): Watch {
  // `set` is Obsidian putting in the text of a file that changed outside: a sync, or another app.
  if (tr.effects.some((e) => e.is(applied)) || tr.isUserEvent('set') || tr.isUserEvent('undo') || tr.isUserEvent('redo')) return NONE;
  const { doc } = tr.state;
  let now = watch;
  if (tr.docChanged) {
    const old = tr.startState.doc;
    let at = touched(tr.changes, old, doc);
    // A plugin that keeps a date up to date somewhere else in the note is not the user.
    if (typeof at === 'number' && tr.annotation(Transaction.userEvent) === undefined) {
      const { head } = tr.startState.selection.main;
      if (head < at || head > old.lineAt(at).to) at = 'none';
    }
    if (at === 'many') now = settle(now, old);
    else if (at !== 'none' && now.open?.pos !== at) now = { ...settle(now, old), open: { pos: at, before: old.lineAt(at).text } };
    if (now === NONE) return now;
    // With as many lines as before, a line is where it was, even if all of the table was written again.
    const move = (pos: number): number => (doc.lines === old.lines
      ? doc.line(old.lineAt(Math.min(pos, old.length)).number).from
      : tr.changes.mapPos(pos, 1));
    now = {
      open: now.open && { ...now.open, pos: move(now.open.pos) },
      done: now.done.map((e) => ({ ...e, pos: move(e.pos) })),
    };
  }
  if (now.open && (tr.docChanged || tr.selection)) {
    const line = doc.lineAt(Math.min(now.open.pos, doc.length));
    const { head } = tr.state.selection.main;
    if (head < line.from || head > line.to) now = settle(now, doc);
  }
  return now;
}

export const watchField = StateField.define<Watch>({
  create: () => NONE,
  update: (watch, tr) => next(watch, tr),
});

/**
 * The corrections still standing, oldest first; the one being made is last.
 * A line that says something else by now is left out.
 */
export function examplesIn(state: EditorState): Example[] {
  const watch = state.field(watchField, false);
  if (!watch) return [];
  const { doc } = state;
  const out: Example[] = [];
  for (const e of watch.done) {
    const line = doc.lineAt(Math.min(e.pos, doc.length));
    if (line.from === e.pos && bare(line.text) === bare(e.after) && watch.open?.pos !== e.pos) out.push({ line: line.number - 1, before: e.before, after: e.after });
  }
  if (watch.open) {
    const line = doc.lineAt(Math.min(watch.open.pos, doc.length));
    const first = firstText(watch, watch.open);
    if (bare(line.text) !== bare(first) && line.text.trim() !== '' && first.trim() !== '') out.push({ line: line.number - 1, before: first, after: line.text });
  }
  return out;
}
