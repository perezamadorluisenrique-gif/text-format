/**
 * Whether a correction is worth a small label nobody asked for. Most of what
 * people correct is about one line only: another day for a task, another name,
 * an item struck out. A label there is noise, so it is kept for a new way of
 * writing the same thing. The command offers the rest.
 */
import type { LineKind } from './lines.ts';

export interface Evidence {
  examples: number;
  changes: number;
  /** How much of its own list the rule reaches, 0 to 1. */
  coverage: number;
  kind: LineKind;
  /** Letters and digits that came from nowhere in the line. */
  typed: number;
  /** The rule is about that very text, not about any text in its place. */
  literal: boolean;
  structural: boolean;
  marker: boolean;
  /** The change is a value written another way: a date, a price, a time. */
  value: boolean;
  /** Marks, order or capitals changed; every word is still there. */
  reshapes: boolean;
  /** A space between a number and its unit. */
  unit: boolean;
  /** A figure was typed or lost: another time, another price, not another way of writing it. */
  figure: boolean;
  /** Thousands separators were added to a plain number. */
  grouped: boolean;
  /** What went away, and the text before and after, without the marker or the other cells. */
  gone: string;
  came: string;
  before: string;
  after: string;
  /** No line it would change is far longer than the corrected one: a list, not prose around it. */
  alike: boolean;
  /** Words went away and none came. */
  drops: boolean;
}

const words = (text: string): string[] => text.match(/[\p{L}\p{M}'’]+/gu) ?? [];
const figures = (text: string): string[] => Array.from(text.matchAll(/\d+/g), ([n]) => n.replace(/^0+(?=\d)/, ''));
const skeleton = (text: string): string => text.replace(/[\p{L}\p{M}'’]+/gu, 'w').replace(/\d+/g, '0');

/** The same marks around other facts, or the same facts in another order: Monday to Friday, 2024-03-12 to 2024-12-03. */
export function isFact(before: string, after: string): boolean {
  if (skeleton(before) !== skeleton(after)) return false;
  const [a, b] = [figures(before), figures(after)];
  // 24 and 2024 are the same year.
  if (a.some((n, i) => n !== b[i] && !(n.length <= 2 && b[i].length === 4 && b[i].endsWith(n)) && !(n.length === 4 && b[i].length <= 2 && n.endsWith(b[i])))) return true;
  const [old, fresh] = [words(before), words(after)];
  return old.join(' ') !== fresh.join(' ') && [...old].sort().join(' ') === [...fresh].sort().join(' ');
}

/** True when nothing but a space or a sentence mark came or went. */
function isSlight(before: string, after: string): boolean {
  const bare = (text: string): string => text.replace(/[\s.,;:!?]+/g, '');
  return bare(before) === bare(after);
}

/** Marks put around something, and nothing else: bold, struck out, a link, quotes. */
function onlyMarks(before: string, after: string): boolean {
  let at = 0;
  for (const char of after) {
    if (before.startsWith(char, at)) at += char.length;
    else if (/[\p{L}\p{N}\s]/u.test(char)) return false;
  }
  return at === before.length;
}

/** `**Name**: text` or `**Name:** text`. */
export const isLabelled = (text: string): boolean =>
  /^(?:\*\*|__|\*|_|==|`|\[\[)[^:]+(?:(?:\*\*|__|\*|_|==|`|\]\]):|:(?:\*\*|__|\*|_|==)) *\S/.test(text);

/** A label, or a price that gets its sign: marks that say what every line of a list has. */
const marksAPart = (before: string, after: string): boolean => isLabelled(after) || /^[\d.,\s]+$/.test(before);

/** Other capitals and nothing else; one word among others is about that word. */
function recased(before: string, after: string): 'no' | 'little' | 'yes' {
  if (before === after || before.toLowerCase() !== after.toLowerCase()) return 'no';
  const [old, fresh] = [words(before), words(after)];
  const changed = old.filter((word, i) => word !== fresh[i]);
  if (changed.length > 1) return 'yes';
  return old.length > 1 || changed[0].slice(1) === fresh[old.indexOf(changed[0])].slice(1) ? 'little' : 'yes';
}

export function worthAHint(why: Evidence): boolean {
  const slight = !why.unit && isSlight(why.before, why.after);
  if (why.examples >= 2) return !slight || why.coverage >= 0.5;
  // From one line, only what is the same thing written another way, or a list whose lines nearly all have the same shape.
  if (why.figure || isFact(why.before, why.after) || (why.grouped && why.kind !== 'table')) return false;
  if (why.value) return true;
  if (slight || why.marker || why.kind === 'heading' || why.kind === 'property') return false;
  const cased = recased(why.before, why.after);
  if (cased === 'little') return why.literal && why.gone.slice(1) !== why.came.slice(1);
  if (why.unit) return true;
  // One word for another is a change of mind far more often than a misspelling. GitHub and codes are the exception.
  if (why.literal) return cased === 'yes' || isCode(why.gone);
  if (why.typed > 0 || (why.drops && !isBounded(why.gone))) return false;
  if (onlyMarks(why.before, why.after) && !marksAPart(why.before, why.after)) return false;
  // Plain lines may be prose: there, only when nearly every line would change the same way.
  if (why.structural) return why.kind === 'text' ? why.alike && why.coverage >= 0.9 && why.changes >= 3 : why.coverage >= 0.6 && why.changes >= 2;
  return why.reshapes;
}

/** A code or an address, not everyday words. */
const isCode = (gone: string): boolean =>
  gone.length >= 5 && /\p{L}/u.test(gone) && /[^\p{L}\s'’.,;:!?]/u.test(gone.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, ''));

/** What was taken away came with its brackets, quotes or marks. */
const isBounded = (gone: string): boolean => /^\s*[([{*_~=`"“«<|]|[)\]}*_~=`"”»>|]\s*$/.test(gone);
