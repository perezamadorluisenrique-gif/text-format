import assert from 'node:assert/strict';
import test from 'node:test';

import { learn } from '../src/example/learn.ts';
import type { Example } from '../src/example/guards.ts';

/** Corrects line `at` of the note and returns the lines the best reading would change, by line number. */
function repeat(before: string[], at: number, after: string, more: [number, string][] = []): Record<number, string> {
  const edits: [number, string][] = [...more, [at, after]];
  const examples: Example[] = edits.map(([line, text]) => ({ line, before: before[line], after: text }));
  const now = [...before];
  for (const [line, text] of edits) now[line] = text;
  const best = learn(now, examples, { budget: 5000 })[0];
  return Object.fromEntries((best?.changes ?? []).map((c) => {
    assert.equal(c.before, now[c.line], 'the change starts from what the line says');
    return [c.line, c.after];
  }));
}

test('a date rewritten once is rewritten in the rest, day or month first told by the other lines', () => {
  assert.deepEqual(
    repeat(['- 3/12/2024 Groceries', '- 3/25/2024 Rent', '- 11/9/2024 Dentist'], 0, '- 2024-03-12 Groceries'),
    { 1: '- 2024-03-25 Rent', 2: '- 2024-11-09 Dentist' },
  );
  assert.deepEqual(
    repeat(['- 12/03/2024 Compra', '- 25/03/2024 Alquiler', '- 09/11/2024 Dentista'], 0, '- 2024-03-12 Compra'),
    { 1: '- 2024-03-25 Alquiler', 2: '- 2024-11-09 Dentista' },
  );
  assert.deepEqual(
    repeat(['Mar 5, 2024: Alpha', 'December 12, 2025: Beta'], 0, '2024-03-05: Alpha'),
    { 1: '2025-12-12: Beta' },
  );
  assert.deepEqual(repeat(['- 5 marzo 2024 A', '- 12 diciembre 2025 B'], 0, '- 2024-03-05 A'), { 1: '- 2025-12-12 B' });
});

test('no reading keeps half of the date that was typed', () => {
  const now = ['- 2024-03-12 A', '- 3/25/2024 B', '- 4/1/2024 C'];
  const readings = learn(now, [{ line: 0, before: '- 3/12/2024 A', after: now[0] }], { budget: 5000 });
  for (const { changes } of readings) assert.deepEqual(changes.map((c) => c.after), ['- 2024-03-25 B', '- 2024-04-01 C']);
});

test('a day that does not exist is not a date', () => {
  assert.deepEqual(repeat(['- 3/12/2024 A', '- 13/45/2024 B', '- 3/25/2024 C'], 0, '- 2024-03-12 A'), { 2: '- 2024-03-25 C' });
});

test('times and prices keep their value', () => {
  assert.deepEqual(
    repeat(['- 3:30 PM call', '- 9:00 AM gym', '- 12:15 AM flight'], 0, '- 15:30 call'),
    { 1: '- 9:00 gym', 2: '- 0:15 flight' },
  );
  assert.deepEqual(
    repeat(['- TV $1,299.50', '- Bread $3.00', '- Car $10,999.99'], 0, '- TV 1.299,50 €'),
    { 1: '- Bread 3,00 €', 2: '- Car 10.999,99 €' },
  );
});

test('names are turned round whatever their length', () => {
  assert.deepEqual(
    repeat(['- Pérez, Ana', '- de la Cruz, Luis', '- Smith, John Paul'], 0, '- Ana Pérez'),
    { 1: '- Luis de la Cruz', 2: '- John Paul Smith' },
  );
});

test('marks go round the same part of every line', () => {
  assert.deepEqual(
    repeat(['- Ana Pérez: design', '- Bo: code', '- Luis de la Cruz: sales'], 0, '- **Ana Pérez**: design'),
    { 1: '- **Bo**: code', 2: '- **Luis de la Cruz**: sales' },
  );
  assert.deepEqual(repeat(['- Buy milk', '- Buy bread'], 0, '- [[Buy milk]]'), { 1: '- [[Buy bread]]' });
  assert.deepEqual(
    repeat(['- Google https://google.com', '- Obsidian Help https://help.obsidian.md/x'], 0, '- [Google](https://google.com)'),
    { 1: '- [Obsidian Help](https://help.obsidian.md/x)' },
  );
});

test('what was taken out of one line is taken out of the rest', () => {
  assert.deepEqual(repeat(['- [10:32] hello', '- [9:05] hi', '- bye [later]'], 0, '- hello'), { 1: '- hi' });
  assert.deepEqual(repeat(['- (555) 123-4567 Ana', '- (212) 333-4444 Bo'], 0, '- 555-123-4567 Ana'), { 1: '- 212-333-4444 Bo' });
});

test('a word stands for that word and no other', () => {
  assert.deepEqual(repeat(['- Ana: done', '- Luis: pending', '- Bo: done'], 0, '- Ana: ✅'), { 2: '- Bo: ✅' });
});

