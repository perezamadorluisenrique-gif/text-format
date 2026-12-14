import assert from 'node:assert/strict';
import test from 'node:test';

import { changedLines, fingerprint, parseUndo, planNote, restoreText, toUndoBatch, undoSize } from '../src/batch.ts';
import { TIDY_STEPS } from '../src/tidy.ts';

const OPTIONS = { steps: TIDY_STEPS.filter((s) => s !== 'join'), keepHardBreaks: true };

const NOTE = [
  '---',
  'title:  "A  b"   ',
  'tags: [a,   b]',
  '---',
  '',
  '',
  '',
  'Hello   world  ',
  '',
  '```js',
  'const a   =  1;   ',
  '```',
  '',
  '| a   | b |',
  '| --- | - |',
  '',
  'Math $$x   +  y$$ and `a   b`.',
  '',
].join('\n');

test('a note is tidied outside front matter, code, tables and maths', () => {
  const plan = planNote('n.md', NOTE, OPTIONS);
  assert.ok(plan);
  const out = plan.result;
  assert.ok(out.startsWith(NOTE.split('\n').slice(0, 4).join('\n') + '\n'), 'front matter byte for byte');
  assert.ok(out.includes('Hello world\n'));
  assert.ok(out.includes('const a   =  1;   '), 'code block untouched');
  assert.ok(out.includes('| a   | b |'), 'table untouched');
  assert.ok(out.includes('`a   b`'), 'inline code untouched');
});

test('running it twice changes nothing more', () => {
  const plan = planNote('n.md', NOTE, OPTIONS)!;
  assert.equal(planNote('n.md', plan.result, OPTIONS), null);
});

test('a clean note gives no plan', () => {
  assert.equal(planNote('n.md', '# Title\n\nPlain text.\n', OPTIONS), null);
});

test('a note that uses CRLF everywhere stays CRLF', () => {
  const plan = planNote('n.md', 'a   b\r\n\r\n\r\nc\r\n', OPTIONS)!;
  assert.equal(plan.result, 'a b\r\n\r\nc\r\n');
});

test('the preview shows removed and added lines', () => {
  const lines = changedLines('a\n\n\n\nb', 'a\n\nb');
  assert.deepEqual(lines.map((l) => [l.before, l.after]), [['', null], ['', null]]);
  const edit = changedLines('x  y', 'x y');
  assert.deepEqual(edit, [{ line: 1, before: 'x  y', after: null }, { line: 1, before: null, after: 'x y' }]);
});

test('a large vault is tidied without touching front matter or code', () => {
  const started = Date.now();
  for (let i = 0; i < 3000; i++) {
    const plan = planNote(`n${i}.md`, NOTE.replace('Hello', `Hello ${i}`), OPTIONS);
    assert.ok(plan);
    assert.ok(plan.result.includes('const a   =  1;   '));
    assert.ok(plan.result.startsWith('---\ntitle:  "A  b"   \n'));
  }
  assert.ok(Date.now() - started < 20000);
});

test('undo restores a note we wrote and refuses one edited since', () => {
  const plan = planNote('n.md', NOTE, OPTIONS)!;
  const batch = toUndoBatch([plan], 1);
  assert.equal(undoSize([plan]), NOTE.length);
  assert.equal(restoreText(plan.result, batch.entries[0]), NOTE);
  assert.equal(restoreText(plan.result + 'edited', batch.entries[0]), null);
});

test('parseUndo accepts what it wrote and nothing else', () => {
  const batch = toUndoBatch([planNote('n.md', NOTE, OPTIONS)!], 5);
  assert.deepEqual(parseUndo(JSON.parse(JSON.stringify(batch))), batch);
  for (const bad of [null, 1, 'x', {}, { time: 1 }, { time: 1, entries: [] }, { time: 1, entries: [{ path: 1 }] }]) {
    assert.equal(parseUndo(bad), null);
  }
});

test('fingerprint tells different texts apart', () => {
  assert.notEqual(fingerprint('a'), fingerprint('b'));
});
