import assert from 'node:assert/strict';
import test from 'node:test';

import { EditorState, type TransactionSpec } from '@codemirror/state';

import { diff, smallestChange } from '../src/example/diff.ts';
import { applied, editFor, findOffer, keptChanges, offerField, setOffer, unfinished } from '../src/example/offer.ts';
import { examplesIn, watchField } from '../src/example/watch.ts';

/** An editor without a screen: the same state Obsidian holds, driven by the same transactions. */
class Pad {
  state: EditorState;

  constructor(doc: string) {
    this.state = EditorState.create({ doc, extensions: [watchField, offerField] });
  }

  run(spec: TransactionSpec): this {
    this.state = this.state.update(spec).state;
    return this;
  }

  /** Puts the caret on the text and types over it, a key at a time. */
  retype(old: string, text: string, event = 'input.type'): this {
    const from = this.state.doc.toString().indexOf(old);
    assert.notEqual(from, -1, `"${old}" is in the note`);
    this.run({ selection: { anchor: from + old.length } });
    for (let n = old.length; n > 0; n--) this.run({ changes: { from: from + n - 1, to: from + n }, userEvent: 'delete.backward' });
    Array.from(text).reduce((at, char) => {
      this.run({ changes: { from: at, insert: char }, selection: { anchor: at + char.length }, userEvent: event });
      return at + char.length;
    }, from);
    return this;
  }

  get text(): string {
    return this.state.doc.toString();
  }

  /** What the label would do if it were accepted, as the whole note. */
  accept(asked = false): string | null {
    const offer = findOffer(this.state, asked, 5000);
    if (!offer) return null;
    const changes = editFor(this.state, keptChanges(offer));
    assert.ok(changes);
    return this.state.update({ changes }).state.doc.toString();
  }
}

const LIST = '- 3/12/2024 A\n- 3/25/2024 B\n- 4/1/2024 C\n';

test('typing over a date key by key is one correction, from the first text to the last', () => {
  const pad = new Pad(LIST).retype('3/12/2024', '2024-03-12');
  assert.deepEqual(examplesIn(pad.state), [{ line: 0, before: '- 3/12/2024 A', after: '- 2024-03-12 A' }]);
  assert.equal(pad.accept(), '- 2024-03-12 A\n- 2024-03-25 B\n- 2024-04-01 C\n');
});

test('a line edited in two goes is one correction, and two lines are two', () => {
  const pad = new Pad(LIST).retype('3/12/', '');
  pad.run({ selection: { anchor: pad.state.doc.length } }).retype('2024 A', '2024-03-12 A');
  assert.deepEqual(examplesIn(pad.state), [{ line: 0, before: '- 3/12/2024 A', after: '- 2024-03-12 A' }]);
  pad.retype('3/25/2024', '2024-03-25');
  assert.equal(examplesIn(pad.state).length, 2);
  assert.equal(pad.accept(), '- 2024-03-12 A\n- 2024-03-25 B\n- 2024-04-01 C\n');
});

test('a correction taken back teaches nothing', () => {
  const pad = new Pad(LIST).retype('3/12/2024', '2024-03-12').retype('2024-03-12', '3/12/2024');
  assert.deepEqual(examplesIn(pad.state), []);
  pad.retype('A', 'Z').run({ changes: { from: 0, to: pad.state.doc.length, insert: LIST }, userEvent: 'undo' });
  assert.deepEqual(examplesIn(pad.state), []);
  pad.run({ selection: { anchor: 5 } }).run({ changes: { from: 2, to: 11, insert: '2024-03-12' }, userEvent: 'undo' });
  assert.deepEqual(examplesIn(pad.state), []);
});

test('text that arrives from a sync or another plugin is not a correction', () => {
  const synced = new Pad(LIST).run({ changes: { from: 2, to: 11, insert: '2024-03-12' }, userEvent: 'set' });
  assert.deepEqual(examplesIn(synced.state), []);
  const stamped = new Pad(`updated: 3/12/2024\n${LIST}`).run({ selection: { anchor: 25 } })
    .run({ changes: { from: 9, to: 18, insert: '2024-03-12' } });
  assert.deepEqual(examplesIn(stamped.state), []);
});

test('a command on the line of the caret is a correction', () => {
  const pad = new Pad('- Ana: a\n- Bo: b\n').run({ selection: { anchor: 3 } }).run({ changes: [{ from: 2, insert: '**' }, { from: 5, insert: '**' }] });
  assert.equal(pad.accept(true), '- **Ana**: a\n- **Bo**: b\n');
});

test('lines added above do not lose the place, and several lines at once are not one correction', () => {
  const pad = new Pad(LIST).retype('3/12/2024', '2024-03-12').run({ changes: { from: 0, insert: 'New\n\n' }, userEvent: 'input.paste' });
  assert.deepEqual(examplesIn(pad.state).map((e) => e.line), [2]);
  const moved = new Pad(LIST).run({ changes: { from: 0, to: 13, insert: 'x\ny' }, userEvent: 'input.paste' });
  assert.deepEqual(examplesIn(moved.state), []);
});