test('a line that already has it is left alone', () => {
  assert.deepEqual(
    repeat(['- Ana: design', '- **Bo**: code', '- Luis: sales'], 0, '- **Ana**: design'),
    { 2: '- **Luis**: sales' },
  );
  assert.deepEqual(repeat(['- Buy milk', '- [[Buy bread]]', '- Buy eggs'], 0, '- [[Buy milk]]'), { 2: '- [[Buy eggs]]' });
});

test('in a table only the column that was corrected changes', () => {
  assert.deepEqual(
    repeat(['| Due | Paid |', '| --- | --- |', '| 3/12/2024 | 3/14/2024 |', '| 1/25/2024 | 2/3/2024 |'], 2, '| 2024-03-12 | 3/14/2024 |'),
    { 3: '| 2024-01-25 | 2/3/2024 |' },
  );
  assert.deepEqual(
    repeat(['| Uses | Likes |', '|---|---|', '| GitHub | x |', '| y | GitHub |', '| GitHub | z |'], 2, '| GitLab | x |'),
    { 4: '| GitLab | z |' },
  );
});

test('a cell filled from another cell is filled in every row, header aside', () => {
  assert.deepEqual(
    repeat(['| Full Name | |', '|---|---|', '| Ana Pérez | |', '| Luis Cruz ||', '| Bo Li |      |'], 2, '| Ana Pérez | A.P. |'),
    { 3: '| Luis Cruz | L.C. |', 4: '| Bo Li | B.L. |' },
  );
});

test('a row lined up again by the editor is still the same correction', () => {
  assert.deepEqual(
    repeat(['| N | Date |', '| --- | --- |', '| Ana | 3/12/2024 |', '| Bo  | 1/25/2024  |'], 2, '| Ana | 2024-03-12   |'),
    { 3: '| Bo  | 2024-01-25  |' },
  );
});

test('two corrections settle what one leaves open', () => {
  // One line could mean "the first word"; the second says it is all of them.
  const note = ['- Ana Pérez', '- Luis Cruz', '- Bo Li Chen', '- Zoe'];
  assert.deepEqual(repeat(note, 1, '- LUIS CRUZ', [[0, '- ANA PÉREZ']]), { 2: '- BO LI CHEN', 3: '- ZOE' });
  assert.deepEqual(
    repeat(['- Alpha', '- Beta', '- Gamma', '- Delta'], 1, '- 2) Beta', [[0, '- 1) Alpha']]),
    { 2: '- 3) Gamma', 3: '- 4) Delta' },
  );
});

test('code, front matter, addresses and links are not touched by a rule learned in the text', () => {
  const note = [
    '---', 'title: colour', '---', 'The colour red', 'One colour more', '`colour` in code', '```', 'colour = 1', '```',
    'See https://x.com/colour and [[colour]] here', 'Tag #colour here', 'Mail colour@x.com',
  ];
  assert.deepEqual(repeat(note, 3, 'The color red'), { 4: 'One color more' });
});

test('a word inside another word is not that word', () => {
  assert.deepEqual(repeat(['- cat food', '- catalog', '- a cat sleeps', '- concat'], 0, '- dog food'), { 2: '- a dog sleeps' });
});

test('ticking a box, writing something new and changing nothing teach nothing', () => {
  assert.deepEqual(repeat(['- [ ] milk', '- [ ] bread'], 0, '- [x] milk'), {});
  assert.deepEqual(repeat(['', '- [ ] bread'], 0, '- hello'), {});
  assert.deepEqual(repeat(['- a b', '- c d'], 0, '- a b'), {});
});

test('a bullet turned into a task is offered for its own list only', () => {
  assert.deepEqual(
    repeat(['- milk', '- bread', '', '# Other', '', '- far away'], 0, '- [ ] milk'),
    { 1: '- [ ] bread' },
  );
});

test('one swapped word in prose is not worth a label; a date is', () => {
  const hint = (before: string[], after: string): boolean | undefined =>
    learn([after, ...before.slice(1)], [{ line: 0, before: before[0], after }], { budget: 5000 })[0]?.hint;
  assert.equal(hint(['The big house is old', 'A big tree', 'Some big thing'], 'The large house is old'), false);
  assert.equal(hint(['Hello world', 'Bye world'], 'Hello, world'), false);
  assert.equal(hint(['- Hello world', '- Bye world', '- Hi world'], '- Hello, world'), false);
  assert.equal(hint(['- 3/12/2024 A', '- 3/25/2024 B'], '- 2024-03-12 A'), true);
  assert.equal(hint(['We use Github', 'I like Github a lot'], 'We use GitHub'), true);
  assert.equal(hint(['We use GitHub', 'I like GitHub a lot'], 'We use GitLab'), false);
});

