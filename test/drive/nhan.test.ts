/** The script that the owner of the sheet pastes into Google, on sheets in memory. What Google itself does is in dev/fake-drive.mjs. */
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import { fakeDrive } from '../../dev/fake-drive.mjs';

const AT = '2026-12-26T08:00:00.000Z';
const row = (id: string, more: object = {}) => ({ id, kind: 'decision', at: AT, what: 'Chốt ảnh', ...more });
async function drive(t: TestContext, options = {}) {
  const it = await fakeDrive(options);
  t.after(() => it.stop());
  const post = async (body: unknown) => (await fetch(it.address, { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) })).json();
  return { it, post, ids: (name = 'Quyết định') => it.rows(name).map((one: Record<string, unknown>) => one['Mã']) };
}

test('decisions and errors go to their own tabs, each part under its title', async (t) => {
  const { it, post } = await drive(t);
  assert.deepEqual(await post({ events: [row('a', { machine: 'KQZTB', item: 'Gấu bông', count: 1, after: 12 }), row('b', { kind: 'error', what: 'Máy chủ', shown: 'Ổ đĩa đã đầy.', cause: 'ENOSPC' })] }), { ok: true, added: 2 });
  const [one] = it.rows('Quyết định');
  assert.deepEqual([one!['Lúc'].toISOString(), one!['Máy'], one!['Việc'], one!['Món'], one!['Số ảnh'], one!['Sau (giây)']], [AT, 'KQZTB', 'Chốt ảnh', 'Gấu bông', 1, 12]);
  const [error] = it.rows('Lỗi');
  assert.deepEqual([error!['Ở đâu'], error!['Người dùng thấy'], error!['Nguyên nhân']], ['Máy chủ', 'Ổ đĩa đã đầy.', 'ENOSPC']);
});

test('what was sent once more because the answer got lost is there once', async (t) => {
  const { it, post, ids } = await drive(t);
  it.trouble = 'lost';
  await assert.rejects(post({ events: [row('a'), row('b')] }));
  it.trouble = null;
  assert.deepEqual(await post({ events: [row('a'), row('b'), row('c'), row('c')] }), { ok: true, added: 1 });
  assert.deepEqual(ids(), ['a', 'b', 'c']);
});

test('nobody who has the address gets a formula into the sheet, and a code stays as it was written', async (t) => {
  const { it, post } = await drive(t);
  await post({ events: [row('a', { item: '=IMPORTXML("https://x.test","//a")', words: '+1', code: '0101', more: '@x' })] });
  const { cells, formats } = it.sheets[0]!;
  assert.ok(!cells[1]!.some((cell: unknown) => typeof cell === 'object' && cell !== null && 'formula' in cell));
  assert.equal(it.rows('Quyết định')[0]!['Mã món'], '0101');
  assert.equal(formats[1]![6], '@', 'as text, or it would become a number');
});

test('what a newer app sends besides is kept, and a sheet that is full gets longer', async (t) => {
  const { it, post, ids } = await drive(t);
  await post({ events: [row('a', { mood: 'vui', deep: { a: 1 } })] });
  assert.equal(it.rows('Quyết định')[0]!['Khác'], '{"mood":"vui","deep":{"a":1}}');
  for (let part = 0; part < 3; part++) assert.equal((await post({ events: Array.from({ length: 450 }, (_, n) => row(`${part}-${n}`)) })).added, 450);
  assert.equal(ids().length, 1351);
});

test('it says why when something is wrong, and a tab that was removed comes back', async (t) => {
  const { it, post } = await drive(t);
  assert.match((await post('no json')).error, /JSON/);
  assert.match((await post({ events: Array(501).fill(row('a')) })).error, /500/);
  it.sheets.length = 0;
  assert.deepEqual(await post({ events: [row('a')] }), { ok: true, added: 1 });
  const bare = await drive(t, { isSetUp: false });
  assert.match((await bare.post({ events: [row('a')] })).error, /caiDat/);
  assert.equal((await (await fetch(bare.it.address)).json()).ok, false);
});

test('whoever looks after the sheet may move columns, add some, rename a tab and sort it: every row still comes under its titles', async (t) => {
  const { it, post } = await drive(t);
  const error = (id: string, more: object = {}) => row(id, { kind: 'error', what: 'Máy chủ', shown: `lỗi ${id}`, cause: 'ENOSPC', item: 'Gấu', ...more });
  await post({ events: [error('a'), error('b')] });
  const [, tab] = it.sheets;
  // "Đã sửa" with boxes to tick all the way down, in front of what the person saw, and "Mã" somewhere else.
  const wide = tab!.cells[0]!.length;
  for (let n = 0; n < 1000; n++) {
    const one = (tab!.cells[n] ??= Array<unknown>(wide).fill(''));
    one.splice(4, 0, n ? false : 'Đã sửa');
    one.splice(1, 0, one.pop());
  }
  tab!.insertColumnsAfter(wide, 1);
  tab!.name = 'Lỗi app';
  tab!.cells.splice(1, 2, tab!.cells[2]!, tab!.cells[1]!);
  assert.deepEqual(await post({ events: [error('a'), error('c', { count: 2 })] }), { ok: true, added: 1 });
  const rows = it.rows('Lỗi app');
  assert.deepEqual(rows.slice(0, 3).map((one) => [one['Mã'], one['Người dùng thấy'], one['Nguyên nhân'], one['Món']]), [['b', 'lỗi b', 'ENOSPC', 'Gấu'], ['a', 'lỗi a', 'ENOSPC', 'Gấu'], ['c', 'lỗi c', 'ENOSPC', 'Gấu']]);
  assert.deepEqual([rows[2]!['Đã sửa'], rows[2]!['Số ảnh'], it.sheets.length], [false, 2, 2], 'right below the last one, and in no new tab');
});

test('whoever got hold of the address cannot fill the sheet at one go', async (t) => {
  const { it, post } = await drive(t);
  let taken = 0;
  for (let part = 0; part < 45; part++) if ((await post({ events: Array.from({ length: 500 }, (_, n) => row(`${part}-${n}`)) })).ok) taken++;
  assert.equal(taken, 40);
  assert.match((await post({ events: [row('x')] })).error, /Hôm nay đã nhận đủ/);
  assert.equal(it.sheets[0]!.getMaxColumns(), 18, 'and no empty column counts for what a sheet may hold');
});

test('a column that was removed comes back at the end, and nothing is ever written over', async (t) => {
  const { it, post } = await drive(t);
  await post({ events: [row('a', { item: 'Gấu' }), row('b')] });
  const [tab] = it.sheets;
  for (const one of tab!.cells) { one.pop(); one.shift(); }
  await post({ events: [row('c', { item: 'Voi' })] });
  const rows = it.rows('Quyết định');
  assert.deepEqual(rows.map((one) => one['Món']), ['Gấu', '', 'Voi']);
  assert.deepEqual([rows[2]!['Mã'], rows[2]!['Lúc'].toISOString()], ['c', AT]);
  await post({ events: [row('c'), row('d')] });
  assert.deepEqual(it.rows('Quyết định').map((one) => one['Mã']), ['', '', 'c', 'd']);
});
