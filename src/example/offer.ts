/**
 * Works out what to offer from what the user has just corrected.
 * Separate from the editor so that it can be tested without one.
 */
import { type EditorState, StateEffect, StateField } from '@codemirror/state';

import { type LineChange, type Suggestion, learn } from './learn.ts';
import { smallestChange } from './diff.ts';
import { applied, examplesIn, watchField } from './watch.ts';

export interface Offer {
  /** The line that was corrected, from 0. */
  line: number;
  /** Tells one correction from another, so that a closed offer does not come back. */
  key: string;
  readings: Suggestion[];
  /** Which reading is on show. */
  index: number;
  /** `label` is a few words next to the line; `preview` shows every change in its place. */
  stage: 'label' | 'preview';
  /** Lines the user took out, from 0. */
  skipped: ReadonlySet<number>;
}

export const setOffer = StateEffect.define<Offer | null>();

export const offerField = StateField.define<Offer | null>({
  create: () => null,
  update(offer, tr) {
    let now = tr.docChanged ? null : offer;
    for (const effect of tr.effects) if (effect.is(setOffer)) now = effect.value;
    return now;
  },
});

export const keptChanges = (offer: Offer): LineChange[] =>
  offer.readings[offer.index].changes.filter((change) => !offer.skipped.has(change.line));

/** A bracket or a pair of marks opened and not closed, or a space at the end: the user is still at it. */
export function unfinished(before: string, after: string): boolean {
  const loose = (text: string): boolean =>
    (text.split('[').length !== text.split(']').length) || (text.split('(').length !== text.split(')').length) ||
    text.split('**').length % 2 === 0 || text.split('`').length % 2 === 0 || text.split('==').length % 2 === 0 ||
    text.split('~~').length % 2 === 0;
  return (loose(after) && !loose(before)) || (/\s$/.test(after) && !/\s$/.test(before));
}

/** Notes longer than this are left alone until the user asks. */
const MAX_LINES = 20_000;

/**
 * What to offer now, or null. Asked for by the user (`asked`), any reading
 * will do; unasked, only one likely enough to be worth the interruption.
 */
export function findOffer(state: EditorState, asked: boolean, budget = asked ? 1000 : 120): Offer | null {
  const examples = examplesIn(state);
  const last = examples[examples.length - 1];
  if (!last || unfinished(last.before, last.after)) return null;
  if (!asked && state.doc.lines > MAX_LINES) return null;
  const lines = state.doc.toString().split('\n');
  const end = performance.now() + budget;
  // Three corrections say more than one, if they are the same correction.
  for (let n = Math.min(3, examples.length); n >= 1; n--) {
    // All the tries share the time, and the last one always has some left.
    const left = Math.max(1, end - performance.now());
    const readings = learn(lines, examples.slice(-n), { budget: n > 1 ? left / 2 : left });
    if (readings.length === 0) continue;
    if (!asked && !readings[0].hint) return null;
    return {
      line: last.line, key: `${last.before}\u0001${last.after}`, readings,
      index: 0, stage: asked ? 'preview' : 'label', skipped: new Set(),
    };
  }
  return null;
}

/** The edit that makes the changes, or null when a line no longer says what it said. */
export function editFor(state: EditorState, changes: readonly LineChange[]): { from: number; to: number; insert: string }[] | null {
  const out: { from: number; to: number; insert: string }[] = [];
  for (const change of changes) {
    if (change.line >= state.doc.lines) return null;
    const line = state.doc.line(change.line + 1);
    if (line.text !== change.before) return null;
    const { from, to, insert } = smallestChange(change.before, change.after);
    out.push({ from: line.from + from, to: line.from + to, insert });
  }
  return out;
}

export { applied, watchField };
