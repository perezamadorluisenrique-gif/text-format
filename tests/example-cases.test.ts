/**
 * What a person would expect, case by case: the line as it was, the line as it
 * was left, the rest of the note, what the first proposal has to say, and
 * whether it is likely enough to be offered without being asked for.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

import { learn as learnInTime } from '../src/example/learn.ts';

// A busy machine is not what these cases are about; the time an answer takes has its own.
const learn = (lines: string[], examples: Parameters<typeof learnInTime>[1]): ReturnType<typeof learnInTime> =>
  learnInTime(lines, examples, { budget: 5000 });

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

/** Every line the first proposal would touch, and what it would say; whether there is a label does not matter here. */
const first = (before: string, after: string, rest: string[]): string[] => run(['', before, after, rest, [], false]).after;

test('one date put right says nothing about the others, and never makes a month 21', () => {
  assert.deepEqual(first('- 2024-03-12 Rent', '- 2024-12-03 Rent', ['- 2024-03-21 Gym']), []);
  assert.deepEqual(first('- [ ] A 📅 2026-03-05', '- [ ] A 📅 2026-05-03', ['- [ ] B 📅 2026-07-19']), []);
  assert.equal(run(['', '- 2024-03-04 A', '- 2024-04-03 A', ['- 2024-05-06 B'], [], false]).hint, false);
});

test('marking one item, or swapping one word, gets no label', () => {
  const cases: [string, string, string[]][] = [
    ['- Milk', '- ~~Milk~~', ['- Bread', '- Eggs']],
    ['- [ ] Buy milk', '- [ ] **Buy milk**', ['- [ ] Call Ana', '- [ ] Pay rent']],
    ['- Buy good milk', '- Buy *good* milk', ['- Call Ana about the trip']],
    ['- [ ] Alpha report', '- [ ] [[Alpha]] report', ['- [ ] Buy milk', '- [ ] Call mum']],
    ['- Ana, Bo', '- Bo, Ana', ['- Cy, Di', '- Ed, Flo']],
    ['- Call Ana, urgent', '- Call Ana', ['- Buy milk, bread', '- Pay rent, gas']],
    ['- went to rome', '- went to Rome', ['- went to work', '- went to bed']],
    ['I came form Rome', 'I came from Rome', ['Fill the form today']],
    ['- good advise', '- good advice', ['- I advise you']],
    ['- Email Marie', '- Email Maria', ['- Marie Curie book']],
  ];
  for (const [before, after, rest] of cases) assert.equal(run(['', before, after, rest, [], false]).hint, false, `${before} -> ${after}`);
});

test('a link is only treated like one of its kind', () => {
  assert.deepEqual(first('- [[Ana Ruiz]] x', '- [[Ana Ruiz|Ana]] x', ['- [[Bo Lee|B]] y', '- [[Cy Fox#Bio]] z', '- [[Di Orr]] w']), ['- [[Di Orr|Di]] w']);
  assert.deepEqual(first('- [[Ana Ruiz|Ana]] x', '- Ana x', ['- [[Bo Lee|Bo]] y', '- [[Cy Fox]] z']), ['- Bo y']);
  assert.deepEqual(first('- [[Ana Ruiz]] x', '- Ana Ruiz x', ['- [[Bo Lee]] y', '- [[Cy Fox|Cy]] z', '- ![[pic.png]] w']), ['- Bo Lee y']);
  assert.deepEqual(first('- [Ana](Ana.md)', '- [[Ana]]', ['- [Bo](Bo.md)', '- [Site](https://a.org)']), ['- [[Bo]]']);
  assert.deepEqual(first('- Docs: https://a.org/x', '- [Docs](https://a.org/x)', ['- Help: https://b.org', '- Note: call Ana']), ['- [Help](https://b.org)']);
  assert.deepEqual(first('- [[Ana Ruiz|Ana]] x', '- [[Ana Ruiz]] x', ['- [[Bo Lee|Bo]] y']), ['- [[Bo Lee]] y']);
});

test('what has to stay at the end of a line stays there', () => {
  assert.deepEqual(first('- Ana Ruiz', '- Ruiz, Ana', ['- Bo Lee ^b2', '- Cy Fox']), ['- Fox, Cy']);
  assert.deepEqual(first('- [ ] Ana Ruiz', '- [ ] Ruiz, Ana', ['- [ ] Bo Lee 📅 2024-03-12', '- [ ] Cy Fox']), ['- [ ] Fox, Cy']);
  assert.deepEqual(first('- Milk', '- ~~Milk~~', ['- Tea ^t1', '- Jam']), ['- ~~Jam~~']);
  assert.deepEqual(first('- Milk', '- Milk ✅', ['- Bread ^b2']), []);
});

