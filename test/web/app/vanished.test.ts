/** What whoever makes this app hears of files that are gone, and of a picture that fails again and again: enough to find out why, and nothing twice. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pictureId } from '../../../src/core/request.ts';
import type { Missing, Report } from '../../../src/shared/types.ts';
import { listening } from '../../../src/web/app/telling.ts';
import { bring, item, NOW, outside, page, request, settle, shot, variant, world, type World } from './fake.ts';

const LATER = '2026-12-23T09:04:10.000Z';
const gone = (id: string, original: string | null = null): Missing => ({ file: `${id}.png`, hasSmall: true, original });
const board = (missing: Missing[] = []): World => {
  const disk = world([{
    slug: 'a', name: 'Đồ chơi', items: [item('i1', { name: 'Gấu bông', variants: [variant('v1'), variant('v2')] }), item('i2', { name: 'Voi', variants: [variant('v3')] })],
    requests: [request('R001', [shot('R001-s01', ['i2'], { state: 'failed', reason: 'Bận' })])],
  }]);
  disk.boards.get('a')!.missing = missing;
  disk.reports = { machine: 'KQZTB', isOn: true };
  return disk;
};
const wait = (ms: number) => new Promise((done) => { setTimeout(done, ms); });
async function heard(disk: World) {
  const one = page(disk);
  const rows: Report[] = [];
  const store = listening(one.store, async (list) => { rows.push(...list); }, { onBug() {} }, () => LATER, { soon: 1, typed: 30, sentence: 10 });
  await store.start();
  const told = async () => { await settle(); await wait(8); return rows.splice(0).filter(({ what }) => what !== 'Mở app'); };
  return { ...one, store, told };
}
/** As the server counts what several windows tell of one happening. */
const once = (rows: Report[]) => { const known = new Set<string>(); return rows.filter((row) => !row.once || (!known.has(row.once) && known.add(row.once))); };

test('files that go away while the board is open are one row, with how old they were and what is left of them', async () => {
  const disk = board();
  const [one, two] = [await heard(disk), await heard(disk)];
  await Promise.all([one.told(), two.told()]);
  const goes = (missing: Missing[]) => outside(disk, () => { disk.boards.get('a')!.missing = missing; });
  await goes([gone('v1', 'x'), gone('v3')]);
  const rows = [...await one.told(), ...await two.told()];
  assert.equal(rows.length, 2, 'each window tells it');
  const [row, ...others] = once(rows);
  assert.deepEqual(others, [], 'and one counts');
  const { once: _, ...rest } = row!;
  assert.deepEqual(rest, {
    kind: 'error', at: LATER, what: 'Mất file ảnh', board: 'Đồ chơi', item: 'Gấu bông và Voi', count: 2, after: (Date.parse(LATER) - Date.parse(NOW)) / 1000,
    cause: 'thiếu v1.png (ảnh nhỏ: còn, ảnh gốc: còn); v3.png (ảnh nhỏ: còn, ảnh gốc: không)',
  });
  await goes([gone('v3')]);
  assert.deepEqual(await one.told(), [], 'one that is back is no news');
});

test('a board that lacks files when it is opened says so', async () => {
  const { told } = await heard(board([gone('v1')]));
  assert.deepEqual((await told()).map(({ kind, what, count, after }) => [kind, what, count, after]), [['error', 'Thiếu file ảnh lúc mở board', 1, undefined]]);
});

test('a picture that fails three times is three rows, whichever window sees it, also when it ends in the same words', async () => {
  const disk = board();
  const [one, two] = [await heard(disk), await heard(disk)];
  await Promise.all([one.told(), two.told()]);
  const all: Report[] = [];
  for (let n = 0; n < 3; n++) {
    await one.store.resumeRequests(['R001']);
    await outside(disk, () => {});
    await bring(disk, 'R001-s01.error.txt', 'Không thấy file ảnh gửi kèm.');
    await outside(disk, () => {});
    all.push(...await one.told(), ...await two.told());
  }
  const failed = all.filter(({ what }) => what === 'Vẽ ảnh');
  assert.ok(failed.length >= 3);
  assert.deepEqual(once(failed).map(({ shown }) => shown), Array(3).fill('Không thấy file ảnh gửi kèm.'));
  assert.equal(disk.boards.get('a')!.requests.get('R001')!.request.shots[0]!.tries, 3);
});

test('what was behind a notice about missing files is told with it, and pictures that were brought back are counted', async () => {
  const disk = board([gone('v1', 'x')]);
  const { store, told } = await heard(disk);
  await told();
  store.notify('error', 'Bản 1 của “Gấu bông” thiếu file ảnh nên chưa sửa được.', { restores: ['v1'] });
  assert.deepEqual((await told()).map(({ kind, what, cause }) => [kind, what, cause]), [['error', 'Thông báo', 'thiếu v1.png (ảnh nhỏ: còn, ảnh gốc: còn)']]);
  await assert.rejects(store.restorePictures(['v1']));
  assert.deepEqual((await told()).map(({ kind, what }) => [kind, what]), [['error', 'Khôi phục ảnh']], 'the trash of this test is empty');
  assert.equal(await store.restorePictures(['v2']), 0);
  assert.deepEqual(await told(), []);
  // One that was drawn, with its original.
  const [id, made] = [pictureId({ createdAt: NOW }, { file: 'R002-s01.png' }, 0), disk.boards.get('a')!];
  await outside(disk, () => {
    made.requests.set('R002', { request: request('R002', [shot('R002-s01', ['i2'], { state: 'done' })]), text: '' });
    made.items.set('i2', { ...made.items.get('i2')!, variants: [variant('v3'), variant(id, { requestId: 'R002' })] });
    made.missing = [gone(id, '20261223-090001-R002-s01.png')];
  });
  disk.trash.set('20261223-090001-R002-s01.png', new Blob(['x']));
  await told();
  await store.restorePictures([id]);
  assert.deepEqual((await told()).map(({ kind, what, count }) => [kind, what, count]), [['decision', 'Khôi phục ảnh', 1]]);
});
