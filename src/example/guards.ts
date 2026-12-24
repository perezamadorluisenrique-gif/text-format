/**
 * What a change to another line has to respect, however well it fits the
 * correction it was learned from. A rule is a guess, and these are the ways a
 * guess can do harm: a word lost, a day that does not exist, a link that leads
 * nowhere, a property that is no longer one.
 */
import type { NoteLine } from './lines.ts';

export interface Example {
  /** Line number, from 0. */
  line: number;
  before: string;
  after: string;
}

/** Stretches of a line that are one thing: a rule never works on part of one unless it was learned inside one. */
const SPANS = /(`+)[^`]+\1|\$[^$\n]+\$|!?\[\[[^\]\n]*\]\]|\]\([^)\s]*\)|<[^<>\n]+>|https?:\/\/[^\s)\]]+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+|#[\p{L}\p{N}_/-]+|\^[\w-]+$/gu;

export interface Span {
  from: number;
  to: number;
  type: string;
}

export function spansOf(body: string): Span[] {
  const out: Span[] = [];
  if (!/[`$[\]<@#^:]/.test(body)) return out;
  SPANS.lastIndex = 0;
  for (let m = SPANS.exec(body); m; m = SPANS.exec(body)) {
    const c = m[0];
    const type = c[0] === '`' ? 'code' : c[0] === '$' ? 'math' : c.startsWith(']') ? 'target' : c[0] === '<' ? 'html' :
      c.startsWith('http') ? 'url' : c[0] === '#' ? 'tag' : c[0] === '^' ? 'id' : c.includes('[[') ? 'link' : 'mail';
    out.push({ from: m.index, to: m.index + c.length, type });
  }
  return out;
}

const times = (text: string, part: string): number => text.split(part).length;

/** Whether a link, an address or code comes out with other capitals: it would lead nowhere. */
function recastsSpans(before: string, after: string): boolean {
  const [old, fresh] = [before.toLowerCase(), after.toLowerCase()];
  return spansOf(before).some(({ from, to, type }) => {
    if (type === 'math' || type === 'html') return false;
    const text = before.slice(from, to);
    return times(after, text) < times(before, text) && times(fresh, old.slice(from, to)) >= times(old, old.slice(from, to));
  });
}

// --- Words and figures -----------------------------------------------------

/** Whether some letter of the line is gone. */
export const losesWords = (before: string, after: string): boolean => loses(before, after, /\p{L}/gu);

/** Whether some digit is gone. Zeros do not count: 2024-03-02 has two that 3/2/2024 has not. */
const losesFigures = (before: string, after: string): boolean => loses(before, after, /[1-9]/g);

function loses(before: string, after: string, signs: RegExp): boolean {
  // Through capitals first, so that ß and SS are the same.
  const plain = (text: string): string => text.toUpperCase().toLowerCase();
  const left = new Map<string, number>();
  for (const char of plain(after)) left.set(char, (left.get(char) ?? 0) + 1);
  for (const [letter] of plain(before).matchAll(signs)) {
    const count = left.get(letter) ?? 0;
    if (count === 0) return true;
    left.set(letter, count - 1);
  }
  return false;
}

// --- Dates -----------------------------------------------------------------

// The character before is part of the match on purpose: iPhones before iOS 16.4 cannot read a lookbehind,
// and there one is enough to keep the whole plugin from loading.
const YEAR_FIRST = /(?:^|[^\d./-])(?:19|20)\d\d([-/.])(\d{1,2})\1(\d{1,2})(?![\d./-]*\d)/g;
const YEAR_LAST = /(?:^|[^\d./-])(\d{1,2})([-/.])(\d{1,2})\2(?:19|20)\d\d(?![\d./-]*\d)/g;

/** A time with its half of the day: `2:15 PM`, and `14:15 PM`, which no clock tells. */
const HALF_DAY = /(?:^|\D)(\d{1,2})(?::\d\d){1,2}\s?[ap]\.?m\b/gi;

/** How many dates and times in the text are on no calendar and no clock: a month 21, a day 0. */
function impossibleDates(text: string): number {
  let count = 0;
  const outside = (n: number, most: number): boolean => n < 1 || n > most;
  for (const m of text.matchAll(HALF_DAY)) if (outside(Number(m[1]), 12)) count++;
  for (const m of text.matchAll(YEAR_FIRST)) if (outside(Number(m[2]), 12) || outside(Number(m[3]), 31)) count++;
  for (const m of text.matchAll(YEAR_LAST)) {
    const [a, b] = [Number(m[1]), Number(m[3])];
    if (outside(Math.min(a, b), 12) || outside(Math.max(a, b), 31)) count++;
  }
  return count;
}

// --- Links -----------------------------------------------------------------

const LINKS = /!?\[\[[^\]\n]*\]\]|\]\([^)\n]*\)/g;

