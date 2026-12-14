/**
 * "Tidy many notes": the Tidy note steps chosen in settings, run over a
 * folder or the whole vault, with a preview and one undo.
 *
 * Everything here is pure (no `obsidian`), so it is tested under plain Node.
 * Each note goes through `tidy`, the same steps as "Tidy note", which keeps
 * code, maths, tables and links as they are. The front matter is cut off
 * first and put back byte for byte, because property keys and values are
 * data. Line endings are kept: a CRLF note stays CRLF.
 */

import { frontmatterLineCount } from './segments.ts';
import { tidy } from './tidy.ts';
import type { TidyOptions } from './tidy.ts';

export interface LineChange {
  line: number;
  /** The old line, or null when the line is new. */
  before: string | null;
  /** The new line, or null when the line was removed. */
  after: string | null;
}

export interface NotePlan {
  path: string;
  original: string;
  result: string;
  lines: LineChange[];
}

/**
 * What tidying would do to one note, or null when nothing changes. The
 * steps can remove or join lines, so the preview pairs lines by position
 * from the top and from the bottom and shows what lies between as changed.
 */
export function planNote(path: string, text: string, options: TidyOptions): NotePlan | null {
  const crlf = text.includes('\r\n') && !/[^\r]\n/.test(text);
  const lines = text.split('\n');
  const fm = frontmatterLineCount((i) => lines[i]);
  const head = lines.slice(0, fm).join('\n') + (fm > 0 ? '\n' : '');
  const body = lines.slice(fm).join('\n');
  let tidied = tidy(body, options).text;
  if (crlf) tidied = tidied.replace(/\n/g, '\r\n');
  // A CRLF note's front matter keeps its own endings (it is not rewritten).
  const result = head + tidied;
  if (result === text) return null;
  return { path, original: text, result, lines: changedLines(text, result) };
}

/** Longest region (in lines, each side) compared exactly; a bigger one is shown as one block. */
const MAX_REGION = 600;

/** The lines that differ: the common top and bottom are cut away, then a line diff of what is left. */
export function changedLines(before: string, after: string): LineChange[] {
  const a = before.replace(/\r/g, '').split('\n');
  const b = after.replace(/\r/g, '').split('\n');
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const x = a.slice(start, endA);
  const y = b.slice(start, endB);
  const out: LineChange[] = [];
  if (x.length > MAX_REGION || y.length > MAX_REGION) {
    for (let i = 0; i < Math.max(x.length, y.length); i++) {
      out.push({ line: start + i + 1, before: x[i] ?? null, after: y[i] ?? null });
    }
    return out;
  }
  // Longest common subsequence, then walk it: lines only in x are removed, only in y are added.
  const w = y.length + 1;
  const table = new Uint16Array((x.length + 1) * w);
  for (let i = x.length - 1; i >= 0; i--) {
    for (let j = y.length - 1; j >= 0; j--) {
      table[i * w + j] = x[i] === y[j] ? table[(i + 1) * w + j + 1] + 1 : Math.max(table[(i + 1) * w + j], table[i * w + j + 1]);
    }
  }
  let i = 0;
  let j = 0;
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) {
      i++;
      j++;
    } else if (j < y.length && (i === x.length || table[i * w + j + 1] > table[(i + 1) * w + j])) {
      out.push({ line: start + j + 1, before: null, after: y[j] });
      j++;
    } else {
      out.push({ line: start + i + 1, before: x[i], after: null });
      i++;
    }
  }
  return out;
}

/** A short fingerprint of a text (FNV-1a plus its length), enough to tell "unchanged since" from "edited". */
export function fingerprint(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return `${(h >>> 0).toString(16)}:${text.length}`;
}

/** What undo needs of one note: the text before, and the fingerprint of what we wrote. */
export interface UndoEntry {
  path: string;
  before: string;
  after: string;
}

export interface UndoBatch {
  time: number;
  entries: UndoEntry[];
}

/** Above this many characters of "before" text the batch is applied but cannot be undone, and the user is told first. */
export const MAX_UNDO_CHARS = 40_000_000;

export function undoSize(plans: readonly NotePlan[]): number {
  return plans.reduce((sum, p) => sum + p.original.length, 0);
}

export function toUndoBatch(plans: readonly NotePlan[], time: number): UndoBatch {
  return { time, entries: plans.map((p) => ({ path: p.path, before: p.original, after: fingerprint(p.result) })) };
}

/** The saved batch, whatever shape the file has (missing, old or edited by hand). */
export function parseUndo(raw: unknown): UndoBatch | null {
  if (!raw || typeof raw !== 'object') return null;
  const { time, entries } = raw as { time?: unknown; entries?: unknown };
  if (typeof time !== 'number' || !Array.isArray(entries)) return null;
  const clean: UndoEntry[] = [];
  for (const item of entries as unknown[]) {
    if (!item || typeof item !== 'object') continue;
    const e = item as Partial<Record<keyof UndoEntry, unknown>>;
    if (typeof e.path === 'string' && typeof e.before === 'string' && typeof e.after === 'string') {
      clean.push({ path: e.path, before: e.before, after: e.after });
    }
  }
  return clean.length > 0 ? { time, entries: clean } : null;
}

/** The text to write back for one note, or null when it was edited since (never overwritten). */
export function restoreText(current: string, entry: UndoEntry): string | null {
  return fingerprint(current) === entry.after ? entry.before : null;
}
