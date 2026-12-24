/**
 * Learns a rule from one line the user corrected, and finds the other lines
 * it applies to. No network, no model: a small program synthesis.
 *
 *  1. Compare the line before and after, and take the part that changed.
 *  2. Explain the new text: which pieces were copied from the old line (as
 *     they were, recased, or a date rewritten) and which were typed.
 *  3. Describe the old part from strict ("the word done") to loose ("the
 *     text up to the comma"), each description a regular expression.
 *  4. Keep the rules that turn every example into what the user wrote, run
 *     them over the other lines, and rank them.
 *
 * Nothing here imports `obsidian`.
 */
import { CELL, type LineKind, type NoteLine, cells, readNote, rowBody, splitLine } from './lines.ts';
import { type Value, findValues, readValue } from './values.ts';

export interface Example {
  line: number;
  before: string;
  after: string;
}

export interface LineChange {
  line: number;
  before: string;
  after: string;
}

export interface Suggestion {
  changes: LineChange[];
  /** Likely enough to mention it, unasked, in a small label. Never enough to change anything. */
  hint: boolean;
  rule: Rule;
  /** What the decision was based on, for measuring it. */
  why: Evidence;
}

export interface Evidence {
  examples: number;
  changes: number;
  /** How much of its own list the rule reaches, 0 to 1. */
  coverage: number;
  kind: LineKind;
  typed: number;
  literal: boolean;
  anchored: boolean;
  structural: boolean;
  marker: boolean;
  /** The change is a value written another way: a date, a price, a time. */
  value: boolean;
  /** Text went away and nothing took its place. */
  removes: boolean;
  /** Marks, order or capitals changed; every word is still there. */
  reshapes: boolean;
  /** A comma, a full stop or a space: too little to call it a pattern. */
  slight: boolean;
  /** The text replaced is a code or an address, not everyday words. */
  special: boolean;
  /** The text replaced is a misspelling of the text typed. */
  typo: boolean;
  /** A figure was typed or lost: another time, another price, not another way of writing it. */
  figure: boolean;
  /** Words went away. */
  drops: boolean;
  /** What was taken away had a bracket, a comma or a dash at one end. */
  bounded: boolean;
  /** A plain number got separators: it may as well be a year, a postcode or an invoice. */
  grouped: boolean;
}

export interface LearnOptions {
  /** Stop looking after this many milliseconds. */
  budget?: number;
  /** For tests: a clock. */
  now?: () => number;
  /** How many readings to return at most. */
  limit?: number;
}

// --- Tokens ----------------------------------------------------------------

type TokenKind = 'word' | 'digits' | 'space' | 'mark';

interface Token {
  kind: TokenKind;
  text: string;
  from: number;
  to: number;
}

