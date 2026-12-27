/**
 * Learns from one note the user renamed how to rename the others in its
 * folder. The same engine that repeats a correction in the lines of a note,
 * fed with names, plus what only matters for names: two notes cannot share
 * one, and a number typed by hand belongs to that note alone.
 *
 * Nothing here imports `obsidian`.
 */
import { learn } from './learn.ts';
import { capitalizeWords, toLowerCase, toSentenceCase, toTitleCase } from '../case.ts';
import { toIdentifierCase } from '../identifier.ts';
import { nameProblem } from '../rename.ts';

export interface NameChange {
  from: string;
  to: string;
}

export interface NameReading {
  changes: NameChange[];
  /** Likely enough to mention it unasked. */
  hint: boolean;
}

/** Folders bigger than this are left alone until the user asks. */
const MAX_NAMES = 5000;

/** Every name is the text of an item in one flat list, so that none is read as a heading, a task or a table. */
const ITEM = '- ';

const figures = (text: string): string[] => Array.from(text.matchAll(/\d+/g), ([n]) => n.replace(/^0+(?=\d)/, ''));
const isYear = (figure: string): boolean => /^(?:19|20)\d\d$/.test(figure);

/** Whether the new name has a number that was not in the old one. A year is not one: it completes a date, the same for all. */
export function addsFigure(from: string, to: string): boolean {
  const left = figures(from);
  return figures(to).some((figure) => {
    const at = left.indexOf(figure);
    if (at === -1) return !isYear(figure);
    left.splice(at, 1);
    return false;
  });
}

/** A day and a month without a year, `3-12`, on its own in the name. */
const SHORT_DATE = /(^|[^\d.\-_])(\d{1,2})([-._])(\d{1,2})(?![\d]|[-._]\d)/;
const FULL_DATE = /(?:^|\D)((?:19|20)\d\d)(\D?)(\d\d?)\2(\d\d?)(?!\d)/;

/** Two names a file system may take for one. */
const same = (name: string): string => name.normalize('NFC').toLowerCase();

/** `1.2.1 Loops` to `1.2 Loops`: the number was corrected, not taken away, and every note has its own. */
const renumbers = ({ from, to }: NameChange): boolean => /^\d/.test(to) && figures(to).length < figures(from).length;

/** What a reading gives, or null when it cannot be meant: the changes that can be made, each name once. */
function readingOf(all: readonly NameChange[], hint: boolean, renamed: readonly NameChange[], names: readonly string[]): NameReading | null {
  const done = new Set(renamed.map((c) => c.to));
  const changes = all.filter((c) => c.to !== c.from && !done.has(c.from));
  // 037 was typed for this note: the next one is not another 037.
  if (changes.some((c) => addsFigure(c.from, c.to))) return null;
  // A date came out: anything that is not one is a wrong reading.
  if (renamed.every((c) => FULL_DATE.test(c.to)) && !changes.every((c) => FULL_DATE.test(c.to))) return null;
  // Several notes ending up with one name: what was typed was the name of this note, not a pattern.
  const targets = new Set([...done].map(same));
  for (const { to } of changes) {
    if (targets.has(same(to))) return null;
    targets.add(same(to));
  }
  const leaving = new Set(changes.map((c) => c.from));
  const staying = new Set(names.filter((name) => !leaving.has(name)).map(same));
  const fine = changes.filter((c) => nameProblem(c.to, '.md') === null && !staying.has(same(c.to)));
  if (fine.length === 0) return null;
  return { changes: fine, hint: hint && !renamed.some(renumbers) };
}

/** `project_plan-b` with spaces; the dash of `1-3` is not a space. */
const spaced = (name: string): string => name.replace(/(\d-(?=\d))|[_-]+/g, (_whole, range?: string) => range ?? ' ');

/** The ways of writing a whole name that a rename can stand for: those of "Rename with case…", and undoing them. */
const STYLES: readonly ((name: string) => string)[] = [
  (name) => toIdentifierCase(name, 'kebab'),
  (name) => toIdentifierCase(name, 'slug'),
  (name) => toIdentifierCase(name, 'snake'),
  (name) => toIdentifierCase(name, 'camel'),
  (name) => toIdentifierCase(name, 'pascal'),
  (name) => capitalizeWords(name),
  (name) => toTitleCase(name),
  (name) => toSentenceCase(name),
  (name) => toLowerCase(name),
  (name) => capitalizeWords(spaced(name)),
  (name) => toTitleCase(spaced(name)),
  (name) => toSentenceCase(spaced(name)),
  (name) => toLowerCase(spaced(name)),
  spaced,
];

/** `project_plan` to `Project Plan`: the name is the same, written another way. One word is too little to tell which. */
function restyled(renamed: readonly NameChange[], names: readonly string[]): NameChange[][] {
  if (!renamed.every((c) => /[\s_-]\S/.test(c.from))) return [];
  return STYLES.filter((style) => renamed.every((c) => style(c.from) === c.to))
    .map((style) => names.map((from) => ({ from, to: style(from) })));
}

