import { strict as assert } from 'node:assert';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

// iPhones before iOS 16.4 cannot read a regular expression with a lookbehind. One anywhere in main.js is
// a syntax error there: the whole plugin does not load, not only the part that uses it.
test('no lookbehind anywhere in the code, so the plugin loads on older iPhones', () => {
  const root = join(import.meta.dirname, '..');
  const files = readdirSync(join(root, 'src'), { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.ts'))
    .map((name) => join('src', name));
  assert.ok(files.length > 20);
  for (const name of ['main.ts', ...files]) {
    assert.doesNotMatch(readFileSync(join(root, name), 'utf8'), /\(\?<[=!]/, name);
  }
});