/** 田中さん is a name and an ending: where there are no spaces, a change of script is the edge of a word. */
const TOKEN = /([\p{Script=Han}々〆]+|\p{Script=Hiragana}+|[\p{Script=Katakana}ー]+|[\p{L}\p{M}]+(?:['’][\p{L}\p{M}]+)*)|(\d+)|([ \t\u00a0]+)|(?:\*\*|__|\[\[|\]\]|==|~~|\]\(|:\/\/|[^])/gu;

function tokenize(text: string): Token[] {
  const out: Token[] = [];
  TOKEN.lastIndex = 0;
  for (let m = TOKEN.exec(text); m; m = TOKEN.exec(text)) {
    const kind: TokenKind = m[1] !== undefined ? 'word' : m[2] !== undefined ? 'digits' : m[3] !== undefined ? 'space' : 'mark';
    out.push({ kind, text: m[0], from: m.index, to: m.index + m[0].length });
  }
  return out;
}

const escape = (text: string): string => text.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
const isWordChar = (char: string | undefined): boolean => char !== undefined && /[\p{L}\p{M}\p{N}_]/u.test(char);

function script(char: string): string {
  if (char < '\u3000') return /\p{N}/u.test(char) ? 'digit' : isWordChar(char) ? 'letter' : '';
  return /[\p{Script=Han}々〆]/u.test(char) ? 'han' : /\p{Script=Hiragana}/u.test(char) ? 'hiragana' :
    /[\p{Script=Katakana}ー]/u.test(char) ? 'katakana' : isWordChar(char) ? 'letter' : '';
}
/** Two characters of one word: a cut between them leaves half a word on each side. */
function glued(a: string | undefined, b: string | undefined, digits = true): boolean {
  if (a === undefined || b === undefined || !isWordChar(a) || !isWordChar(b)) return false;
  const [x, y] = [script(a), script(b)];
  return x === y || (digits && (x === 'digit' || y === 'digit') && (x === 'letter' || y === 'letter'));
}

// --- What the user may have done to a copied piece -------------------------

const strip = (text: string): string => text.normalize('NFD').replace(/\p{M}+/gu, '').normalize('NFC');
const capital = (word: string): string => {
  // iPhone, eBay: small on purpose.
  if (/^\p{Ll}\p{Lu}/u.test(word)) return word;
  const [first = '', ...rest] = Array.from(word);
  return first.toUpperCase() + rest.join('');
};
const small = (word: string): string => {
  const [first = '', ...rest] = Array.from(word);
  return first.toLowerCase() + rest.join('');
};
const eachWord = (text: string, f: (word: string) => string): string => text.replace(/[\p{L}\p{M}'’]+/gu, f);

const RECASTS = {
  same: (t: string) => t,
  lower: (t: string) => t.toLowerCase(),
  upper: (t: string) => t.toUpperCase(),
  capital: (t: string) => capital(t),
  sentence: (t: string) => capital(t.toLowerCase()),
  title: (t: string) => eachWord(t, (w) => capital(w.toLowerCase())),
  words: (t: string) => eachWord(t, capital),
  small: (t: string) => small(t),
  plain: (t: string) => strip(t),
  'plain-lower': (t: string) => strip(t).toLowerCase(),
  slug: (t: string) => strip(t).toLowerCase().replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, ''),
  snake: (t: string) => strip(t).toLowerCase().replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, '_').replace(/^_|_$/g, ''),
  digits: (t: string) => t.replace(/[\s().-]/g, ''),
  unspaced: (t: string) => t.replace(/\s+/g, ''),
  unpadded: (t: string) => t.replace(/^0+(?=\d)/, ''),
  initial: (t: string) => (Array.from(t)[0] ?? ''),
  'initial-upper': (t: string) => (Array.from(t)[0] ?? '').toUpperCase(),
} as const;
type Recast = keyof typeof RECASTS;
const RECAST_NAMES = Object.keys(RECASTS) as Recast[];
const KEEPS_ORDER = new Set<Recast>(['lower', 'upper', 'title', 'words', 'small', 'capital', 'sentence']);

/** Capitals change in the words, not in a link, an address or code between them. Null when it cannot be done. */
function recast(name: Recast, text: string): string | null {
  const spans = name === 'same' ? [] : spansOf(text);
  if (spans.length === 0) return RECASTS[name](text);
  if (!KEEPS_ORDER.has(name)) return null;
  let out = '';
  let last = 0;
  for (const span of [...spans, { from: text.length, to: text.length }]) {
    const words = text.slice(last, span.from);
    // Only the first words of a sentence start with a capital.
    const inside = last === 0 ? name : name === 'capital' ? 'same' : name === 'sentence' ? 'lower' : name;
    out += RECASTS[inside](words) + text.slice(span.from, span.to);
    last = span.to;
  }
  return out;
}

// --- Explaining the new text -----------------------------------------------

type Piece =
  | { type: 'typed'; text: string }
  | { type: 'copy'; a: number; b: number; recast: Recast }
  | { type: 'value'; value: number; reading: string; spelling: string }
  | { type: 'count'; start: number; pad: number };

interface Explanation {
  cost: number;
  pieces: Piece[];
}

const KEEP = 8;
/** Longest stretch of new text, and of old, that can still be a repeated correction. */
const MAX_TARGET = 160;
const MAX_TOKENS = 60;
/** Letters and digits typed from scratch before it is simply new writing. */
const MAX_TYPED = 40;
/** Stretches that can grow, in one rule: each one multiplies the work of matching. */
const MAX_OPEN = 3;
/** The longest line for a rule with none, one, two or three of them. */
const MAX_LINE = [20000, 2000, 500, 200];

const pieceKey = (piece: Piece): string =>
  piece.type === 'typed' ? `t${piece.text}` :
  piece.type === 'copy' ? `c${piece.a}-${piece.b}${piece.recast}` :
  piece.type === 'value' ? `v${piece.value}${piece.reading}${piece.spelling}` : `n${piece.start}/${piece.pad}`;

interface Edge {
  to: number;
  cost: number;
  piece: Piece;
}

/**
 * The cheapest ways to build `target` from pieces of the old line. Copying is
 * cheap, typing letters is dear, so what can come from the line does.
 */
function explain(
  target: string, tokens: Token[], values: Value[], body: string, i: number, j: number, ordinal: number | null,
): Explanation[] {
  const initials = /^(?:\p{L}\. ?){2,}|^\p{Lu}{2,4}$/u.test(target);
  const edges: Edge[][] = Array.from({ length: target.length + 1 }, () => []);
  const at = new Map<string, number[]>();
  Array.from({ length: target.length }, (_, p) => p).forEach((p) => {
    const char = target[p];
    const list = at.get(char);
    if (list) list.push(p);
    else at.set(char, [p]);
  });
  const offer = (text: string, cost: number, piece: Piece, padded = false): void => {
    if (text === '') return;
    for (const p of at.get(text[0]) ?? []) {
      if (!target.startsWith(text, p)) continue;
      const to = p + text.length;
      // A copied word is a whole word: `an` is not a piece of `and`.
      if (glued(target[p - 1], text[0], false) && !(padded && /^\d$/.test(target[p - 1])) && piece.type !== 'value') continue;
      if (glued(text[text.length - 1], target[to], false) && piece.type !== 'value') continue;
      // `a` left of `an` is not its initial; the `J` of `J. Smith` is.
      if (piece.type === 'copy' && piece.recast.startsWith('initial') && !initials && target[to] !== '.') continue;
      edges[p].push({ to, cost, piece });
    }
  };

  // The day and month of a date get their zeros from the date itself.
  const dated = (offset: number): boolean => values.some((v) =>
    (v.type === 'date' || v.type === 'time') && v.from <= offset && v.to > offset);
  const cell = (k: number): boolean => tokens[k].text === CELL;
  for (let a = 0; a < tokens.length; a++) {
    if (tokens[a].kind === 'space' || cell(a)) continue;
    let words = 0;
    // What stays outside the change is copied in short pieces; the change itself, whole.
    const reach = a >= i && a < j ? MAX_TOKENS : 12;
    if (a < i - 60 || a > j + 60) continue;
    for (let b = a + 1; b <= tokens.length && b - a <= reach; b++) {
      const last = tokens[b - 1];
      if (cell(b - 1)) break;
      if (last.kind === 'word' || last.kind === 'digits') words++;
      if (last.kind === 'space' || words === 0) continue;
      const text = body.slice(tokens[a].from, last.to);
      const inside = a >= i && b <= j;
      // Part of a date is better read as a date: every piece of it that is copied as text counts against.
      const parted = values.some((v) => v.type === 'date' && v.from < last.to && v.to > tokens[a].from &&
        !(tokens[a].from <= v.from && last.to >= v.to));
      const base = (inside ? 1 : 2) + (parted ? 2 : 0);
      const seen = new Set<string>();
      for (const name of RECAST_NAMES) {
        const first = name === 'initial' || name === 'initial-upper';
        if (first && (b - a !== 1 || last.kind !== 'word')) continue;
        const text2 = recast(name, text);
        if (text2 === null || seen.has(text2)) continue;
        seen.add(text2);
        const cost = first ? (initials ? 1.4 : base + 2.2) : base + (name === 'same' ? 0 : 0.8);
        offer(text2, cost, { type: 'copy', a, b, recast: name }, !dated(tokens[a].from));
      }
    }
  }

  values.forEach((value, index) => {
    const inside = value.from >= (tokens[i]?.from ?? body.length) && value.to <= (tokens[j - 1]?.to ?? 0);
    for (const reading of value.readings) {
      const spellings = readValue(value.type, body.slice(value.from, value.to), reading);
      if (!spellings) continue;
      const seen = new Set<string>();
      for (const [spelling, text] of Object.entries(spellings)) {
        if (seen.has(text) && value.type === 'date' && /^\p{L}/u.test(text)) continue;
        seen.add(text);
        offer(text, inside ? 1.1 : 2.1, { type: 'value', value: index, reading, spelling });
      }
    }
  });

  for (let p = 0; p < target.length; p++) {
    const char = target[p];
    edges[p].push({ to: p + 1, cost: isWordChar(char) ? (initials ? 2.5 : 1.5) : 0.3, piece: { type: 'typed', text: char } });
    if (ordinal !== null && /\d/.test(char) && !/\d/.test(target[p - 1] ?? '')) {
      const digits = /^\d+/.exec(target.slice(p))?.[0] ?? '';
      if (digits.length <= 4) {
        const start = Number(digits) - ordinal;
        if (start >= 0) {
          edges[p].push({
            to: p + digits.length, cost: 2.6,
            piece: { type: 'count', start, pad: digits.startsWith('0') ? digits.length : 0 },
          });
        }
      }
    }
  }

  // The year copied as text and the rest of the date read as a date: one or the other.
  const cutsValue = (copy: Piece, read: Piece): boolean => {
    if (copy.type !== 'copy' || read.type !== 'value') return false;
    return cuts(copy, read.value);
  };
  const cuts = (copy: Piece & { type: 'copy' }, index: number): boolean => {
    const value = values[index];
    const from = tokens[copy.a].from;
    const to = tokens[copy.b - 1].to;
    return from < value.to && to > value.from && !(from <= value.from && to >= value.to);
  };

  const best: Explanation[][] = Array.from({ length: target.length + 1 }, () => []);
  best[0].push({ cost: 0, pieces: [] });
  for (let p = 0; p < target.length; p++) {
    const here = best[p];
    here.sort((x, y) => x.cost - y.cost);
    const seen = new Set<string>();
    for (const state of here) {
      if (seen.size >= KEEP) break;
      const key = state.pieces.map(pieceKey).join('\u0001');
      if (seen.has(key)) continue;
      seen.add(key);
      for (const edge of edges[p]) {
        const last = state.pieces[state.pieces.length - 1];
        const { piece } = edge;
        if (piece.type === 'value' && state.pieces.some((q) =>
          q.type === 'value' && q.value === piece.value && q.reading !== piece.reading)) continue;
        if (piece.type === 'value' && !continuesDate(state.pieces, piece, values)) continue;
        // A digit typed against a date is not part of the date.
        if ((piece.type === 'value' && last?.type === 'typed' && /\d$/.test(last.text)) ||
          (piece.type === 'typed' && last?.type === 'value' && /^\d/.test(piece.text))) continue;
        if (state.pieces.some((q) => cutsValue(q, piece) || cutsValue(piece, q))) continue;
        const joined = piece.type === 'typed' && last?.type === 'typed'
          ? [...state.pieces.slice(0, -1), { type: 'typed' as const, text: last.text + piece.text }]
          : [...state.pieces, piece];
        best[edge.to].push({ cost: state.cost + edge.cost, pieces: joined });
      }
    }
    best[p] = [];
  }
  const out: Explanation[] = [];
  const seen = new Set<string>();
  for (const state of best[target.length].sort((x, y) => x.cost - y.cost)) {
    const key = state.pieces.map(pieceKey).join('\u0001');
    if (seen.has(key)) continue;
    seen.add(key);
    // Half of a date copied and half typed: the month typed is the month that was there, written otherwise.
    const halved = state.pieces.some((p) => p.type === 'typed' && /\d/.test(p.text)) &&
      state.pieces.some((p) => p.type === 'copy' && values.some((_, i) => cuts(p, i)));
    out.push({ ...state, cost: state.cost + oddity(state.pieces, values, body) + (halved ? 4 : 0) });
    if (out.length >= KEEP) break;
  }
  const least = Math.min(...out.map((e) => e.cost));
  return out.filter((e) => e.cost <= least + 3);
}

/** `D`, `M` or `Y`, also for a month by its name. */
const partOf = (spelling: string): string => (/-(?:long|short)-/.test(spelling) ? 'M' : spelling[0]);

/** Nobody writes the same part of a date twice, nor the day between the year and the month. */
function continuesDate(pieces: Piece[], piece: Piece & { type: 'value' }, values: Value[]): boolean {
  if (values[piece.value].type !== 'date') return true;
  const parts = pieces.flatMap((p) => (p.type === 'value' && p.value === piece.value ? [partOf(p.spelling)] : []));
  const part = partOf(piece.spelling);
  return !parts.includes(part) && !(part === 'D' && parts.length === 1 && parts[0] === 'Y');
}

/**
 * On the 12th, "12" is the day with and without a leading zero. The rest of
 * the date tells which was meant: digits are padded alike, and a day next to
 * a month's name is not padded.
 */
function oddity(pieces: Piece[], values: Value[], body: string): number {
  const spellings = pieces.flatMap((p) => (p.type === 'value' ? [p.spelling] : []));
  // Nobody writes the same part twice.
  const twice = new Set(spellings.map(partOf)).size < spellings.length ? 4 : 0;
  // Half a date read, half typed by hand: the 12 typed is the 12 that was there.
  const mixed = spellings.length > 0 && pieces.some((p) => p.type === 'typed' && /\d/.test(p.text)) ? 4 : 0;
  const named = spellings.some((s) => s.includes('-long-') || s.includes('-short-'));
  const bare = spellings.filter((s) => s === 'D' || s === 'M').length;
  const padded = spellings.filter((s) => s === 'DD' || s === 'MM').length;
  // `2:30 PM` typed by hand from 14:30: the PM comes from the hour.
  const half = pieces.some((p) => p.type === 'typed' && /^\s?[ap]\.?m/i.test(p.text)) && spellings.some((s) => s[0] === 'h') ? 4 : 0;
  if (named) return twice + mixed + padded * 2.5;
  const disorder = misordered(pieces, values, body);
  return twice + mixed + half + disorder + (bare > 0 && padded > 0 ? 4 : bare * 0.05);
}

/** After a year comes the month, always. Otherwise the day and the month stay in the order they were. */
function misordered(pieces: Piece[], values: Value[], body: string): number {
  const parts = pieces.filter((p) => p.type === 'value' && values[p.value].type === 'date') as (Piece & { type: 'value' })[];
  const at = (pattern: RegExp): number => parts.findIndex((p) => pattern.test(p.spelling));
  const [year, month, day] = [at(/^Y/), at(/^MM?$/), at(/^DD?$/)];
  if (month === -1 || day === -1) return 0;
  if (year !== -1 && year < month && year < day) return 0;
  const { reading, value } = parts[day];
  const spelled = readValue('date', body.slice(values[value].from, values[value].to), reading);
  if (!spelled || spelled.D !== spelled.M || reading === 'named') return 0;
  // Out of 2024-12-12 either may come first, but with dots it is the day.
  if (reading === 'ymd') return day < month || !pieces.some((p) => p.type === 'typed' && p.text === '.') ? 0 : 2.5;
  return (reading === 'dmy') === (day < month) ? 0 : 2.5;
}

// --- Rules -----------------------------------------------------------------

type Output =
  | { type: 'typed'; text: string }
  | { type: 'copy'; groups: number[]; recast: Recast }
  | { type: 'value'; group: number; valueType: Value['type']; reading: string; spelling: string }
  | { type: 'count'; start: number; pad: number };

/** What to do to the text of a line. */
export interface BodyRule {
  /** Group 1 is what stands before; then one group per stretch of the match. */
  source: string;
  output: Output[];
  /** Change every place that matches, not just the first. */
  every: boolean;
  /** A link, code or an address the change happens inside of, if any. */
  inside: string;
  /** How many stretches of it can grow: the more, the shorter the lines it is run on. */
  open: number;
}

export interface Rule {
  kind: LineKind;
  /** `- ` becomes `- [ ] `, whatever the indent. */
  marker: { from: string; to: string } | null;
  body: BodyRule | null;
  /** The table column that changes. */
  column: number;
  /** Makes sense outside the list it was learned in. */
  portable: boolean;
  /** Only lines of the same kind and level can match. */
  structural: boolean;
  /** Learned from marks alone (`**`, a backtick): they mean another thing in another kind of line. */
  marksOnly: boolean;
}

interface Candidate {
  body: BodyRule;
  cost: number;
  /** Letters and digits the user typed that came from nowhere in the line. */
  typed: number;
  /** Replaces text by typed text: only safe where that very text appears. */
  literal: boolean;
  portable: boolean;
  /** Bounded by punctuation or by both ends of the line, not just "the first word". */
  anchored: boolean;
  structural: boolean;
  removes: boolean;
  reshapes: boolean;
  /** The text a literal rule looks for. */
  gone: string;
}

/** Stretches of a line that are one thing: a rule never works on part of one unless it was learned inside one. */
const SPANS = /(`+)[^`]+\1|\$[^$\n]+\$|!?\[\[[^\]\n]*\]\]|\]\([^)\s]*\)|<[^<>\n]+>|https?:\/\/[^\s)\]]+|[\w.+-]+@[\w-]+(?:\.[\w-]+)+|#[\p{L}\p{N}_/-]+|\^[\w-]+$/gu;