/**
 * `Call 3-12` to `2026-12-03 Call`: the year was typed, and the day and the
 * month are told apart by where they went. Gives how to complete the short
 * date of any name, or null when the rename did not do that.
 */
function dateCompleter(renamed: readonly NameChange[]): ((name: string) => string) | null {
  let found: { year: string; dayFirst: boolean } | null = null;
  for (const { from, to } of renamed) {
    const short = SHORT_DATE.exec(from);
    const full = FULL_DATE.exec(to);
    if (short === null || full === null || FULL_DATE.test(from)) return null;
    const [first, second, month, day] = [short[2], short[4], full[3], full[4]].map(Number);
    if (first === second) continue;
    const dayFirst = first === day && second === month;
    if (!dayFirst && !(first === month && second === day)) return null;
    if (found !== null && (found.dayFirst !== dayFirst || found.year !== full[1])) return null;
    found = { year: full[1], dayFirst };
  }
  if (found === null) return null;
  const { year, dayFirst } = found;
  return (name) => name.replace(SHORT_DATE, (whole: string, before: string, a: string, _sep: string, b: string) => {
    const [day, month] = dayFirst ? [a, b] : [b, a];
    if (Number(month) < 1 || Number(month) > 12 || Number(day) < 1 || Number(day) > 31) return whole;
    return `${before}${year}-${month.padStart(2, '0')}-${day.padStart(2, '0')}`;
  });
}

/** The readings of a rename that also gave a short date its year. */
function completed(
  renamed: readonly NameChange[], names: readonly string[], complete: (name: string) => string, budget: number,
): { changes: NameChange[]; hint: boolean }[] {
  // With the year in place it is a date like any other. Names without one say nothing here.
  const whole = new Map(names.map((name) => [complete(name), name] as const).filter(([full, name]) => full !== name));
  const examples = renamed.map((c) => ({ from: complete(c.from), to: c.to }));
  if (whole.size === 0) return [];
  if (examples.every((c) => c.from === c.to)) return [{ changes: [...whole].map(([to, from]) => ({ from, to })), hint: false }];
  return repeated(examples, [...whole.keys()], budget)
    .map((r) => ({ hint: false, changes: r.changes.map((c) => ({ from: whole.get(c.from) ?? c.from, to: c.to })) }));
}

/** The readings of the engine that repeats a correction in the lines of a note. */
function repeated(renamed: readonly NameChange[], names: readonly string[], budget: number): { changes: NameChange[]; hint: boolean }[] {
  const complete = dateCompleter(renamed);
  if (complete !== null) {
    // `Chapter 1-3` is no date: first only the names that say the same around it, `Call 3-12` and `Call 10-12`.
    const around = (name: string): string => name.replace(SHORT_DATE, '$1#').toLowerCase();
    const alike = new Set(renamed.map((c) => around(c.from)));
    const sure = names.filter((name) => alike.has(around(name)));
    return [
      ...completed(renamed, sure, complete, budget / 2).map((r) => ({ ...r, hint: true })),
      ...completed(renamed, names, complete, budget / 2),
    ];
  }
  const lines = [...renamed.map((c) => c.to), ...names].map((name) => ITEM + name);
  return learn(lines, renamed.map((c, line) => ({ line, before: ITEM + c.from, after: ITEM + c.to })), { budget })
    .map((s) => ({ hint: s.hint, changes: s.changes.map((c) => ({ from: c.before.slice(ITEM.length), to: c.after.slice(ITEM.length).trim() })) }));
}

/**
 * What the other notes would be called, best reading first. `renamed` are the
 * notes the user has renamed in that folder, oldest first: several that follow
 * one pattern say more than one. `others` are the names of the notes next to
 * them, without extension.
 */
export function learnNames(
  renamed: readonly NameChange[], others: readonly string[], options: { budget?: number; asked?: boolean } = {},
): NameReading[] {
  const examples = renamed.filter((c) => c.from !== c.to).slice(-3);
  if (examples.length === 0 || examples[examples.length - 1] !== renamed[renamed.length - 1]) return [];
  if (!options.asked && others.length > MAX_NAMES) return [];
  const known = new Set(examples.flatMap((c) => [c.from, c.to]));
  const names = others.filter((name) => !known.has(name));
  if (names.length === 0) return [];
  const budget = options.budget ?? 300;
  for (let n = examples.length; n >= 1; n--) {
    const used = examples.slice(-n);
    const found = [
      ...restyled(used, names).map((changes) => ({ changes, hint: true })),
      ...repeated(used, names, n > 1 ? budget / 2 : budget),
    ];
    const out: NameReading[] = [];
    const seen = new Set<string>();
    for (const { changes, hint } of found) {
      const reading = readingOf(changes, hint, used, names);
      if (reading === null) continue;
      const key = reading.changes.map((c) => `${c.from}\u0001${c.to}`).join('\u0002');
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(reading);
    }
    if (out.length > 0) return out;
  }
  return [];
}
