/**
 * The values a line can hold besides words: dates, times and numbers.
 *
 * "12/3/24 becomes 2024-12-03" is not a rearrangement of characters, it is
 * the same day written another way. So a value found in a line is read into
 * its parts, and every way of writing those parts is offered to the learner
 * as something the user may have typed.
 */

/** Every spelling the parts of one value can take, by the name of the spelling. */
export type Spellings = Record<string, string>;

export interface Value {
  type: 'date' | 'time' | 'number' | 'url' | 'mail';
  /** Where it sits in the text. */
  from: number;
  to: number;
  /** A regular expression for values written the same way. Has no capture groups. */
  source: string;
  /** The ways to read it. `3/4/24` has two: 3 April and 4 March. */
  readings: string[];
}

const pad = (n: number, length = 2): string => String(n).padStart(length, '0');
const escape = (text: string): string => text.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');

// --- Month names -----------------------------------------------------------

const LANGUAGES = ['en', 'es', 'fr', 'de', 'pt', 'it'];

interface MonthName {
  name: string;
  month: number;
  key: string;
}

let monthCache: { names: MonthName[]; byName: Map<string, number>; source: string } | null = null;

function months(): { names: MonthName[]; byName: Map<string, number>; source: string } {
  if (monthCache) return monthCache;
  const names: MonthName[] = [];
  const byName = new Map<string, number>();
  for (const language of LANGUAGES) {
    for (const style of ['long', 'short'] as const) {
      let format: Intl.DateTimeFormat;
      try {
        format = new Intl.DateTimeFormat(language, { month: style, timeZone: 'UTC' });
      } catch {
        continue;
      }
      for (let month = 1; month <= 12; month++) {
        const plain = format.format(new Date(Date.UTC(2024, month - 1, 15))).replace(/\.$/, '');
        if (!/^\p{L}+$/u.test(plain)) continue;
        const lower = plain.toLowerCase();
        const upperFirst = lower.charAt(0).toUpperCase() + lower.slice(1);
        names.push({ name: lower, month, key: `${language}-${style}-lower` });
        names.push({ name: upperFirst, month, key: `${language}-${style}-upper` });
        // `mar` is March in five languages and `mai` May in two: they agree,
        // and where they would not, the first language listed wins.
        if (!byName.has(lower)) byName.set(lower, month);
      }
    }
  }
  if (!byName.has('sept')) byName.set('sept', 9);
  const source = [...byName.keys()].sort((a, b) => b.length - a.length).join('|');
  monthCache = { names, byName, source };
  return monthCache;
}

// --- Dates -----------------------------------------------------------------

type Role = 'day' | 'month' | 'year' | 'name' | 'a' | 'b';

interface DatePiece {
  role: Role | null;
  text: string;
}

const NUMERIC_DATE = /(\d{4}|\d{1,2})([/\-.])(\d{1,2})\2(\d{4}|\d{1,2})/g;

