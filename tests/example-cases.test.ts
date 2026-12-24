/**
 * What a person would expect, case by case: the line as it was, the line as it
 * was left, the rest of the note, what the first proposal has to say, and
 * whether it is likely enough to be offered without being asked for.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { learn } from '../src/example/learn.ts';

type Case = [name: string, before: string, after: string, rest: string[], expected: string[], label: boolean];

const run = ([, before, after, rest]: Case): { after: string[]; hint: boolean } => {
  const [first] = learn([after, ...rest], [{ line: 0, before, after }]);
  return { after: first?.changes.map((c) => c.after) ?? [], hint: first?.hint ?? false };
};

const check = (cases: Case[]): void => {
  for (const one of cases) {
    const got = run(one);
    assert.deepEqual(got.after, one[4], `${one[0]}: ${one[1]} -> ${one[2]}`);
    assert.equal(got.hint, one[5], `${one[0]}: label`);
  }
};

test('a new shape for the same facts is offered', () => check([
  ['date', '- 3/12/2024 Rent', '- 2024-03-12 Rent', ['- 11/9/2024 Dentist'], ['- 2024-11-09 Dentist'], true],
  ['date in words', '- April 4, 2024 Rent', '- 2024-04-04 Rent', ['- May 14, 2024 Gym', '- June 25, 2024 Bus'], ['- 2024-05-14 Gym', '- 2024-06-25 Bus'], true],
  ['Spanish date', '- 5 de mayo de 2024 Pagar', '- 2024-05-05 Pagar', ['- 14 de abril de 2024 Cita'], ['- 2024-04-14 Cita'], true],
  ['padded date', '- 5.5.2024 Miete', '- 05.05.2024 Miete', ['- 14.4.2024 Arzt'], ['- 14.04.2024 Arzt'], true],
  ['full year', '- 13/3/24 Rent', '- 13/3/2024 Rent', ['- 14/3/24 Gym'], ['- 14/3/2024 Gym'], true],
  ['name', '- Ana Ruiz: Madrid', '- Ruiz, Ana (Madrid)', ['- Bo Lee: Oslo'], ['- Lee, Bo (Oslo)'], true],
  ['bold label', '- Milk: 2 bottles', '- **Milk**: 2 bottles', ['- Bread: 1 loaf', '- Eggs: 12'], ['- **Bread**: 1 loaf', '- **Eggs**: 12'], true],
  ['money', '- $1,200.50', '- 1200.50 USD', ['- $89.00', '- $1,000'], ['- 89.00 USD', '- 1000 USD'], true],
  ['link alias', '- [[Ana Ruiz]] called', '- [[Ana Ruiz|Ana]] called', ['- [[Bo Lee]] wrote', '- [[Cy Fox]] left'], ['- [[Bo Lee|Bo]] wrote', '- [[Cy Fox|Cy]] left'], true],
]));

test('capitals change around links, code and addresses, not inside them', () => check([
  ['upper', '- For pop-up windows, show it', '- FOR POP-UP WINDOWS, SHOW IT', ['- Use the `icon` of [[My note|mine]]', '- See [docs](https://a.org/b) and #tag'],
    ['- USE THE `icon` OF [[My note|mine]]', '- SEE [DOCS](https://a.org/b) AND #tag'], true],
  ['upper, with a link in the example', '- Ask [[Ana Ruiz]] about it', '- ASK [[Ana Ruiz]] ABOUT IT', ['- Read [[The book]] again'], ['- READ [[The book]] AGAIN'], false],
  ['upper, code and all', '- Use the `a-b` channel', '- USE THE `A-B` CHANNEL', ['- Set the `c-d` option', '- Set the `c-d` or `C-D` option', '- See the [docs](c-d/e) page'], [], false],
]));

test('a fact put right in one line is a fact about that line', () => {
  const quiet: [string, string, string[]][] = [
    ['- Ana: dishes', '- Bo: dishes', ['- Ana: laundry', '- Ana: cooking']],
    ['- Gym on Monday', '- Gym on Friday', ['- Class on Monday', 'Every Monday is hard.']],
    ['She lives in Madrid now.', 'She lives in Lisbon now.', ['The Madrid office is closed.', 'Madrid is hot.']],
    ['- Q1: yes', '- Q1: no', ['- Q2: yes']],
    ['| Milk | 2 |', '| Milk | 3 |', ['| Eggs | 2 |', '| Jam | 2 |']],
    ['- 9:00 Standup', '- 9:30 Standup', ['- 10:00 Review', '- 11:00 Lunch']],
    ['- Dune (1964)', '- Dune (1965)', ['- Emma (1964)', '- It (1964)']],
    ['- [[2026-03-12]] call', '- [[2026-03-13]] call', ['- [[2026-03-12]] pay']],
    ['- Milch kaufen', '- Milch', ['- Brot backen', '- Anna anrufen']],
    ['- 牛乳を買う', '- 牛乳', ['- パンを買う', '- 卵を買う']],
    ['- [ ] Call Ana 📅 2026-03-12', '- [ ] Call Ana today 📅 2026-03-12', ['- [ ] Pay rent 📅 2026-03-14']],
    ['- 3/12/2024', '- 5/6/24', ['- 4/13/2024', '- 7/18/2024']],
  ];
  for (const [before, after, rest] of quiet) {
    assert.equal(run(['', before, after, rest, [], false]).hint, false, `${before} -> ${after}`);
  }
});

test('a date that does not exist is never written', () => {
  const cases: [string, string, string[]][] = [
    ['- 12/12/2024 A', '- 2024-12-12 A', ['- 25/6/2024 B', '- 7/8/2024 C', '- 6/25/2024 D']],
    ['- 3/3/2024 A', '- 2024-03-03 A', ['- 25/6/2024 B', '- 6/25/2024 D']],
    ['- 5.5.2024 A', '- 05.05.2024 A', ['- 14.4.2024 B']],
  ];
  for (const [before, after, rest] of cases) {
    const [first] = learn([after, ...rest], [{ line: 0, before, after }]);
    for (const { after: text } of first?.changes ?? []) {
      const [, m, d] = /\d{4}-(\d\d)-(\d\d)/.exec(text) ?? [null, '1', '1'];
      assert.ok(Number(m) <= 12 && Number(d) <= 31, `${before} -> ${after}: ${text}`);
    }
  }
  // The same figures twice: neither of them may take the place of the other.
  for (const { changes } of learn(['- Ana (10-10)', '- 12-31 Bo'], [{ line: 0, before: '- 10-10 Ana', after: '- Ana (10-10)' }])) {
    assert.match(changes[0].after, /12-31|31-12/);
  }
});

test('emoji neither stop the search nor are cut in two', { timeout: 5000 }, () => {
  const cases: [string, string, string[]][] = [
    ['- [ ] Call Ana 📅 2026-03-12', '- [ ] Call Ana today 📅 2026-03-12', []],
    ['- Milk🥛', '- Milk, eggs🥛', ['- Tea🍵']],
    ['- 🔥 Milk', '- hot 🔥 Milk', ['- 🔥 Tea', '- 👩‍👩‍👧 Trip']],
    ['Great day 🎉', 'Great day today 🎉', ['Bad day 🎉']],
    ['- 🥛 Milk: 2', '- 🥛 **Milk**: 2', ['- 🍞 Bread: 1', '- 🥚 Eggs: 12']],
  ];
  for (const [before, after, rest] of cases) {
    const start = performance.now();
    for (const reading of learn([after, ...rest], [{ line: 0, before, after }])) {
      for (const change of reading.changes) assert.ok(change.after.isWellFormed(), change.after);
    }
    assert.ok(performance.now() - start < 1000, before);
  }
});
