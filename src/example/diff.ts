/** The words that go and come between two versions of a line, for showing them. */

export interface Part {
  type: 'same' | 'gone' | 'new';
  text: string;
}

// A date, a price or a time is one piece: half of one in common says nothing.
const PIECES = /\d+(?:[/.:,-]\d+)+|[\p{L}\p{M}\p{N}]+|\s+|[^]/gu;
/** Past this many pieces on each side, only the ends are compared. */
const MAX = 300;

export function diff(before: string, after: string): Part[] {
  const a = before.match(PIECES) ?? [];
  const b = after.match(PIECES) ?? [];
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let end = 0;
  while (end < a.length - start && end < b.length - start && a[a.length - 1 - end] === b[b.length - 1 - end]) end++;

  const out: Part[] = [];
  const add = (type: Part['type'], text: string): void => {
    if (text === '') return;
    const last = out[out.length - 1];
    if (last?.type === type) last.text += text;
    else out.push({ type, text });
  };
  add('same', a.slice(0, start).join(''));
  const x = a.slice(start, a.length - end);
  const y = b.slice(start, b.length - end);
  if (x.length > MAX || y.length > MAX) {
    add('gone', x.join(''));
    add('new', y.join(''));
  } else {
    // Longest common run of pieces, kept whole: what goes is shown before what comes.
    const table = Array.from({ length: x.length + 1 }, () => new Uint16Array(y.length + 1));
    for (let i = x.length - 1; i >= 0; i--) {
      for (let j = y.length - 1; j >= 0; j--) {
        table[i][j] = x[i] === y[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
      }
    }
    let i = 0;
    let j = 0;
    let gone = '';
    let fresh = '';
    const flush = (): void => {
      add('gone', gone);
      add('new', fresh);
      gone = '';
      fresh = '';
    };
    while (i < x.length || j < y.length) {
      // A lone space or comma in common is not worth breaking the change in two.
      if (i < x.length && j < y.length && x[i] === y[j]) {
        if (/[\p{L}\p{N}]/u.test(x[i]) || (gone === '' && fresh === '')) {
          flush();
          add('same', x[i]);
        } else {
          gone += x[i];
          fresh += y[j];
        }
        i++;
        j++;
      } else if (j >= y.length || (i < x.length && table[i + 1][j] >= table[i][j + 1])) {
        gone += x[i++];
      } else {
        fresh += y[j++];
      }
    }
    flush();
  }
  add('same', a.slice(a.length - end).join(''));
  return out;
}

/** The one stretch of `before` that has to be replaced to get `after`. */
export function smallestChange(before: string, after: string): { from: number; to: number; insert: string } {
  let from = 0;
  while (from < before.length && from < after.length && before[from] === after[from]) from++;
  let end = 0;
  while (end < before.length - from && end < after.length - from &&
    before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
  // Never half of an emoji.
  if (from > 0 && /[\ud800-\udbff]/.test(before[from - 1])) from--;
  if (end > 0 && /[\udc00-\udfff]/.test(before[before.length - end] ?? '')) end--;
  return { from, to: before.length - end, insert: after.slice(from, after.length - end) };
}
