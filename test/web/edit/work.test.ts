/** Taking back what was done to a picture, and how much of it is kept. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Pixels } from '../../../src/shared/types.ts';
import { laterSource, type Area, type Look, type Source } from '../../../src/web/edit/look.ts';
import { createWork } from '../../../src/web/edit/work.ts';

const picture = (side = 1): Pixels => ({ data: new Uint8ClampedArray(side * side * 4), width: side, height: side });
const area = (side = 1): Area => ({ mask: { data: new Uint8ClampedArray(side * side), width: side, height: side }, seeds: [], before: null });
const look = (first = picture(), sources: Source[] = []): Look => ({ picture: first, area: null, words: [], sources, piece: null, adjust: null, tilt: null });
/** Work that counts how often it says that something is different. */
function begin(first = look()) {
  const told = { times: 0 };
  return { first, told, work: createWork(first, () => { told.times++; }) };
}

test('every step can be taken back and done again, until another one is made', () => {
  const { first, work, told } = begin();
  const [one, two] = [picture(), picture()];
  work.step({ picture: one });
  work.step({ picture: two });
  assert.deepEqual([work.now().picture === two, work.canUndo(), work.canRedo(), told.times], [true, true, false, 2]);
  work.undo();
  assert.equal(work.now().picture, one);
  work.undo();
  assert.deepEqual([work.now(), work.canUndo(), work.canRedo()], [first, false, true]);
  work.undo();
  assert.equal(told.times, 4, 'there was nothing left to take back');
  work.redo();
  assert.equal(work.now().picture, one);
  work.step({ words: [{ text: 'a', x: 0, y: 0, size: 9, colour: '#000000', outline: false, turn: 0 }] });
  assert.deepEqual([work.canRedo(), work.now().picture === one], [false, true]);
});

test('steps with the same word are one, but not once something came between them', () => {
  const { first, work } = begin();
  const shapes = Array.from({ length: 4 }, () => picture());
  work.step({ picture: shapes[0] }, 'light');
  work.step({ picture: shapes[1] }, 'light');
  work.undo();
  assert.equal(work.now(), first);
  work.redo();
  // After a redo the slider begins anew.
  work.step({ picture: shapes[2] }, 'light');
  work.step({ picture: shapes[3] }, 'hue');
  for (const before of [shapes[2], shapes[1], first.picture]) { work.undo(); assert.equal(work.now().picture, before); }
});

test('a step can be dropped for good, only by who made it', () => {
  const { first, work } = begin();
  work.step({ picture: picture() }, 'light');
  work.drop('hue');
  assert.equal(work.canUndo(), true);
  work.drop('light');
  assert.deepEqual([work.now(), work.canUndo(), work.canRedo()], [first, false, false]);
  work.drop('light');
  assert.equal(work.now(), first);
});

test('work that goes on ends with any other step, unless that names it', () => {
  const { work } = begin();
  const adjust = { from: picture(), light: 5, contrast: 0, colour: 0, hue: 0 };
  work.step({ picture: picture(), adjust }, 'light');
  assert.equal(work.now().adjust, adjust);
  work.step({ area: area() });
  assert.equal(work.now().adjust, null);
  work.undo();
  assert.equal(work.now().adjust, adjust, 'it goes on where it was');
});

test('there is something to save when picture or letters differ, not when only an area was chosen', () => {
  const { work } = begin();
  work.step({ area: area() });
  assert.equal(work.isChanged(), false);
  work.step({ picture: picture() });
  assert.equal(work.isChanged(), true);
  work.undo();
  assert.equal(work.isChanged(), false, 'all of it was taken back');
});

test('only so many large pictures are kept to go back to, but some steps in any case', () => {
  const MB = 1024 * 1024;
  const back = (run: () => void, work: ReturnType<typeof begin>['work']) => { run(); let steps = 0; while (work.canUndo()) { work.undo(); steps++; } return steps; };
  // 64 MB each.
  const large = begin(look(picture(4096)));
  assert.equal(back(() => { for (let n = 0; n < 12; n++) large.work.step({ picture: picture(4096) }); }, large.work), 6);
  // One and the same picture counts once, however often an area was chosen on it.
  const same = begin(look(picture(2048)));
  assert.equal(back(() => { for (let n = 0; n < 200; n++) same.work.step({ area: area() }); }, same.work), 200);
  const areas = begin(look(picture(2048)));
  const kept = back(() => { for (let n = 0; n < 90; n++) areas.work.step({ area: area(2048) }); }, areas.work);
  assert.ok(kept > 50 && kept * 4 * MB <= 256 * MB, `areas are large too: ${kept} steps`);
});

test('the other versions of the item are not opened only to see how large they are', () => {
  const source = laterSource('Bản 1', () => { throw new Error('nobody asked for it'); });
  const { work } = begin(look(picture(), [source]));
  work.step({ picture: picture() });
  work.step({ picture: picture() });
  assert.equal(work.canUndo(), true);
});