interface Span {
  from: number;
  to: number;
  type: string;
}

function spansOf(body: string): Span[] {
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

const known = new WeakMap<NoteLine, Span[]>();
/** The spans of a line of the note, worked out once however many rules look at it. */
function spansIn(info: NoteLine): Span[] {
  let spans = known.get(info);
  if (!spans) {
    spans = spansOf(info.body);
    known.set(info, spans);
  }
  return spans;
}

/** The span the range is inside of, `''` for none, or null when it cuts one in two. */
function insideOf(spans: Span[], from: number, to: number): string | null {
  for (const span of spans) {
    if (to <= span.from || from >= span.to) continue;
    if (from <= span.from && to >= span.to) continue;
    if (from >= span.from && to <= span.to) return span.type;
    return null;
  }
  return '';
}

const compiled = new Map<string, RegExp>();
function regex(source: string): RegExp {
  let found = compiled.get(source);
  if (!found) {
    if (compiled.size > 4000) compiled.clear();
    found = new RegExp(source, 'gu');
    compiled.set(source, found);
  }
  found.lastIndex = 0;
  return found;
}

/** Runs a rule on the text of a line. Null when it does not apply. */
export function runBody(rule: BodyRule, body: string, ordinal: number, spans = spansOf(body)): string | null {
  if (body.length > MAX_LINE[rule.open]) return null;
  const re = regex(rule.source);
  let out = '';
  let last = 0;
  let changed = false;
  // Past a whole character: from the middle of an emoji, the expression would step back and find it again for ever.
  const past = (index: number): number => index + ((body.codePointAt(index) ?? 0) > 0xffff ? 2 : 1);
  let reached = -1;
  for (let m = re.exec(body); m; m = re.exec(body)) {
    if (m.index < reached) return null;
    reached = m.index;
    const left = m[1].length;
    const from = m.index + left;
    const to = m.index + m[0].length;
    const text = body.slice(from, to);
    const again = (): void => {
      re.lastIndex = past(m.index);
    };
    // `an` is not in `and`, nor `*` in `**`.
    if (text !== '' && (glued(body[from - 1], text[0]) || glued(text[text.length - 1], body[to]) || cutsWord(m) ||
      (/[*_~=`]/.test(text[0]) && text[0] === body[from - 1]) ||
      (/[*_~=`]/.test(text[text.length - 1]) && text[text.length - 1] === body[to]))) {
      again();
      continue;
    }
    if (insideOf(spans, from, to) !== rule.inside) {
      again();
      continue;
    }
    const piece = write(rule, m, ordinal, body.slice(0, from), body.slice(to));
    if (piece === null) {
      if (!rule.every) return null;
      again();
      continue;
    }
    out += body.slice(last, from) + piece;
    last = to;
    if (piece !== text) changed = true;
    if (!rule.every) break;
    if (m[0] === '') re.lastIndex = past(m.index);
  }
  return changed ? out + body.slice(last) : null;
}

/** Whether two stretches of the match meet in the middle of a word or a number. */
function cutsWord(m: RegExpExecArray): boolean {
  let last = '';
  for (let g = 2; g < m.length; g++) {
    if (m[g] === '') continue;
    if (last !== '' && glued(last, m[g][0], false)) return true;
    last = m[g][m[g].length - 1];
  }
  return false;
}

function write(rule: BodyRule, m: RegExpExecArray, ordinal: number, before: string, after: string): string | null {
  const parts: { text: string; typed: boolean }[] = [];
  for (const part of rule.output) {
    if (part.type === 'typed') {
      parts.push({ text: part.text, typed: true });
    } else if (part.type === 'copy') {
      const text = recast(part.recast, part.groups.map((g) => m[g]).join(''));
      if (text === null) return null;
      parts.push({ text, typed: false });
    } else if (part.type === 'value') {
      const spellings = readValue(part.valueType, m[part.group], part.reading);
      const text = spellings?.[part.spelling];
      if (text === undefined) return null;
      parts.push({ text, typed: false });
    } else {
      parts.push({ text: String(part.start + ordinal).padStart(part.pad, '0'), typed: true });
    }
  }
  // A line that already has the brackets, the colon or the word is done.
  for (let i = 0; i < parts.length; i++) {
    if (!parts[i].typed) continue;
    const mark = parts[i].text.trim();
    if (mark === '' || (m[0].length > m[1].length && m[0].slice(m[1].length) === mark)) continue;
    const previous = i === 0 ? before : parts[i - 1].text;
    const next = i === parts.length - 1 ? after : parts[i + 1].text;
    if (previous.trimEnd().endsWith(mark) || next.trimStart().startsWith(mark)) return null;
  }
  return parts.map((part) => part.text).join('');
}

// --- Describing the old text -----------------------------------------------

/** 0: that very text. 1: words and digits of the same shape. 2: any words. 3: anything up to what follows. */
type Level = 0 | 1 | 2 | 3;

/**
 * Letters and capitals as short ranges. `\p{L}` says it better, but every rule
 * is a new expression, and compiling those tables hundreds of times is what
 * takes the time. A letter is anything that is not a digit, a space or a mark.
 */
const NOT_LETTER = '\\s\\d!-\\/:-@\\[-`{-\u00a9\u00ab-\u00b4\u00b6-\u00b9\u00bb-\u00bf\u00d7\u00f7\u2000-\u2bff\u3000-\u303f\ufe00-\uffff\u{1f000}-\u{1ffff}\u001f';
const LETTERS = `[^${NOT_LETTER}](?:['’]?[^${NOT_LETTER}])*`;
const UPPER = 'A-ZÀ-ÖØ-ÞΑ-ΩЀ-ЯĀĂĄĆĈČĎĐĒĘĚĞĢĪİĶĻŁŃŅŇŌŐŒŘŚŞŠŢŤŪŮŰŹŻŽ';
const LOWER = `${NOT_LETTER}${UPPER}`;
const NOT_WORD = NOT_LETTER.replace('\\d', '');
const WORD = `[^${NOT_WORD}](?:['’.&\\-]*[^${NOT_WORD}])*`;

function shape(token: Token): string {
  if (token.kind === 'digits') return `\\d{${token.text.length}}`;
  if (token.kind === 'space') return ' +';
  if (token.kind === 'mark') return escape(token.text);
  if (/^\p{Lu}[^\p{Lu}]*$/u.test(token.text)) return `[${UPPER}](?:['’]?[^${NOT_LETTER}])*`;
  if (/^\p{Lu}+$/u.test(token.text)) return `[${UPPER}]+`;
  if (/^[^\p{Lu}]+$/u.test(token.text)) return `[^${LOWER}](?:['’]?[^${NOT_LETTER}])*`;
  return LETTERS;
}

interface Described {
  source: string;
  /** Ends in a run that only the right-hand side can stop. */
  open: boolean;
  /** Holds a value, a mark or enough digits to be recognised by itself. */
  telling: boolean;
}

const strongMark = (token: Token): boolean => token.kind === 'mark' && !/[.,'’-]/.test(token.text) && token.text !== CELL;

function describe(
  tokens: Token[], a: number, b: number, values: Value[], level: Level, stop: string,
): Described {
  const slice = tokens.slice(a, b);
  if (slice.length === 0) return { source: '', open: false, telling: false };
  if (level === 0) {
    return {
      source: slice.map((t) => (t.kind === 'space' ? ' +' : escape(t.text))).join(''), open: false,
      telling: slice.some((t) => t.kind === 'word' || t.kind === 'digits' || strongMark(t)),
    };
  }
  const hasWord = slice.some((t) => t.kind === 'word');
  const from = slice[0].from;
  const to = slice[slice.length - 1].to;
  const own = values.filter((v) => v.from >= from && v.to <= to);
  if (level === 3 && hasWord) {
    const not = stop === '' ? '' : stop === '-' ? '\\-' : escape(stop);
    const any = `[^${CELL}${not}]`;
    // Text starts and ends on something visible: the spaces belong to what surrounds it.
    return { source: `(?! )${any}+?`, open: true, telling: false };
  }
  let source = '';
  let telling = own.length > 0;
  let open = false;
  for (let k = 0; k < slice.length; k++) {
    const token = slice[k];
    const value = own.find((v) => v.from === token.from);
    if (value) {
      source += `(?:${value.source})`;
      while (k < slice.length && slice[k].to < value.to) k++;
      open = false;
      continue;
    }
    if (level >= 2 && token.kind === 'word') {
      // A run of words of any length, however many the example had.
      let end = k;
      while (end + 2 < slice.length && slice[end + 1].kind === 'space' && /word|digits/.test(slice[end + 2].kind) &&
        !own.some((v) => v.from === slice[end + 2].from)) end += 2;
      source += `${WORD}(?: +${WORD})*?`;
      k = end;
      open = true;
      continue;
    }
    if (level >= 2 && token.kind === 'digits') {
      source += '\\d+';
    } else {
      source += shape(token);
    }
    open = false;
    if (strongMark(token)) telling = true;
    if (token.kind === 'digits' && token.text.length >= 3) telling = true;
  }
  return { source, open, telling };
}

/** Everything a rule can look at, for one example. */
interface Case {
  before: string;
  after: string;
  /** Its place in the list, when there are examples enough to see a count. */
  ordinal: number | null;
}

function changedRange(old: Token[], fresh: Token[]): { i: number; j: number; k: number; l: number } {
  let i = 0;
  while (i < old.length && i < fresh.length && old[i].text === fresh[i].text) i++;
  let j = old.length;
  let l = fresh.length;
  while (j > i && l > i && old[j - 1].text === fresh[l - 1].text) {
    j--;
    l--;
  }
  return { i, j, k: i, l };
}

/** Every way to slide a pure insertion or deletion along repeated text: `, x` or `x, `. */
function slides(old: Token[], fresh: Token[]): { i: number; j: number; k: number; l: number }[] {
  const base = changedRange(old, fresh);
  const out = [base];
  let { i, j, k, l } = base;
  if (i === j || k === l) {
    // Slide left while the token entering on the left equals the one leaving on the right.
    const side = i === j ? fresh : old;
    let [a, b] = i === j ? [k, l] : [i, j];
    while (a > 0 && side[a - 1].text === side[b - 1].text && out.length < 4) {
      a--;
      b--;
      i--; j--; k--; l--;
      out.push({ i, j, k, l });
    }
  }
  return out;
}

/** The change with all of the dates and numbers it is a part of: `5.5.` to `05.05.` says nothing without the year. */
function wholeValues(
  { i, j, k, l }: { i: number; j: number; k: number; l: number }, old: Token[], values: Value[],
): { i: number; j: number; k: number; l: number } | null {
  const from = old[i]?.from ?? Infinity;
  const to = j > i ? old[j - 1].to : from;
  let left = 0;
  let right = 0;
  for (const value of values) {
    const touches = j > i ? value.from < to && value.to > from : value.from < from && value.to > from;
    if (!touches || !['date', 'time', 'number'].includes(value.type)) continue;
    while (i - left > 0 && old[i - left].from > value.from) left++;
    while (j + right < old.length && old[j + right].to <= value.to) right++;
  }
  return left + right === 0 ? null : { i: i - left, j: j + right, k: k - left, l: l + right };
}

/** What carries meaning, as opposed to marks: letters, digits and pictures. */
const CONTENT = /[\p{L}\p{N}\p{Extended_Pictographic}]/gu;

const LEVELS: Level[] = [0, 1, 2, 3];
const LEVEL_COST = [0, 0.3, 0.6, 1];

function* candidates(example: Case): Generator<Candidate> {
  const body = example.before;
  const old = tokenize(body);
  const fresh = tokenize(example.after);
  const values = findValues(body).filter((v) =>
    old.some((t) => t.from === v.from) && old.some((t) => t.to === v.to));
  const spans = spansOf(body);

  yield* uniform(body, example.after, old, fresh, spans);

  const ranges = slides(old, fresh);
  const whole = wholeValues(ranges[0], old, values);
  for (const { i, j, k, l } of whole ? [whole, ...ranges] : ranges) {
    const target = k === l ? '' : example.after.slice(fresh[k].from, fresh[l - 1].to);
    // A rewritten paragraph is writing, not a correction to repeat.
    if (target.length > MAX_TARGET || j - i > MAX_TOKENS) continue;
    const explanations = target === '' ? [{ cost: 0, pieces: [] }] : explain(target, old, values, body, i, j, example.ordinal);
    for (const { pieces, cost } of explanations) {
      yield* describeAll(body, old, values, spans, i, j, pieces, cost);
    }
  }
}

/** The same small change in several places of the line: `;` to `,`. */
function* uniform(before: string, after: string, old: Token[], fresh: Token[], spans: Span[]): Generator<Candidate> {
  const { i } = changedRange(old, fresh);
  if (i >= old.length) return;
  for (let size = 1; size <= 3 && i + size <= old.length; size++) {
    const from = before.slice(old[i].from, old[i + size - 1].to);
    if (before.split(from).length < 3 || from.includes(CELL)) continue;
    for (let to = 0; to <= 4 && i + to <= fresh.length; to++) {
      const into = to === 0 ? '' : after.slice(fresh[i].from, fresh[i + to - 1].to);
      if (into === from || before.split(from).join(into) !== after) continue;
      const inside = insideOf(spans, old[i].from, old[i + size - 1].to);
      if (inside === null) continue;
      const typed = (into.match(CONTENT) ?? []).length;
      yield {
        body: { source: `()(${escape(from)})`, output: into === '' ? [] : [{ type: 'typed', text: into }], every: true, inside, open: 0 },
        cost: 1, typed, literal: typed > 0 || /[\p{L}\p{N}]/u.test(from), portable: true, anchored: true, structural: false,
        removes: into === '', reshapes: typed === 0 && !/[\p{L}\p{N}]/u.test(from), gone: from,
      };
      return;
    }
  }
}

function* describeAll(
  body: string, old: Token[], values: Value[], spans: Span[], i: number, j: number, pieces: Piece[], cost: number,
): Generator<Candidate> {
  // The stretch the rule must see: what changed plus everything copied from elsewhere.
  let lo = i;
  let hi = j;
  const cuts = new Set<number>([i, j]);
  const tokenAt = (offset: number, end: boolean): number => {
    const index = old.findIndex((t) => (end ? t.to : t.from) === offset);
    return end ? index + 1 : index;
  };
  for (const piece of pieces) {
    let a: number;
    let b: number;
    if (piece.type === 'copy') [a, b] = [piece.a, piece.b];
    else if (piece.type === 'value') [a, b] = [tokenAt(values[piece.value].from, false), tokenAt(values[piece.value].to, true)];
    else continue;
    lo = Math.min(lo, a);
    hi = Math.max(hi, b);
    cuts.add(a);
    cuts.add(b);
  }
  // A value is cut whole or not at all.
  const bounds = [...cuts].sort((x, y) => x - y);
  const used = (a: number, b: number): boolean => pieces.some((p) =>
    (p.type === 'copy' && p.a <= a && p.b >= b) ||
    (p.type === 'value' && tokenAt(values[p.value].from, false) <= a && tokenAt(values[p.value].to, true) >= b));

  interface Stretch { a: number; b: number; used: boolean; gone: boolean }
  const stretches: Stretch[] = [];
  for (let n = 0; n + 1 < bounds.length; n++) {
    const [a, b] = [bounds[n], bounds[n + 1]];
    stretches.push({ a, b, used: used(a, b), gone: a >= i && b <= j });
  }
  if (stretches.length > 16) return;

  const typedText = pieces.map((p) => (p.type === 'typed' ? p.text : '')).join('');
  const typed = (typedText.match(CONTENT) ?? []).length +
    pieces.filter((p) => p.type === 'count').length;
  const from = old[lo]?.from ?? body.length;
  const to = hi > lo ? old[hi - 1].to : from;
  const inside = insideOf(spans, from, to);
  if (inside === null) return;

  const groupOf = (index: number): number => index + 2;
  const output: Output[] = [];
  stretches.forEach((s, n) => {
    if (s.b <= i) output.push({ type: 'copy', groups: [groupOf(n)], recast: 'same' });
  });
  for (const piece of pieces) {
    if (piece.type === 'typed' || piece.type === 'count') output.push(piece);
    else if (piece.type === 'copy') {
      const groups = stretches.flatMap((s, n) => (s.a >= piece.a && s.b <= piece.b ? [groupOf(n)] : []));
      output.push({ type: 'copy', groups, recast: piece.recast });
    } else {
      const value = values[piece.value];
      const n = stretches.findIndex((s) => old[s.a].from === value.from && old[s.b - 1].to === value.to);
      if (n === -1) return;
      output.push({ type: 'value', group: groupOf(n), valueType: value.type, reading: piece.reading, spelling: piece.spelling });
    }
  }
  stretches.forEach((s, n) => {
    if (s.a >= j) output.push({ type: 'copy', groups: [groupOf(n)], recast: 'same' });
  });

  if (typed > MAX_TYPED) return;

  const lefts = leftSides(body, old, lo, hi === lo);
  const rights = rightSides(old, hi, hi === lo);
  const after = old[hi];
  const deleted = stretches.filter((s) => s.gone && !s.used && old.slice(s.a, s.b).some((t) => t.kind !== 'space'));
  const goneWords = deleted.some((s) => old.slice(s.a, s.b).some((t) => t.kind === 'word' || t.kind === 'digits'));
  const gone = deleted.map((s) => body.slice(old[s.a].from, old[s.b - 1].to)).join(' ').trim();
  const seen = new Set<string>();

  // Inside a link or a piece of code only the very same text is the same thing, unless part of the link is copied.
  const levels = inside === '' || (inside === 'link' && pieces.some((p) => p.type === 'copy')) ? LEVELS : LEVELS.slice(0, 1);
  for (const copied of levels) {
    for (const dropped of levels) {
      if (!goneWords && dropped > 0 && deleted.length > 0) continue;
      if (deleted.length === 0 && dropped !== copied) continue;
      const parts = stretches.map((s, n) => {
        const following = stretches[n + 1] ? old[stretches[n + 1].a] : after;
        const stop = following && following.kind === 'mark' ? following.text[0] : '';
        return describe(old, s.a, s.b, values, s.gone && !s.used ? dropped : copied, stop);
      });
      const core = parts.map((p) => `(${p.source})`).join('');
      if (seen.has(core)) continue;
      seen.add(core);
      const growing = parts.filter((p) => p.open).length;
      if (growing > MAX_OPEN) continue;
      const open = growing > 0;
      const telling = parts.some((p) => p.telling);
      const endsOpen = parts.length > 0 && parts[parts.length - 1].open;
      const literal = goneWords && dropped === 0;
      // Words replaced by typed words mean "this word", never "any word".
      const clash = goneWords && dropped > 0 && typed > 0 ? 5 : 0;
      for (const left of lefts) {
        for (const right of rights) {
          if (endsOpen && right.type === 'none') continue;
          if (open && left.type === 'none') continue;
          if (hi === lo && left.type === 'none' && right.type === 'none') continue;
          if (!telling && left.type === 'none' && right.type === 'none') continue;
          const source = `${left.source}${core}${right.source}`;
          const structural = !telling || open || hi === lo;
          for (const every of left.type === 'start' ? [false] : [true, false]) {
            yield {
              body: { source, output, every, inside, open: growing },
              cost: cost + (telling && !open ? 0 : (left.type === 'none' ? 0.7 : 0) + (right.type === 'none' ? 0.7 : 0)) + LEVEL_COST[copied] + (deleted.length > 0 ? LEVEL_COST[dropped] : 0) + clash + (lo === 0 && copied > 0 && !parts[0]?.telling && left.type === 'none' ? 0.6 : 0) + left.cost + right.cost,
              typed,
              literal,
              portable: telling || left.type === 'mark' || right.type === 'mark' || left.marks,
              anchored: (left.type !== 'none' && right.type !== 'none' && right.type !== 'space') || (telling && !open),
              structural,
              removes: pieces.length === 0,
              reshapes: typed === 0 && !goneWords,
              gone,
            };
          }
        }
      }
    }
  }
}

interface Side {
  type: 'none' | 'mark' | 'start' | 'end' | 'space';
  source: string;
  cost: number;
  marks: boolean;
}

/** What may be asked of the text before the match. */
function leftSides(body: string, old: Token[], lo: number, inserted: boolean): Side[] {
  const out: Side[] = [];
  if (lo === 0) return [{ type: 'start', source: '(^)', cost: 0, marks: false }, { type: 'none', source: '()', cost: 0.15, marks: false }];
  const gap = old[lo - 1]?.kind === 'space';
  const mark = old[gap ? lo - 2 : lo - 1];
  if (mark?.kind === 'mark') {
    const text = escape(mark.text);
    const space = gap ? ' +' : '';
    const count = body.slice(0, old[lo]?.from ?? body.length).split(mark.text).length - 1;
    if (count <= 12) {
      out.push({ type: 'start', source: `(^(?:(?:(?!${text})[^])*${text}){${count}}${space})`, cost: 0.05, marks: true });
    }
    if (mark.text !== CELL) out.push({ type: 'mark', source: `(${text}${space})`, cost: 0.05, marks: true });
  }
  if (gap && inserted) out.push({ type: 'space', source: '( )', cost: 0.12, marks: false });
  out.push({ type: 'none', source: '()', cost: 0.15, marks: false });
  return out;
}

/** What may be asked of the text after it. */
function rightSides(old: Token[], hi: number, inserted: boolean): Side[] {
  if (hi === old.length) return [{ type: 'end', source: '(?=\\s*$)', cost: 0, marks: false }, { type: 'none', source: '', cost: 0.15, marks: false }];
  const gap = old[hi].kind === 'space';
  const mark = old[gap ? hi + 1 : hi];
  const out: Side[] = [];
  if (mark?.kind === 'mark') out.push({ type: 'mark', source: `(?=${gap ? ' +' : ''}${escape(mark.text)})`, cost: 0.05, marks: true });
  if (gap) out.push({ type: 'space', source: '(?= )', cost: 0.12, marks: false });
  if (inserted && old[hi].kind === 'digits') {
    // `v` goes before `1.2.3`, not before any 1.
    let end = hi;
    while (end < old.length && (old[end].kind === 'digits' || (/^[.\-/:]$/.test(old[end].text) && old[end + 1]?.kind === 'digits'))) end++;
    const run = old.slice(hi, end).map((t) => (t.kind === 'digits' ? '\\d+' : escape(t.text))).join('');
    out.push({ type: 'mark', source: `(?=${run}(?![\\d]))`, cost: 0.05, marks: end - hi > 1 });
  }
  out.push({ type: 'none', source: '', cost: 0.15, marks: false });
  return out;
}

// --- Whole lines -----------------------------------------------------------

const markerOf = (prefix: string): string => prefix.replace(/^[ \t]*(?:>[ \t]?)*[ \t]*/, '');

/** `1. ` and `12. ` are one marker. */
const sameMarker = (a: string, b: string): boolean => a.replace(/\d+/, '0') === b.replace(/\d+/, '0');

/** The line after a rule, or null when the rule has nothing to do there. */
export function runRule(rule: Rule, line: string, info: NoteLine, ordinal: number): string | null {
  if (info.kind === 'table') return runOnRow(rule, line, info, ordinal);
  let { prefix, body } = info;
  if (rule.marker) {
    const marker = markerOf(prefix);
    if (!sameMarker(marker, rule.marker.from)) return null;
    prefix = prefix.slice(0, prefix.length - marker.length) + rule.marker.to.replace(/^\d+/, String(ordinal + 1));
  }
  if (rule.body) {
    const next = runBody(rule.body, body, ordinal, spansIn(info));
    if (next === null) return null;
    body = next;
  }
  const out = prefix + body;
  return out === line || out.trim() === '' ? null : out;
}

function runOnRow(rule: Rule, line: string, info: NoteLine, ordinal: number): string | null {
  if (!rule.body || rule.marker) return null;
  const next = runBody(rule.body, info.body, ordinal, spansIn(info));
  if (next === null) return null;
  const fresh = next.split(CELL);
  const row = cells(line);
  if (fresh.length !== row.length) return null;
  let out = line;
  for (let c = row.length - 1; c >= 0; c--) {
    if (fresh[c] === row[c].text) continue;
    if (rule.column !== -1 && c !== rule.column) return null;
    // An empty cell may be `||` or ten spaces wide: the text gets one on each side.
    out = row[c].text === ''
      ? `${out.slice(0, row[c].room.from)} ${fresh[c]} ${out.slice(row[c].room.to)}`
      : out.slice(0, row[c].from) + fresh[c] + out.slice(row[c].to);
  }
  return out === line ? null : out;
}

// --- Learning --------------------------------------------------------------

/** Lines a rule is tried on before the best ones are run on the whole note: the nearest. */
const MAX_GROUP = 120;

interface Scored {
  rule: Rule;
  score: number;
  candidate: Candidate | null;
}

/**
 * The rules that explain `examples` (oldest first, the last one counts most)
 * and the lines of the note each would change, best first.
 *
 * `lines` is the note as it is now, with the examples already edited.
 */
export function learn(lines: readonly string[], examples: readonly Example[], options: LearnOptions = {}): Suggestion[] {
  const now = options.now ?? (() => Date.now());
  if (examples.length === 0) return [];

  const original = [...lines];
  for (const example of examples) original[example.line] = example.before;
  const note = readNote(original);
  const deadline = now() + (options.budget ?? 120);
  let hurried = false;
  const last = examples[examples.length - 1];
  const home = note[last.line];
  if (!home || home.kind === 'blank' || home.kind === 'fixed') return [];
  if (examples.some((e) => note[e.line].kind !== home.kind)) return [];

  const done = new Set(examples.map((e) => e.line));
  // A correction that took no word away never takes one from another line.
  const keepsWords = !examples.some((e) => losesWords(e.before, e.after));
  // Nor a figure: in 12/12/2024 nothing tells the day from the month, and the day written twice looks the same.
  const keepsFigures = !examples.some((e) => losesFigures(e.before, e.after));
  const ordinals = new Map<number, number>();
  const counts = new Map<string, number>();
  note.forEach((line, i) => {
    const n = counts.get(line.group) ?? 0;
    ordinals.set(i, n);
    counts.set(line.group, n + 1);
  });
  const ordinalOf = (i: number): number => ordinals.get(i) ?? 0;

  // The example as marker and text.
  let marker: Rule['marker'] = null;
  let column = -1;
  let current: Case;
  if (home.kind === 'table') {
    const before = cells(last.before);
    const after = cells(last.after);
    if (before.length !== after.length) return [];
    const changed = before.flatMap((cell, c) => (cell.text === after[c].text ? [] : [c]));
    if (changed.length !== 1) return [];
    column = changed[0];
    current = { before: home.body, after: after.map((c) => c.text).join(CELL), ordinal: examples.length > 1 ? ordinalOf(last.line) : null };
  } else {
    const plain = home.kind === 'code' || home.kind === 'property';
    const after = plain ? { prefix: '', body: last.after, kind: home.kind } : splitLine(last.after);
    const from = markerOf(home.prefix);
    const to = markerOf(after.prefix);
    if (after.body.trim() === '') return [];
    if (from !== to) {
      // Ticking a box says something about that task, not about the others.
      if (from.replace(/\[.\]/, '[ ]') === to.replace(/\[.\]/, '[ ]')) return [];
      if (!sameMarker(from, to)) marker = { from, to };
    }
    current = { before: home.body, after: after.body, ordinal: examples.length > 1 ? ordinalOf(last.line) : null };
  }

  const near = note.flatMap((line, i) => (line.group === home.group && !done.has(i) ? [i] : []));
  const sample = near.length <= MAX_GROUP ? near : closest(near, last.line, MAX_GROUP);
  const others = note.flatMap((line, i) =>
    (line.group !== home.group && comparable(line.kind, home.kind) && !done.has(i) ? [i] : []));
  const otherSample = others.length <= MAX_GROUP ? others : closest(others, last.line, MAX_GROUP);

  // How wide a cell was left says nothing: some editors line the bars up again.
  const same = home.kind === 'table'
    ? (a: string | null, b: string): boolean => a !== null && rowBody(a) === rowBody(b)
    : (a: string | null, b: string): boolean => a === b;
  const fits = (rule: Rule): boolean => examples.every((e) =>
    same(runRule(rule, e.before, note[e.line], ordinalOf(e.line)), e.after));

  const scored: Scored[] = [];
  const base = { kind: home.kind, marker, column };
  if (current.before === current.after) {
    if (!marker) return [];
    const rule: Rule = { ...base, body: null, portable: false, structural: true, marksOnly: false };
    if (fits(rule)) scored.push({ rule, score: 0, candidate: null });
  } else {
    const seen = new Set<string>();
    let tried = 0;
    for (const candidate of candidates(current)) {
      if (++tried % 8 === 0 && now() > deadline) {
        hurried = true;
        break;
      }
      const key = `${candidate.body.source}\u0001${JSON.stringify(candidate.body.output)}\u0001${String(candidate.body.every)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const rule: Rule = { ...base, body: candidate.body, portable: candidate.portable, structural: candidate.structural || marker !== null,
        marksOnly: candidate.reshapes && !candidate.body.output.some((o) => o.type === 'value') };
      if (!fits(rule)) continue;
      let changed = 0;
      let seenLines = 0;
      const late = (): boolean => ++seenLines % 32 === 0 && now() > deadline;
      for (const i of sample) if (late()) break; else if (runRule(rule, original[i], note[i], ordinalOf(i)) !== null) changed++;
      if (!rule.structural || rule.portable) {
        for (const i of otherSample) if (late()) break; else if (applies(rule, note[i], home) && runRule(rule, original[i], note[i], ordinalOf(i)) !== null) changed++;
      }
      if (changed === 0) continue;
      scored.push({ rule, candidate, score: changed });
    }
    const most = Math.max(1, ...scored.map((s) => s.score));
    for (const s of scored) s.score = (4 * s.score) / most - (s.candidate?.cost ?? 0);
  }
  scored.sort((a, b) => b.score - a.score);

  // The winners, run on the whole note. Rules that change the same lines the same way are one reading.
  const out: Suggestion[] = [];
  const limit = options.limit ?? 3;
  for (const { rule, candidate, score } of scored.slice(0, 60)) {
    // Another reading has to be nearly as good to be worth a look.
    if (out.length > 0 && score < scored[0].score - 2) break;
    if (out.length >= limit || (out.length > 0 && now() > deadline + 40)) break;
    const changes: LineChange[] = [];
    let inGroup = 0;
    let stopped = false;
    let destroys = false;
    // 15:00 becomes 3:00 PM without losing anything.
    const tellsTime = rule.body?.output.some((o) => o.type === 'value' && o.valueType === 'time') ?? false;
    note.forEach((line, i) => {
      if (destroys) return;
      if (stopped || (i % 64 === 63 && now() > deadline + 200)) {
        stopped = true;
        return;
      }
      if (done.has(i) || !applies(rule, line, home)) return;
      const after = runRule(rule, original[i], line, ordinalOf(i));
      if (after === null) return;
      if (keepsWords && losesWords(original[i], after)) destroys = true;
      if (keepsFigures && !tellsTime && losesFigures(original[i], after)) destroys = true;
      if (rule.body?.inside === '' && recastsSpans(original[i], after)) return;
      if (home.kind === 'property' && !safeProperty(original[i], after, last)) return;
      changes.push({ line: i, before: original[i], after });
      if (line.group === home.group) inGroup++;
    });
    // Half a list is worse than none.
    if (stopped) break;
    if (destroys || changes.length === 0) continue;
    const gone = candidate?.gone ?? '';
    const came = rule.body?.output.map((o) => (o.type === 'typed' ? o.text : '')).join('') ?? '';
    const why: Evidence = {
      examples: examples.length, changes: changes.length, coverage: near.length === 0 ? 0 : inGroup / near.length, kind: home.kind,
      typed: candidate?.typed ?? 0, literal: candidate?.literal ?? false, anchored: candidate?.anchored ?? false,
      structural: rule.structural, marker: rule.marker !== null,
      value: rule.body?.output.some((o) => o.type === 'value') ?? false,
      removes: candidate?.removes ?? false, reshapes: candidate?.reshapes ?? false,
      slight: isSlight(last.before, last.after),
      special: /\p{L}/u.test(gone) && /[^\p{L}\s'’.,;:!?]/u.test(gone.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')),
      typo: isTypo(gone, came),
      figure: /\d/.test(came) || (last.after.match(/\d/g) ?? []).length < (last.before.match(/\d/g) ?? []).length &&
        rule.body?.output.some((o) => o.type === 'value' && o.valueType === 'number') === true,
      drops: losesWords(last.before, last.after) && !/\p{L}/u.test(came) && !rule.body?.output.some((o) => o.type === 'copy' && o.recast.startsWith('initial')),
      bounded: /^\s*[^\p{L}\p{N}\s]|[^\p{L}\p{N}\s]\s*$/u.test(gone),
      grouped: rule.body?.output.some((o) => o.type === 'value' && o.spelling.startsWith('grouped')) === true && !/[.,]\d{3}/.test(last.before),
    };
    // The same changes on fewer lines is not another reading: lines can be taken out one by one.
    const known = out.some((s) => {
      const after = new Map(s.changes.map((c) => [c.line, c.after]));
      return changes.every((c) => after.get(c.line) === c.after);
    });
    if (known) continue;
    // 5/6 is May or June: with two answers for one line, it is the user who has to ask.
    if (out[0]?.why.value) {
      const first = new Map(out[0].changes.map((c) => [c.line, c.after]));
      const missed = out[0].changes.length - changes.filter((c) => first.has(c.line)).length;
      // Unless some other line can only be read one way: 25/6 is June for all of them.
      if (missed === 0 && changes.some((c) => first.has(c.line) && first.get(c.line) !== c.after)) out[0].hint = false;
    }
    out.push({
      changes, rule,
      why,
      // Out of time, the best reading may be one that was not looked at.
      hint: !hurried && worthAHint(why),
    });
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

/** Whether some letter of the line is gone. */
const losesWords = (before: string, after: string): boolean => loses(before, after, /\p{L}/gu);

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

const PROPERTY = /^\s*(?:- +|[^\s:#][^:]*:(?: +|$))?/;
const isText = (value: string): boolean => !/^(?:[\d.,:/TZ+-]+|true|false|yes|no|on|off|null|~|)$/i.test(value.trim());

/**
 * Whether a property still says something of the same kind: `title: "A: b"`
 * needs its quotes, and a date is not a name to put between brackets.
 */
function safeProperty(before: string, after: string, example: Example): boolean {
  const value = (line: string): string => line.replace(PROPERTY, '').trim();
  const [old, fresh] = [value(before), value(after)];
  if (isText(old) !== isText(value(example.before))) return false;
  if (/^(["']).*\1$/.test(fresh)) return !fresh.slice(1, -1).includes(fresh[0]);
  if (/^["']/.test(old) && !isText(fresh)) return false;
  return !/^[[\]{}>|*&!%#`@,?"']|: |:$| #/.test(fresh) || (old === fresh);
}

function closest(list: number[], line: number, size: number): number[] {
  return [...list].sort((a, b) => Math.abs(a - line) - Math.abs(b - line)).slice(0, size).sort((a, b) => a - b);
}

/** Kinds a rule about words, dates or marks can cross between. */
function comparable(kind: LineKind, home: LineKind): boolean {
  if (kind === home) return kind !== 'property' && kind !== 'code';
  const prose = new Set<LineKind>(['text', 'bullet', 'number', 'task', 'heading', 'quote']);
  return prose.has(kind) && prose.has(home);
}

function applies(rule: Rule, line: NoteLine, home: NoteLine): boolean {
  if (line.group === home.group) return true;
  if (home.kind === 'table' || !rule.portable) return false;
  if (rule.structural || rule.marksOnly) return line.kind === home.kind && markerOf(line.prefix).replace(/\d+/, '0').replace(/\[.\]/, '') === markerOf(home.prefix).replace(/\d+/, '0').replace(/\[.\]/, '');
  return comparable(line.kind, home.kind);
}

/** True when nothing but a space or a sentence mark came or went. */
function isSlight(before: string, after: string): boolean {
  const bare = (text: string): string => text.replace(/[\s.,;:!?]+/g, '');
  return bare(before) === bare(after);
}

/**
 * Is this worth a small label nobody asked for? Tuned on 4,000 corrections
 * people made in public notes: after one word is swapped in prose, the same
 * word elsewhere is right far too seldom to bring it up.
 */
export function worthAHint(why: Evidence): boolean {
  if (why.examples >= 2) return !why.slight || why.coverage >= 0.5;
  // From one line, only what is the same thing written another way, or a list whose lines nearly all have the same shape.
  if (why.figure || (why.grouped && why.kind !== 'table')) return false;
  if (why.value) return true;
  if (why.slight || why.marker || why.kind === 'heading' || why.kind === 'property') return false;
  if (why.literal) return why.typo || why.special;
  if (why.typed > 0 || (why.drops && !why.bounded)) return false;
  if (why.structural) return why.coverage >= 0.6 && why.changes >= 2 && why.kind !== 'text';
  return why.reshapes;
}

/** `Goverment` and `Government`, `github` and `GitHub`; not `Monday` and `Sunday`, nor `apple` and `apples`. */
function isTypo(before: string, after: string): boolean {
  if (!/^[\p{L}'’ -]{4,}$/u.test(before) || !/^[\p{L}'’ -]{4,}$/u.test(after.trim())) return false;
  const [a, b] = [before, after.trim()].map((text) => text.toLowerCase());
  if (a === b) return true;
  if (a.startsWith(b) || b.startsWith(a) || a.endsWith(b) || b.endsWith(a)) return false;
  let start = 0;
  while (a[start] === b[start]) start++;
  let end = 0;
  while (end < Math.min(a.length, b.length) - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;
  const [x, y] = [a.slice(start, a.length - end), b.slice(start, b.length - end)];
  if (x.length === 2 && y.length === 2) return x[0] === y[1] && x[1] === y[0];
  return Math.min(a.length, b.length) >= 5 && x.length <= 1 && y.length <= 1;
}
