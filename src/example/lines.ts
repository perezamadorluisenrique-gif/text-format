/**
 * What kind of line each line of a note is, and how a line splits into its
 * marker (`- [ ] `, `## `) and its text. A rule learned on one line is only
 * offered to lines of the same kind.
 */
import { blockTracker, frontmatterLineCount } from '../segments.ts';

export type LineKind =
  | 'blank' | 'text' | 'bullet' | 'number' | 'task' | 'heading' | 'quote' | 'table'
  | 'property' | 'code' | 'fixed';

export interface NoteLine {
  kind: LineKind;
  /** Everything up to the text: indent, quote marks, bullet, checkbox, hashes. */
  prefix: string;
  /** The text itself. For a table row, its cells joined by `CELL`. */
  body: string;
  /** Lines that belong together: same kind, same level, same section or table. */
  group: string;
}

/** Stands between two cells of a table row; never typed by anyone. */
export const CELL = '\u001f';

const PREFIX = /^([ \t]*(?:>[ \t]?)*[ \t]*)(?:([-*+])([ \t]+)(?:\[(.)\]([ \t]+))?|(\d{1,9}[.)])([ \t]+)(?:\[(.)\]([ \t]+))?|(#{1,6})([ \t]+))?/u;

export interface Split {
  kind: LineKind;
  prefix: string;
  body: string;
}

export function splitLine(line: string): Split {
  const match = PREFIX.exec(line);
  const prefix = match?.[0] ?? '';
  const body = line.slice(prefix.length);
  if (line.trim() === '') return { kind: 'blank', prefix: '', body: line };
  if (match?.[4] !== undefined || match?.[8] !== undefined) return { kind: 'task', prefix, body };
  if (match?.[2] !== undefined) return { kind: 'bullet', prefix, body };
  if (match?.[6] !== undefined) return { kind: 'number', prefix, body };
  if (match?.[10] !== undefined) return { kind: 'heading', prefix, body };
  return { kind: prefix.includes('>') ? 'quote' : 'text', prefix, body };
}

// --- Tables ----------------------------------------------------------------

export interface Cell {
  /** The cell's text, trimmed, and where that text sits in the row. */
  text: string;
  from: number;
  to: number;
  /** From one bar to the next, spaces included. */
  room: { from: number; to: number };
}

const DIVIDER = /^[ \t]*(?:>[ \t]?)*\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/;

/** The cells of a row, honouring `\|` and pipes inside inline code. */
export function cells(row: string): Cell[] {
  const out: Cell[] = [];
  const lead = /^[ \t]*(?:>[ \t]?)*\|?/.exec(row)?.[0].length ?? 0;
  let start = lead;
  let code = false;
  const push = (end: number): void => {
    const raw = row.slice(start, end);
    const text = raw.trim();
    const from = text === '' ? start + Math.min(1, raw.length) : start + raw.indexOf(text);
    out.push({ text, from, to: from + text.length, room: { from: start, to: end } });
  };
  for (let i = lead; i < row.length; i++) {
    if (row[i] === '\\') i++;
    else if (row[i] === '`') code = !code && row.indexOf('`', i + 1) !== -1;
    else if (row[i] === '|' && !code) {
      push(i);
      start = i + 1;
    }
  }
  if (row.slice(start).trim() !== '') push(row.length);
  return out;
}

export function isDivider(line: string): boolean {
  return line.includes('-') && line.includes('|') && DIVIDER.test(line);
}

export const rowBody = (row: string): string => cells(row).map((cell) => cell.text).join(CELL);

// --- The whole note --------------------------------------------------------

export function readNote(lines: readonly string[]): NoteLine[] {
  const inBlock = blockTracker();
  const front = frontmatterLineCount((i) => lines[i]);
  const out: NoteLine[] = [];
  let section = 0;
  let comment = false;
  let table = 0;
  let inList = false;
  let indented = false;

  lines.forEach((line, i) => {
    const fixed = (kind: LineKind): NoteLine => ({ kind, prefix: '', body: line, group: kind });
    if (i < front) {
      out.push(fixed(line.trim() === '---' || line.trim() === '...' ? 'fixed' : 'property'));
      return;
    }
    if (inBlock(line)) {
      out.push(fixed('code'));
      return;
    }
    const marks = line.split('%%').length - 1;
    const wasComment = comment;
    if (marks % 2 === 1) comment = !comment;
    if (wasComment || (comment && line.trim().startsWith('%%'))) {
      out.push(fixed('fixed'));
      return;
    }

    if (table > 0 && line.includes('|') && line.trim() !== '') {
      out.push(isDivider(line)
        ? fixed('fixed')
        : { kind: 'table', prefix: '', body: rowBody(line), group: `table ${table}` });
      return;
    }
    table = 0;
    if (line.includes('|') && lines[i + 1] !== undefined && isDivider(lines[i + 1])) {
      // The header row names the columns: it is never one of the rows.
      table = i + 1;
      out.push(fixed('fixed'));
      return;
    }

    // Four spaces after a blank line are code too, unless the line belongs to an item of a list.
    const above = lines[i - 1];
    if (/^(?: {4}|\t)/.test(line) && !inList && (above === undefined || above.trim() === '' || indented)) {
      out.push(fixed('code'));
      indented = true;
      return;
    }
    if (line.trim() !== '') {
      indented = false;
      if (!/^\s/.test(line)) inList = /^(?:[-*+]|\d{1,9}[.)])\s/.test(line);
    }

    const split = splitLine(line);
    if (split.kind === 'heading') section = i;
    const level = split.prefix.replace(/\d+/g, '0').replace(/\[.\]/, '[ ]');
    out.push({
      ...split,
      group: split.kind === 'heading' ? `heading ${split.prefix.trim()}` : `${split.kind} ${level} ${section}`,
    });
  });
  return out;
}