test('a correction that took no word away takes none from another line', () => {
  const lines = ['NOTE: Note:', 'Take a look at the [section](../index.md) to check', 'The [repository](https://example.com/a) was renamed'];
  for (const { changes } of learn(lines, [{ line: 0, before: 'NOTE: **Note:**', after: lines[0] }], { budget: 5000 })) {
    for (const { before, after } of changes) assert.ok(after.length > before.length - 6, `${before} -> ${after}`);
  }
  assert.deepEqual(repeat(['- Straße: a', '- Große: b'], 0, '- STRASSE: a'), { 1: '- GROSSE: b' });
});

test('no reading of a date is half copied and half typed', () => {
  const lines = ['- 2024-03-12 a', '- 3/6/2024 b', '- 3/9/2024 c'];
  const all = learn(lines, [{ line: 0, before: '- 3/12/2024 a', after: lines[0] }], { budget: 5000 });
  assert.deepEqual(all.map((s) => s.changes.map((c) => c.after)), [['- 2024-03-06 b', '- 2024-03-09 c']]);
});

test('out of time, nothing is brought up by itself', () => {
  let clock = 0;
  const before = '- Ana Ruiz: 3/12/2024 (a, b)';
  const lines = ['- 2024-03-12, Ana Ruiz (a, b)', '- Bo Lee: 3/25/2024 (c, d)'];
  const run = (tick: number): boolean | undefined =>
    learn(lines, [{ line: 0, before, after: lines[0] }], { budget: 100, now: () => (clock += tick) })[0]?.hint;
  assert.equal(run(0), true);
  assert.notEqual(run(40), true);
});

test('text in other scripts and emoji survive whole', () => {
  assert.deepEqual(repeat(['- 牛奶: 三', '- 面包: 二'], 0, '- **牛奶**: 三'), { 1: '- **面包**: 二' });
  assert.deepEqual(repeat(['- Иван Петров', '- Анна Иванова'], 0, '- Петров, Иван'), { 1: '- Иванова, Анна' });
  assert.deepEqual(repeat(['- 👩‍💻 Ana: a', '- 👨‍👩‍👧 Bo: b'], 0, '- 👩‍💻 Ana — a'), { 1: '- 👨‍👩‍👧 Bo — b' });
});

test('a long note and a hostile line are answered in time', () => {
  const lines = Array.from({ length: 10_000 }, (_, i) => (i % 3 === 0 ? `- ${(i % 12) + 1}/${(i % 28) + 1}/2024 Item ${i} (a, b; c)` : `Some text about item ${i}, and more.`));
  const before = lines[0];
  lines[0] = '- 2024-01-01 Item 0 (a, b; c)';
  let start = performance.now();
  const best = learn(lines, [{ line: 0, before, after: lines[0] }], { budget: 1000 })[0];
  assert.equal(best.changes.length, 3333);
  assert.ok(performance.now() - start < 4000, `took ${Math.round(performance.now() - start)} ms`);

  const long = `${'a, b (c) - d: '.repeat(2000)}end`;
  start = performance.now();
  learn([`**x** y ${long}`, long, long], [{ line: 0, before: `x y ${long}`, after: `**x** y ${long}` }], { budget: 60 });
  assert.ok(performance.now() - start < 4000, `took ${Math.round(performance.now() - start)} ms`);
});

test('a label marks labels, not the first word of a line that has none', () => {
  const list = ['- Budget: 1,200', '- Next step: call them', '- Call the printer', '- Owner: Priya'];
  assert.deepEqual(repeat(list, 0, '- **Budget:** 1,200'), { 1: '- **Next step:** call them', 3: '- **Owner:** Priya' });
  assert.deepEqual(repeat(list, 0, '- **Budget**: 1,200'), { 1: '- **Next step**: call them', 3: '- **Owner**: Priya' });
  assert.deepEqual(
    repeat(['Budget: 1,200', 'Next step: call them', 'Call the printer', 'Owner: Priya'], 0, '**Budget:** 1,200'),
    { 1: '**Next step:** call them', 3: '**Owner:** Priya' },
  );
});

test('a list without bullets gets the label when every line would change, and prose does not', () => {
  const names = ['Ana Pérez', 'Bo Lindqvist', 'Luis Cruz', 'Mia Wong'];
  const hint = (lines: string[], after: string): boolean => {
    const now = [after, ...lines.slice(1)];
    return learn(now, [{ line: 0, before: lines[0], after }], { budget: 5000 })[0]?.hint ?? false;
  };
  assert.equal(hint(names, 'Pérez, Ana'), true);
  assert.equal(hint(names.slice(0, 3), 'Pérez, Ana'), false, 'two lines are not a list');
  assert.equal(hint([...names, 'I met all of them last summer in Oslo.'], 'Pérez, Ana'), false, 'a sentence among them');
  assert.equal(hint([...names, 'nobody', 'none'], 'Pérez, Ana'), false, 'lines that would not change');
});