test('Obsidian lining up a whole table while one cell is typed in', () => {
  // Recorded from Obsidian 1.16.2.
  const pad = new Pad('# T\n\n| Name | Date |\n| --- | --- |\n| Ana | 3/12/2024 |\n| Luis | 1/25/2024 |\n| Bo | 2/3/2024 |\n\nfin\n');
  pad.run({ changes: { from: 5, to: 93, insert: '| Name | Date      |\n| ---- | --------- |\n| Ana  | 3/12/2024 |\n| Luis | 1/25/2024 |\n| Bo   | 2/3/2024  |' } });
  assert.deepEqual(examplesIn(pad.state), []);
  pad.run({ changes: { from: 55, to: 66, insert: ' 3/12/202  ' }, userEvent: 'delete.backward' });
  pad.run({ changes: { from: 55, to: 66, insert: ' 2024-03-1 ' }, userEvent: 'input.type' });
  pad.run({
    changes: [
      { from: 18, to: 24, insert: '       ' }, { from: 26, to: 46, insert: '| ---- | ---------- |' },
      { from: 55, to: 66, insert: ' 2024-03-12 ' }, { from: 86, to: 87, insert: '  ' }, { from: 106, to: 108, insert: '   ' },
    ],
    userEvent: 'input.type',
  });
  assert.equal(pad.accept(), [
    '# T', '', '| Name | Date       |', '| ---- | ---------- |', '| Ana  | 2024-03-12 |', '| Luis | 2024-01-25  |', '| Bo   | 2024-02-03   |', '', 'fin', '',
  ].join('\n'));
});

test('nothing is offered while brackets or marks are open', () => {
  assert.equal(unfinished('Buy milk', '[[Buy milk'), true);
  assert.equal(unfinished('Buy milk', '**Buy milk'), true);
  assert.equal(unfinished('Buy milk', '[[Buy milk]]'), false);
  assert.equal(unfinished('a (b', 'c (b'), false);
  assert.equal(findOffer(new Pad('- Ana: a\n- Bo: b').retype('- Ana', '- **Ana').state, true, 5000), null);
  assert.equal(findOffer(new Pad('- Buy milk\n- Buy bread').retype('Buy milk', '[[Buy milk').state, false, 5000), null);
});

test('any change to the note closes the offer, and what was applied is not learned from', () => {
  const pad = new Pad(LIST).retype('3/12/2024', '2024-03-12');
  pad.run({ effects: setOffer.of(findOffer(pad.state, true, 5000)) });
  assert.equal(pad.state.field(offerField)?.stage, 'preview');
  const typed = pad.state.update({ changes: { from: 0, insert: 'x' } }).state;
  assert.equal(typed.field(offerField), null);
  pad.run({ changes: { from: 17, to: 18, insert: '0' }, effects: applied.of(null) });
  assert.deepEqual(examplesIn(pad.state), []);
});

test('a line that no longer says what was shown stops the whole edit', () => {
  const pad = new Pad(LIST).retype('3/12/2024', '2024-03-12');
  const offer = findOffer(pad.state, true, 5000);
  assert.ok(offer);
  pad.retype('4/1/2024', '4/2/2024');
  assert.equal(editFor(pad.state, keptChanges(offer)), null);
});

test('lines taken out are left as they are', () => {
  const pad = new Pad(LIST).retype('3/12/2024', '2024-03-12');
  const offer = findOffer(pad.state, true, 5000);
  assert.ok(offer);
  assert.deepEqual(keptChanges({ ...offer, skipped: new Set([1]) }).map((c) => c.line), [2]);
});

test('the difference shown adds up to both texts', () => {
  const pairs = [
    ['- 3/25/2024 Rent', '- 2024-03-25 Rent'], ['a, b', 'b a'], ['', 'x'], ['x', ''], ['👩‍💻 a', '👨‍💻 a'], ['same', 'same'],
    ['one two three', 'one 2 three four'], ['a '.repeat(400), 'b '.repeat(400)],
  ];
  for (const [before, after] of pairs) {
    const parts = diff(before, after);
    assert.equal(parts.filter((p) => p.type !== 'new').map((p) => p.text).join(''), before);
    assert.equal(parts.filter((p) => p.type !== 'gone').map((p) => p.text).join(''), after);
    const { from, to, insert } = smallestChange(before, after);
    assert.equal(before.slice(0, from) + insert + before.slice(to), after);
    assert.equal(insert.isWellFormed(), true);
  }
  assert.deepEqual(diff('3/25/2024 Rent', '2024-03-25 Rent'), [
    { type: 'gone', text: '3/25/2024' }, { type: 'new', text: '2024-03-25' }, { type: 'same', text: ' Rent' },
  ]);
});