test('an empty cell teaches about empty cells, and a number about numbers', () => {
  const table = (rows: string[]): string[] => learn(['| N | S |', '|---|---|', ...rows], [{ line: 2, before: '| a |  |', after: rows[0] }])[0]?.changes.map((c) => c.after) ?? [];
  assert.deepEqual(table(['| a | yes |', '| b | no |', '| c |  |']).map((row) => row.replace(/ +/g, ' ')), ['| c | yes |']);
  const priced = learn(['| N | P |', '|---|---|', '| a | $2.5 |', '| b | 1 |', '| c | n/a |'], [{ line: 2, before: '| a | 2.5 |', after: '| a | $2.5 |' }]);
  assert.deepEqual(priced[0].changes.map((c) => c.after), ['| b | $1 |']);
});

test('properties keep their type, and indented code is code', () => {
  const [quoted] = learn(['---', 'title: "Dune"', 'author: Herbert', 'tags: [a, b]', '---'], [{ line: 1, before: 'title: Dune', after: 'title: "Dune"' }]);
  assert.deepEqual(quoted.changes.map((c) => c.after), ['author: "Herbert"']);
  assert.deepEqual(first('Met on 3/26/2024.', 'Met on 2024-03-26.', ['', '    x = 3/25/2024', '', '- a', '', '    on 3/27/2024']), ['    on 2024-03-27']);
});

test('a number and its unit, a version and its v', () => check([
  ['unit', '- Run 5km', '- Run 5 km', ['- Swim 2km', '- Bike 20km ride', '- Lift 5kg'], ['- Swim 2 km', '- Bike 20 km ride'], true],
  ['degrees', '- Mon 20C', '- Mon 20°C', ['- Tue 22C'], ['- Tue 22°C'], true],
  ['version', '- v1.2.0 fix', '- 1.2.0 fix', ['- v1.3.0 add', '- very good'], ['- 1.3.0 add'], false],
  ['compact date', '- 20240312 A', '- 2024-03-12 A', ['- 20241105 B', '- 20249999 C'], ['- 2024-11-05 B'], true],
  ['ordinal', '- March 3rd, 2024 A', '- March 3, 2024 A', ['- April 22nd, 2024 B', '- big, red'], ['- April 22, 2024 B'], false],
  ['not a time', '- 9:30 Standup', '- 9:30 AM Standup', ['- 14:15 Review'], ['- 2:15 PM Review'], true],
]));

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
    for (const reading of learnInTime([after, ...rest], [{ line: 0, before, after }])) {
      for (const change of reading.changes) assert.ok(change.after.isWellFormed(), change.after);
    }
    assert.ok(performance.now() - start < 1000, before);
  }
});

test('the examples of the guide are true, and get the label in a list, save for the link taken away', () => {
  const guide = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  const table = guide.slice(guide.indexOf('| You change |')).split('\n\n')[0].split('\n').slice(2);
  assert.equal(table.length, 5);
  for (const row of table) {
    const [before, after, old, fresh] = Array.from(row.matchAll(/`([^`]+)`/g), ([, text]) => text);
    const rest = ['', '', ''].map(() => `- ${old}`);
    const [first] = learn([`- ${after}`, ...rest], [{ line: 0, before: `- ${before}`, after: `- ${after}` }]);
    assert.deepEqual(first?.changes.map((c) => c.after), rest.map(() => `- ${fresh}`), row);
    assert.equal(first.hint, !before.startsWith('['), row);
  }
});

test('a full stop, another bullet or another level of heading is not offered', () => check([
  ['full stop', '- Milk.', '- Milk', ['- Eggs.', '- Jam.'], ['- Eggs', '- Jam'], false],
  ['comma', '- Milk, eggs', '- Milk eggs', ['- Jam, tea', '- Oil, rye'], ['- Jam tea', '- Oil rye'], false],
  ['bullet', '- Milk', '* Milk', ['- Eggs', '- Jam'], ['* Eggs', '* Jam'], false],
  ['level', '## Milk', '### Milk', ['## Eggs', '## Jam'], ['### Eggs', '### Jam'], false],
  ['order in a heading', '## Ana Ruiz (Madrid)', '## Madrid: Ana Ruiz', ['## Bo Lee (Oslo)', '## Cy Fox (Rome)'], ['## Oslo: Bo Lee', '## Rome: Cy Fox'], false],
  ['another time too', '- 14:30 Tea', '- 2:45 PM Tea', ['- 15:10 Bus', '- 16:20 Gym'], ['- 3:45 PM Bus', '- 4:45 PM Gym'], false],
]));

test('the twelfth of December says nothing about a line with one reading, and nothing is written twice', () => check([
  ['same day and month', '- 12/12/2024 A', '- 2024-12-12 A', ['- 3/25/2024 B', '- 4/1/2024 C'], ['- 2024-03-25 B', '- 2024-04-01 C'], false],
]));

test('a block id and the date of a task stay at the end of their line', () => check([
  ['ids', '- Ana: Madrid', '- Madrid (Ana)', ['- Bo: Oslo ^a1', '- Ed: Lyon'], ['- Oslo (Bo) ^a1', '- Lyon (Ed)'], true],
]));
