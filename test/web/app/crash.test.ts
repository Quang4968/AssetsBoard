/** Taking pictures in, with something going wrong at every single step: nothing is lost and nothing comes twice. */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { ApiError } from '../../../src/web/app/api.ts';
import { item, page, request, settle, shot, world, type World } from './fake.ts';

beforeEach(() => { mock.timers.enable({ apis: ['setTimeout'] }); });
afterEach(() => { mock.timers.reset(); });

/** A sheet with two items has come, and the refusal of a third. */
function project(): World {
  const asked = request('R001', [shot('R001-s01', ['i1', 'i2']), shot('R001-s02', ['i3'])]);
  const disk = world([{ slug: 'a', items: ['i1', 'i2', 'i3'].map((id) => item(id)), requests: [asked] }]);
  disk.drop('a', 'R001-s01.png', 'xx');
  disk.drop('a', 'R001-s02.error.txt', 'Busy');
  return disk;
}
async function run(disk: World) {
  const one = page(disk);
  void one.store.start();
  await settle();
  return one;
}

function checkWhole(disk: World): void {
  const { items, requests, pictures, inbox } = disk.boards.get('a')!;
  assert.deepEqual([...items.values()].map(({ variants }) => variants.length), [1, 1, 0]);
  const files = [...items.values()].flatMap(({ variants }) => variants.map(({ file }) => file));
  assert.deepEqual([...pictures.keys()].sort(), files.flatMap((file) => [`images/${file}`, `thumbs/${file}`]).sort());
  assert.deepEqual(requests.get('R001')!.request.shots.map(({ state }) => state), ['done', 'failed']);
  assert.equal(inbox.size, 0);
}

test('the page may die at any call, before or after the server did it: the next one ends with the same', async () => {
  const clean = project();
  await run(clean);
  checkWhole(clean);
  const calls = [...clean.log];
  assert.ok(calls.length > 12);
  for (const side of ['before', 'after'] as const) {
    for (const [at, call] of calls.entries()) {
      const disk = project();
      let count = 0;
      disk[side] = () => (count++ >= at ? new Promise(() => {}) : undefined);
      const dead = await run(disk);
      dead.store.stop();
      disk[side] = () => undefined;
      const next = await run(disk);
      try { checkWhole(disk); } catch (error) { throw new Error(`died ${side} call ${at}: ${call}`, { cause: error }); }
      assert.ok(next.texts().length <= 1);
    }
  }
});

test('the server may refuse any call: the same page goes on by itself and ends with the same', async () => {
  const clean = project();
  await run(clean);
  // Before the inbox is read there is only the start, which has its own way to fail.
  const first = clean.log.indexOf('inbox');
  for (const status of [0, 500]) {
    for (const side of ['before', 'after'] as const) {
      for (let at = first; at < clean.log.length; at++) {
        const disk = project();
        let count = 0;
        disk[side] = () => { if (count++ === at) throw new ApiError(status, 'Không lưu được.'); };
        const { texts } = await run(disk);
        for (let n = 0; n < 4; n++) { mock.timers.tick(1000); await settle(); }
        try {
          checkWhole(disk);
          assert.equal(texts().some((text) => text.includes('đang tự thử lại')), false, 'the notice of the failure is gone');
        } catch (error) { throw new Error(`${status} ${side} call ${at}: ${clean.log[at]}`, { cause: error }); }
      }
    }
  }
});
