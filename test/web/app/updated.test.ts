/** What the page takes from its server about new versions of the app, that a new one is welcomed once, and what whoever makes the app hears of it. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Report, Update } from '../../../src/shared/types.ts';
import { ApiError } from '../../../src/web/app/api.ts';
import { listening } from '../../../src/web/app/telling.ts';
import { item, NOW, open, page, settle, world } from './fake.ts';

const update = (more: Partial<Update> = {}): Update => ({ version: '0.5.0', system: 'mac', state: 'none', next: null, done: null, trouble: null, isByHand: false, isMoving: false, isFresh: false, ...more });
const next = { version: '0.6.0', size: 91_000_000, news: [] };
const board = () => world([{ slug: 'a', items: [item('i1')] }]);

test('the greeting tells how it is, and then every change; without a word of it there is nothing', async () => {
  const disk = board();
  assert.equal((await open(disk)).store.get().update, null);
  disk.update = update({ state: 'there', next });
  const { store } = await open(disk);
  assert.deepEqual(store.get().update, disk.update);
  disk.emit({ type: 'update', update: update({ state: 'getting', next, done: 45 }) });
  assert.deepEqual([store.get().update!.state, store.get().update!.done], ['getting', 45]);
  assert.deepEqual(store.get().notices, [], 'nobody is disturbed');
});

test('the first page after an update says so once, and not again when it is loaded anew', async () => {
  const disk = board();
  disk.update = update({ isFresh: true });
  assert.deepEqual((await open(disk)).texts(), ['Đã lên Asset Board 0.5.0.']);
  assert.deepEqual((await open(disk)).texts(), []);
  disk.update = update({ version: '0.6.0' });
  assert.deepEqual((await open(disk)).texts(), [], 'installed by hand');
  disk.update = update({ version: '0.7.0', isFresh: true });
  assert.deepEqual((await open(disk)).texts(), ['Đã lên Asset Board 0.7.0.'], 'the next one is news again');
});

test('fetching and installing are told with the number of the version, looking is not, and what fails is', async () => {
  const disk = board();
  disk.reports = { machine: 'KQZTB', isOn: true };
  disk.update = update({ state: 'there', next });
  const rows: Report[] = [];
  const store = listening(page(disk).store, async (list) => { rows.push(...list); }, { onBug() {} }, () => NOW, { soon: 1, typed: 1, sentence: 1 });
  await store.start();
  const told = async () => { await settle(); await new Promise((done) => { setTimeout(done, 10); }); return rows.splice(0).map(({ kind, what, more, shown }) => [kind, what, more ?? shown]); };
  await told();
  for (const step of ['look', 'get', 'install', 'page'] as const) await store.stepUpdate(step);
  assert.deepEqual([disk.steps, await told()], [['look', 'get', 'install', 'page'], [['decision', 'Tải bản mới', '0.6.0'], ['decision', 'Cài bản mới', '0.6.0']]]);
  disk.before = (call) => { if (call.startsWith('update')) throw new ApiError(500, 'Asset Board gặp lỗi.'); };
  await assert.rejects(store.stepUpdate('look'), /Asset Board gặp lỗi/);
  assert.deepEqual(await told(), [['error', 'Kiểm tra bản mới', 'Asset Board gặp lỗi.']]);
});
