/** Two people change the library of one style, and Git leaves both in the file: each side has to be a whole file by itself, or nobody can read it any more. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readLibrary, writeJson } from '../../src/core/files.ts';
import { newLibrary } from '../../src/core/library.ts';
import { joinLibrary } from '../../src/core/merge.ts';
import { sidesOf } from '../../src/server/json.ts';
import type { Library, Sample } from '../../src/shared/types.ts';
import { conflict } from './help.ts';

const file = (n: number) => `kho-${String(n).padStart(20, '0')}.png`;
const one = (n: number, more: Partial<Sample> = {}): Sample => ({ file: file(n), name: `món ${n}`, words: '', ...more });
const lib = (base: Library['base'], ...pictures: Sample[]): Library => ({ ...newLibrary('mem'), base, pictures });
const BOTH = { b1: file(1), b2: file(1) };
const FIRST = one(1, { isBase: true });

test('one side has emptied it, or it was empty: both are joined all the same', (t) => {
  const cases: [string, Library, Library, Library, string[]][] = [
    ['the only picture, which two boards draw from, is taken off, and another one is added', lib(BOTH, FIRST), lib({}), lib(BOTH, FIRST, one(2)), [file(1), file(2)]],
    ['an empty one gets a base for two boards here and a picture there', lib({}), lib(BOTH, FIRST), lib({}, one(2)), [file(1), file(2)]],
  ];
  for (const [what, base, mine, theirs, files] of cases) {
    const sides = sidesOf(conflict(t, writeJson(mine), writeJson(base), writeJson(theirs)))!;
    const [a, b] = sides.map((side) => { try { return readLibrary(JSON.parse(side)); } catch (error) { return assert.fail(`${what}: ${error}\n${side}`); } }) as [Library, Library];
    assert.deepEqual(joinLibrary(a, b).pictures.map((each) => each.file), files, what);
  }
});