function daysIn(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function dateSpellings(year: number | null, month: number, day: number): Spellings | null {
  if (month < 1 || month > 12 || day < 1 || day > daysIn(year ?? 2024, month)) return null;
  const out: Spellings = { D: String(day), DD: pad(day), M: String(month), MM: pad(month) };
  if (year !== null) {
    out.YYYY = pad(year, 4);
    out.YY = pad(year % 100);
  }
  for (const entry of months().names) {
    if (entry.month === month) out[entry.key] = entry.name;
  }
  return out;
}

function numericPieces(match: RegExpExecArray): DatePiece[] {
  return [
    { role: 'a', text: match[1] },
    { role: null, text: match[2] },
    { role: 'b', text: match[3] },
    { role: null, text: match[2] },
    { role: 'year', text: match[4] },
  ];
}

function fullYear(text: string): number {
  const n = Number(text);
  if (text.length > 2) return n;
  return n < 70 ? 2000 + n : 1900 + n;
}

/** Reads a date written in digits, in the order `reading` names. */
function readNumeric(text: string, reading: string): Spellings | null {
  NUMERIC_DATE.lastIndex = 0;
  const match = NUMERIC_DATE.exec(text);
  if (!match || match[0].length !== text.length) return null;
  const [, a, , b, c] = match;
  if (reading === 'ymd') return a.length === 4 && c.length <= 2 ? dateSpellings(Number(a), Number(b), Number(c)) : null;
  if (a.length === 4 || c.length === 1) return null;
  return reading === 'dmy'
    ? dateSpellings(fullYear(c), Number(b), Number(a))
    : dateSpellings(fullYear(c), Number(a), Number(b));
}

/** `20240312`, with nothing between the parts. */
const COMPACT_DATE = /(?:19|20)\d{6}/g;
const readCompact = (text: string): Spellings | null =>
  (/^\d{8}$/.test(text) ? dateSpellings(Number(text.slice(0, 4)), Number(text.slice(4, 6)), Number(text.slice(6))) : null);

let namedCache: RegExp | null = null;

/** `March 3, 2024`, `3 March`, `3 de marzo de 2024`, `Mar 3rd`. */
function namedDate(): RegExp {
  if (!namedCache) {
    const name = `(?:${months().source})\\.?`;
    const year = '\\d{4}';
    const day = '\\d{1,2}(?:st|nd|rd|th|\\.|º)?';
    namedCache = new RegExp(
      `(${day}) (?:de )?(${name})(?:(?:,? | de | del )(${year}))?(?![\\p{L}\\p{N}])` +
      `|(${name}) (${day})(?:,? (${year}))?(?![\\p{L}\\p{N}])`,
      'giu',
    );
  }
  namedCache.lastIndex = 0;
  return namedCache;
}

/** `2024年3月12日`. */
const SIGNED_DATE = /(\d{4})年(\d{1,2})月(\d{1,2})日/g;

function readNamed(text: string): Spellings | null {
  const signed = new RegExp(`^${SIGNED_DATE.source}$`).exec(text);
  if (signed) return dateSpellings(Number(signed[1]), Number(signed[2]), Number(signed[3]));
  const match = namedDate().exec(text);
  if (!match || match[0].length !== text.length) return null;
  const day = parseInt(match[1] ?? match[5], 10);
  const month = months().byName.get((match[2] ?? match[4]).replace(/\.$/, '').toLowerCase());
  const year = match[3] ?? match[6];
  return month === undefined ? null : dateSpellings(year === undefined ? null : Number(year), month, day);
}

// --- Times -----------------------------------------------------------------

const TIME = /(\d{1,2}):(\d{2})(?::(\d{2}))?(?:( ?)([ap])(\.?)m\6)?/gi;

function readTime(text: string): Spellings | null {
  TIME.lastIndex = 0;
  const match = TIME.exec(text);
  if (!match || match[0].length !== text.length) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  if (minute > 59) return null;
  if (match[5] !== undefined) {
    if (hour < 1 || hour > 12) return null;
    hour = (hour % 12) + (match[5].toLowerCase() === 'p' ? 12 : 0);
  }
  if (hour > 23) return null;
  const twelve = hour % 12 === 0 ? 12 : hour % 12;
  const half = hour < 12 ? 'a' : 'p';
  const out: Spellings = {
    H: String(hour), HH: pad(hour), h: String(twelve), hh: pad(twelve), mm: match[2],
    ap: `${half}m`, AP: `${half}m`.toUpperCase(), 'a.p.': `${half}.m.`,
  };
  if (match[3] !== undefined) out.ss = match[3];
  return out;
}

// --- Numbers ---------------------------------------------------------------

/** `1,234.50`, `1.234,50`, `1234567`, `3.5`. */
const NUMBER = /\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d{1,3}(?:\.\d{3})+,\d+|\d{1,3}(?:\.\d{3}){2,}|\d+[.,]\d+|\d{4,}/g;

function group(integer: string, separator: string): string {
  return integer.replace(/\B(?=(\d{3})+$)/g, separator);
}

function readNumber(text: string, reading: string): Spellings | null {
  if (!/^\d[\d.,]*$/.test(text)) return null;
  const decimal = reading === 'comma' ? ',' : '.';
  const thousands = decimal === ',' ? '.' : ',';
  const [integerPart, fraction, extra] = text.split(decimal);
  if (extra !== undefined || fraction?.includes(thousands)) return null;
  const groups = integerPart.split(thousands);
  if (groups.length > 1 && (groups[0].length > 3 || groups.slice(1).some((g) => g.length !== 3))) return null;
  const integer = groups.join('');
  if (integer.length > 1 && integer.startsWith('0')) return null;
  const tail = (mark: string): string => (fraction === undefined ? '' : mark + fraction);
  // 2024 is a year before it is two thousand and twenty-four; nine digits are a telephone.
  const quantity = groups.length > 1 || fraction !== undefined || (integer.length < 9 && !/^(?:19\d\d|20\d\d)$/.test(integer));
  return {
    plain: integer + tail('.'),
    'plain-comma': integer + tail(','),
    ...(!quantity ? {} : {
    grouped: group(integer, ',') + tail('.'),
    'grouped-dot': group(integer, '.') + tail(','),
    'grouped-space': group(integer, ' ') + tail(','),
    }),
  };
}

// --- Finding them ----------------------------------------------------------

/** A regular expression for dates written like `pieces`, with the same separators. */
function numericSource(pieces: DatePiece[]): string {
  return pieces
    .map((piece) => (piece.role === null ? escape(piece.text) : piece.text.length === 4 ? '\\d{4}' : '\\d{1,2}'))
    .join('');
}

function namedSource(text: string): string {
  const name = `(?:${months().source})`;
  let named = false;
  return text.replace(/\p{L}+|\d+|[^\p{L}\d]/gu, (piece) => {
    if (/^\d+$/.test(piece)) return piece.length === 4 ? '\\d{4}' : '\\d{1,2}';
    if (/^(?:st|nd|rd|th)$/i.test(piece)) return '(?:st|nd|rd|th)';
    if (!named && months().byName.has(piece.toLowerCase())) {
      named = true;
      // Months keep their case out of the match: `MARCH 3` is a date too.
      return caseless(name);
    }
    return escape(piece);
  });
}

/** The whole expression runs case sensitive, so the names carry both cases. */
function caseless(source: string): string {
  return source.replace(/\p{L}/gu, (c) => `[${c.toLowerCase()}${c.toUpperCase()}]`);
}

function isWordChar(char: string | undefined): boolean {
  // Japanese and Chinese put no space around a date.
  return char !== undefined && char < '\u3000' && /[\p{L}\p{N}]/u.test(char);
}

// --- Addresses -------------------------------------------------------------

const URL = /https?:\/\/[^\s)\]>"|]+[^\s)\]>"|.,;:!?]/g;
const MAIL = /[^\s@<>()[\]|,;:"]+@[^\s@<>()[\]|,;:".]+(?:\.[^\s@<>()[\]|,;:".]+)+/g;

function readUrl(text: string): Spellings {
  const host = /^https?:\/\/([^/?#]+)/.exec(text)?.[1] ?? text;
  return { url: text, host, 'bare-host': host.replace(/^www\./, ''), 'no-scheme': text.replace(/^https?:\/\//, '') };
}

/** All the matches at once: the readers below reuse the same expressions. */
function all(pattern: RegExp, text: string): RegExpExecArray[] {
  const out: RegExpExecArray[] = [];
  pattern.lastIndex = 0;
  for (let m = pattern.exec(text); m; m = pattern.exec(text)) out.push(m);
  return out;
}

/** Every date, time, number and address in `text`, without overlaps. */
export function findValues(text: string): Value[] {
  const found: Value[] = [];
  const free = (from: number, to: number): boolean =>
    !isWordChar(text[from - 1]) && !isWordChar(text[to]) &&
    found.every((value) => to <= value.from || from >= value.to);

  for (const [type, pattern] of [['url', URL], ['mail', MAIL]] as const) {
    for (const m of all(pattern, text)) {
      if (free(m.index, m.index + m[0].length)) {
        found.push({ type, from: m.index, to: m.index + m[0].length, source: pattern.source, readings: [type] });
      }
    }
  }

  for (const m of all(NUMERIC_DATE, text)) {
    const from = m.index;
    const readings = ['ymd', 'dmy', 'mdy'].filter((reading) => readNumeric(m[0], reading) !== null);
    if (readings.length === 0 || !free(from, from + m[0].length)) continue;
    // Part of a longer run (`1.2.3.4`, a phone number) is not a date.
    if (/[/\-.]\d/.test(text.slice(from + m[0].length, from + m[0].length + 2))) continue;
    if (from > 1 && /\d[/\-.]/.test(text.slice(from - 2, from))) continue;
    found.push({ type: 'date', from, to: from + m[0].length, source: numericSource(numericPieces(m)), readings });
  }

  for (const m of all(COMPACT_DATE, text)) {
    const to = m.index + m[0].length;
    if (readCompact(m[0]) !== null && free(m.index, to)) found.push({ type: 'date', from: m.index, to, source: '(?:19|20)\\d{6}', readings: ['compact'] });
  }

  for (const m of all(SIGNED_DATE, text)) {
    const to = m.index + m[0].length;
    if (readNamed(m[0]) !== null && !/\d/.test(text[m.index - 1] ?? '')) {
      found.push({ type: 'date', from: m.index, to, source: SIGNED_DATE.source.replace(/[()]/g, ''), readings: ['named'] });
    }
  }

  for (const m of all(namedDate(), text)) {
    const to = m.index + m[0].length;
    if (readNamed(m[0]) === null || !free(m.index, to)) continue;
    found.push({ type: 'date', from: m.index, to, source: namedSource(m[0]), readings: ['named'] });
  }

  for (const m of all(TIME, text)) {
    if (readTime(m[0]) === null || !free(m.index, m.index + m[0].length)) continue;
    found.push({
      type: 'time', from: m.index, to: m.index + m[0].length, readings: ['time'],
      source: '\\d{1,2}:\\d{2}' + (m[3] === undefined ? '' : ':\\d{2}') +
        (m[5] === undefined ? '' : `${m[4]}[aApP]${m[6] === '' ? '' : '\\.'}[mM]${m[6] === '' ? '' : '\\.'}`),
    });
  }

  for (const m of all(NUMBER, text)) {
    const readings = ['dot', 'comma'].filter((reading) => readNumber(m[0], reading) !== null);
    if (readings.length === 0 || !free(m.index, m.index + m[0].length)) continue;
    const separated = /[.,]/.test(m[0]);
    found.push({
      type: 'number', from: m.index, to: m.index + m[0].length,
      readings: separated ? readings : ['dot'],
      source: separated ? '\\d[\\d.,]*\\d|\\d' : '\\d+',
    });
  }

  return found.sort((a, b) => a.from - b.from);
}

const known = new Map<string, Spellings | null>();

/**
 * The spellings of a value found by `findValues`, or null when it does not
 * read that way. Kept, because hundreds of rules look at the same dates.
 */
export function readValue(type: Value['type'], text: string, reading: string): Spellings | null {
  const key = `${type}\u0001${reading}\u0001${text}`;
  let found = known.get(key);
  if (found === undefined) {
    if (known.size > 5000) known.clear();
    found = spell(type, text, reading);
    known.set(key, found);
  }
  return found;
}

function spell(type: Value['type'], text: string, reading: string): Spellings | null {
  if (type === 'time') return readTime(text);
  if (type === 'url') return readUrl(text);
  if (type === 'mail') return { mail: text, user: text.split('@')[0], domain: text.split('@')[1] ?? '' };
  if (type === 'number') return readNumber(text, reading);
  if (reading === 'compact') return readCompact(text);
  return reading === 'named' ? readNamed(text) : readNumeric(text, reading);
}
