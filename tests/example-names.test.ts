import test from 'node:test';
import assert from 'node:assert/strict';

import { addsFigure, learnNames } from '../src/example/names.ts';
import { RenameMemory, orderRenames } from '../src/example/renames.ts';

const read = (from: string, to: string, others: string[]) => learnNames([{ from, to }], others, { asked: true, budget: 2000 });
const pairs = (from: string, to: string, others: string[]) => (read(from, to, others)[0]?.changes ?? []).map((c) => `${c.from} → ${c.to}`);

test('a number taken off the front goes from the others too, and is worth a notice', () => {
  const [reading] = read('13. Coverage tools', 'Coverage tools', ['1. Kinds of tests', '2. Mocks', '3. Unit test patterns', 'Index']);
  assert.deepEqual(reading?.changes.map((c) => c.to), ['Kinds of tests', 'Mocks', 'Unit test patterns']);
  assert.equal(reading?.hint, true);
});

test('a date rewritten and moved to the front', () => {
  assert.deepEqual(pairs('Meeting 2026-12-03', '2026-12-03 Meeting', ['Meeting 2026-12-10', 'Meeting 2026-11-26', 'Budget']), [
    'Meeting 2026-12-10 → 2026-12-10 Meeting',
    'Meeting 2026-11-26 → 2026-11-26 Meeting',
  ]);
});

test('a date without its year: the one typed goes to all, day and month told apart by the example', () => {
  const others = ['reunión 10-12', 'reunión 26-11', 'reunión de equipo', 'compra 3'];
  assert.deepEqual(pairs('reunión 3-12', '2026-12-03 Reunión', others), ['reunión 10-12 → 2026-12-10 Reunión', 'reunión 26-11 → 2026-11-26 Reunión']);
  const mixed = read('Call 3-12', '2026-12-03 Call', ['Call 10-12', 'Chapter 1-3']);
  assert.deepEqual(mixed[0]?.changes.map((c) => c.from), ['Call 10-12']);
  assert.ok(mixed.every((r) => !r.hint || r.changes.every((c) => c.from !== 'Chapter 1-3')));
  assert.deepEqual(pairs('Call 12.3', 'Call 2026-12-03', ['Call 11.26', 'Call 13.1']), ['Call 11.26 → Call 2026-11-26']);
  // 5-5 does not say which one is the day.
  assert.deepEqual(pairs('Call 5-5', '2026-05-05 Call', ['Call 3-12']), []);
});

test('a whole name written another way', () => {
  assert.deepEqual(pairs('project_alpha_plan', 'Project Alpha Plan', ['project_beta_plan', 'gamma_notes', 'Index']), ['project_beta_plan → Project Beta Plan', 'gamma_notes → Gamma Notes']);
  assert.deepEqual(pairs('My Note', 'my-note', ['Third Big Note']), ['Third Big Note → third-big-note']);
  assert.deepEqual(pairs('ten tests of series', 'Ten Tests of Series', ['1-3 Vectors']), []);
});

test('a word corrected, a name in another case, an ending taken off', () => {
  assert.deepEqual(pairs('Numerical Intergration', 'Numerical Integration', ['U-Substitution Intergration', 'Limits']), ['U-Substitution Intergration → U-Substitution Integration']);
  assert.deepEqual(pairs('kubectl-cheat-sheet', 'kubectl', ['docker-cheat-sheet', 'git-cheat-sheet', 'notes']), ['docker-cheat-sheet → docker', 'git-cheat-sheet → git']);
});

test('a number typed for one note is not copied to the others', () => {
  assert.deepEqual(read('What is HTTP', '037 What is HTTP', ['What is Flux', 'What is Redux', 'What is React']), []);
  assert.equal(addsFigure('a 3-12', '2026-12-03 a'), false);
  assert.equal(addsFigure('a', '037 a'), true);
});

test('no two notes end up with one name, and a taken name is left out', () => {
  assert.deepEqual(read('Draft 3', 'Ideas', ['Draft 1', 'Draft 2']), []);
  const names = pairs('1. Mocks', 'Mocks', ['2. Stubs', '3. Spies', '4. Fakes', 'Stubs']);
  assert.ok(!names.some((n) => n.startsWith('2. Stubs')));
  assert.equal(names.length, 2);
});

test('two examples say more than one', () => {
  const found = learnNames(
    [{ from: '3. JSCore', to: '003 JSCore' }, { from: '4. React', to: '004 React' }],
    ['1. HTML', '2. CSS'],
    { asked: true, budget: 2000 },
  );
  assert.deepEqual(found[0]?.changes.map((c) => c.to), ['001 HTML', '002 CSS']);
});

test('nothing renamed, or alone in its folder: nothing to say', () => {
  assert.deepEqual(learnNames([], ['a']), []);
  assert.deepEqual(learnNames([{ from: 'a', to: 'b' }], []), []);
  assert.deepEqual(learnNames([{ from: 'a', to: 'a' }], ['c']), []);
});

test('only a note that kept its folder and changed its name counts as renamed', () => {
  const memory = new RenameMemory();
  assert.equal(memory.add('A/x.md', 'B/x.md'), null);
  assert.equal(memory.add('A/x.png', 'A/y.png'), null);
  assert.equal(memory.last(), null);
  assert.equal(memory.add('A/x.md', 'A/y.md'), 'A/');
  assert.deepEqual(memory.last(), { folder: 'A/', renamed: [{ from: 'x', to: 'y' }] });
});

test('a correction of the correction is one rename, and going back is none', () => {
  const memory = new RenameMemory();
  memory.add('x.md', 'y.md');
  memory.add('y.md', 'z.md');
  assert.deepEqual(memory.last()?.renamed, [{ from: 'x', to: 'z' }]);
  memory.add('z.md', 'x.md');
  assert.equal(memory.last(), null);
});

test('each folder has its own last three, and two offers', () => {
  const memory = new RenameMemory();
  for (const n of [1, 2, 3, 4]) memory.add(`A/${n}.md`, `A/n${n}.md`);
  memory.add('B/q.md', 'B/r.md');
  assert.equal(memory.last()?.folder, 'B/');
  memory.add('A/5.md', 'A/n5.md');
  assert.deepEqual(memory.last()?.renamed.map((c) => c.from), ['3', '4', '5']);
  memory.offered('A/');
  assert.equal(memory.mayOffer('A/'), true);
  memory.offered('A/');
  assert.equal(memory.mayOffer('A/'), false);
  memory.forget('A/');
  assert.equal(memory.last(), null);
  assert.equal(memory.mayOffer('A/'), true);
});

test('renames wait for the name they need', () => {
  const { ready, blocked } = orderRenames(
    [{ from: '1.md', to: '2.md' }, { from: '2.md', to: '3.md' }, { from: 'a.md', to: 'A.md' }, { from: 'q.md', to: 'Taken.md' }],
    ['1.md', '2.md', 'a.md', 'q.md', 'taken.md'],
  );
  assert.deepEqual(ready.map((c) => c.from), ['2.md', 'a.md', '1.md']);
  assert.deepEqual(blocked.map((c) => c.from), ['q.md']);
});
