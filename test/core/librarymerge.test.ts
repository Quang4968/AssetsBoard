/** Two windows, or two people through Git, work on the library of one style. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Library, Sample } from '../../src/shared/types.ts';
import { readLibrary, writeJson } from '../../src/core/files.ts';
import { newLibrary } from '../../src/core/library.ts';
import { joinLibrary, mergeLibrary } from '../../src/core/merge.ts';

const one = (file: string, words = '', more: Partial<Sample> = {}): Sample => ({ file: `${file}.png`, name: file, words, ...more });
const lib = (pictures: Sample[], base: Library['base'] = {}): Library => ({ ...newLibrary('mem'), base, pictures });
const says = ({ pictures, base }: Library) => [pictures.map(({ file, words, isBase }) => `${file.replace('.png', '')}${isBase ? '*' : ''}${words && `:${words}`}`).join(' '), base];

test('what either side adds stays, and what one side takes off is gone', () => {
  const base = lib([one('a'), one('b')]);
  assert.deepEqual(says(mergeLibrary(base, lib([one('a'), one('b'), one('c')]), lib([one('b'), one('d')]))), ['b c d', {}]);
  assert.deepEqual(says(mergeLibrary(base, lib([one('a')]), base)), ['a', {}]);
});

test('a picture that one side takes off stays where the other one has said something about it, or draws from it', () => {
  const base = lib([one('a'), one('b'), one('c', '', { isBase: true })]);
  const theirs = lib([one('b', 'mũ'), one('c', '', { isBase: true })], { b2: 'c.png' });
  assert.deepEqual(says(mergeLibrary(base, lib([]), theirs)), ['b:mũ c*', { b2: 'c.png' }]);
  assert.deepEqual(says(mergeLibrary(base, theirs, lib([]))), ['b:mũ c*', { b2: 'c.png' }], 'whichever side it is');
});

test('of what both have each field is as the side has it that changed it, mine where both did', () => {
  const base = lib([one('a', 'x'), one('b', 'x')], { b1: 'a.png' });
  const mine = lib([one('a', 'mine'), one('b', 'x', { isBase: true })], { b1: 'b.png' });
  const theirs = lib([one('a', 'theirs'), one('b', 'theirs')], { b2: 'a.png' });
  assert.deepEqual(says(mergeLibrary(base, mine, theirs)), ['a:mine b*:theirs', { b1: 'b.png', b2: 'a.png' }]);
  assert.deepEqual(says(mergeLibrary(base, base, theirs)), says(theirs), 'the base that they have switched off is off');
});

test('nothing points to a picture that has just been taken off', () => {
  const base = lib([one('a', '', { isBase: true }), one('b')], { b1: 'a.png' });
  assert.deepEqual(says(mergeLibrary(base, lib([one('b')]), lib([...base.pictures, one('c')], base.base))), ['b c', {}]);
  // Written so by somebody else: that is no change of this page.
  const odd = lib([one('b')], { b1: 'gone.png' });
  assert.equal(mergeLibrary(odd, odd, odd), odd);
});

test('both have made it: nothing of either is lost, and the words of an AI are not written over with nothing', () => {
  assert.deepEqual(says(mergeLibrary(null, lib([one('a'), one('b', 'mine')], { b1: 'a.png' }), lib([one('a', 'mũ'), one('c')]))), ['a:mũ b:mine c', { b1: 'a.png' }]);
});

test('what comes out as they have it is the very object of theirs, so nobody saves it twice', () => {
  const base = lib([one('a')]);
  const theirs = lib([one('a', 'mũ'), one('b')]);
  assert.equal(mergeLibrary(base, base, theirs), theirs);
  assert.equal(mergeLibrary(base, lib([one('a', 'mũ')]), theirs), theirs);
});

test('a file with the marks of a conflict: all of both, and the same list on both machines', () => {
  const [a, b] = [lib([one('a', 'mũ'), one('b')], { b1: 'a.png' }), lib([one('a', 'nón'), one('b', 'kiếm', { isBase: true }), one('c')], { b1: 'b.png', b0: 'c.png' })];
  assert.deepEqual(says(joinLibrary(a, b)), ['a:mũ b*:kiếm c', { b0: 'c.png', b1: 'a.png' }]);
  assert.deepEqual(joinLibrary(b, a).pictures.map(({ file }) => file), joinLibrary(a, b).pictures.map(({ file }) => file));
  const same = joinLibrary(a, b);
  assert.deepEqual(readLibrary(JSON.parse(writeJson(same))), same, 'in the order of the file');
});

test('a base whose picture Git has taken off with the work of somebody else has its row back, so everybody can see it and turn it off', () => {
  const read = readLibrary({ ...lib([one('b')]), base: { b1: 'a.png', b2: 'b.png' } });
  assert.deepEqual(says(read), ['a* b', { b1: 'a.png', b2: 'b.png' }]);
  assert.deepEqual(readLibrary(JSON.parse(writeJson(read))), read);
});