/** `[[x|x]]`, `![[x]]`, `](web)`: what kind of link it is, whatever it says. */
function linkShape(link: string): string {
  if (!link.startsWith('](')) return link.replace(/[^[\]|#^!]+/g, 'x');
  if (/^\]\(\s*[a-z]+:/i.test(link)) return '](web)';
  return /\s/.test(link) ? '](words)' : '](file)';
}

/** The shapes of the links that are in one text and not, as they are, in the other. */
function newLinks(from: string, to: string): string[] {
  return (to.match(LINKS) ?? []).filter((link) => times(to, link) > times(from, link)).map(linkShape);
}

/** Only links like the one that was corrected are touched, and what they become is like what that one became. */
function safeLinks(before: string, after: string, examples: readonly Example[]): boolean {
  if (!/\]\(|\[\[/.test(before + after)) return true;
  const touched = new Set(examples.flatMap((e) => newLinks(e.after, e.before)));
  const made = new Set(examples.flatMap((e) => newLinks(e.before, e.after)));
  return newLinks(after, before).every((shape) => touched.has(shape)) && newLinks(before, after).every((shape) => made.has(shape));
}

// --- The end of the line ---------------------------------------------------

const BLOCK_ID = /\s\^[\w-]+\s*$/;
/** What the Tasks plugin reads, from the end of the line. */
const TASK_FIELDS = /\s*(?:📅|⏳|🛫|✅|➕|❌|🔁|⏫|🔼|🔽|🔺|⏬|🆔|⛔|🏁).*$/u;

/** A block id means something only at the end of the line, and the fields of a task only after its text. */
function keepsTail(before: string, after: string, last: Example): boolean {
  const id = BLOCK_ID.exec(before)?.[0].trimEnd();
  if (id && !(BLOCK_ID.test(last.before) && !BLOCK_ID.test(last.after)) && !after.trimEnd().endsWith(id)) return false;
  const fields = TASK_FIELDS.exec(before)?.[0].trimEnd();
  if (!fields || TASK_FIELDS.test(last.before)) return true;
  const at = after.lastIndexOf(fields.trimStart());
  return at !== -1 && (after.slice(at + fields.trimStart().length).trim() === '' || TASK_FIELDS.exec(after.slice(at + fields.trimStart().length))?.index === 0);
}

// --- Properties ------------------------------------------------------------

const PROPERTY = /^\s*(?:- +|[^\s:#][^:]*:(?: +|$))?/;
const isText = (value: string): boolean => !/^(?:[\d.,:/TZ+-]+|true|false|yes|no|on|off|null|~|)$/i.test(value.trim());

/**
 * Whether a property still says something of the same kind: `title: "A: b"`
 * needs its quotes, and a date is not a name to put between brackets.
 */
function safeProperty(before: string, after: string, example: Example): boolean {
  const value = (line: string): string => line.replace(PROPERTY, '').trim();
  const [old, fresh, model] = [value(before), value(after), value(example.before)];
  if (isText(old) !== isText(model)) return false;
  // A list or a map is not a text with brackets.
  if (/^[[{]/.test(old) !== /^[[{]/.test(model)) return false;
  if (/^(["']).*\1$/.test(fresh)) return !fresh.slice(1, -1).includes(fresh[0]);
  if (/^["']/.test(old) && !isText(fresh)) return false;
  return !/^[[\]{}>|*&!%#`@,?"']|: |:$| #/.test(fresh) || (old === fresh);
}

// --- All together ----------------------------------------------------------

/**
 * `wrong`: the rule itself is a misreading, and no line of it can be trusted.
 * `skip`: it makes sense elsewhere, but not on this line.
 */
export type Verdict = 'fine' | 'skip' | 'wrong';

/** The judge of one correction. `tellsTime`: 15:00 becomes 3:00 PM without losing anything. */
export function judge(examples: readonly Example[], home: NoteLine): (before: string, after: string, tellsTime: boolean, inside: boolean) => Verdict {
  const last = examples[examples.length - 1];
  // A correction that took no word away never takes one from another line.
  const keepsWords = !examples.some((e) => losesWords(e.before, e.after));
  // Nor a figure: in 12/12/2024 nothing tells the day from the month, and the day written twice looks the same.
  const keepsFigures = !examples.some((e) => losesFigures(e.before, e.after));
  const keepsDates = !examples.some((e) => impossibleDates(e.after) > impossibleDates(e.before));
  return (before, after, tellsTime, inside) => {
    if (keepsWords && losesWords(before, after)) return 'wrong';
    if (keepsFigures && !tellsTime && losesFigures(before, after)) return 'wrong';
    if (keepsDates && impossibleDates(after) > impossibleDates(before)) return 'wrong';
    if (!inside && recastsSpans(before, after)) return 'skip';
    if (!safeLinks(before, after, examples) || !keepsTail(before, after, last)) return 'skip';
    if (home.kind === 'property' && !safeProperty(before, after, last)) return 'skip';
    return 'fine';
  };
}
