/** What is told to whoever makes this app: only once the person has agreed, whole, once, and with nothing private in it. */
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { fakeDrive } from '../../dev/fake-drive.mjs';
import { createHider } from '../../src/server/private.ts';
import { createReports, type Reporting, type Times } from '../../src/server/reports.ts';
import type { Report } from '../../src/shared/types.ts';
import { later, pageOf, serve, tempFolder } from './help.ts';

const AT = '2026-12-26T08:00:00.000Z';
const decision = (more: Partial<Report> = {}): Report => ({ kind: 'decision', at: AT, what: 'Chốt ảnh', ...more });
const QUICK: Times = { keep: 10, every: 20, again: [30], patience: 1000 };

async function until(isSo: () => boolean, what: string): Promise<void> {
  for (const end = Date.now() + 5000; !isSo();) { if (Date.now() > end) throw new Error(`never came: ${what}`); await new Promise((done) => { setTimeout(done, 5); }); }
}
async function drive(t: TestContext) { const it = await fakeDrive(); later(t, () => it.stop()); return it; }
function reports(t: TestContext, address: string, { folder = tempFolder(t), times = QUICK, isOn = true as boolean | null } = {}): Reporting & { folder: string; waits(): string[] } {
  const it = createReports({ address, folder, version: '9.9.9', project: 'Game Tết', hide: createHider([['/du-an/game', 'dự án:']]), log: () => {}, times });
  later(t, () => it.stop());
  if (isOn !== null) void it.agree(isOn);
  return { ...it, folder, waits: () => { try { return readdirSync(join(folder, 'waiting')); } catch { return []; } } };
}

test('nothing is kept or sent before the person has agreed, and after a no', async (t) => {
  const there = await drive(t);
  for (const isOn of [null, false]) {
    const it = reports(t, there.address, { isOn });
    it.tell([decision()]);
    it.failed('Máy chủ', new Error('x'));
    await new Promise((done) => { setTimeout(done, 80); });
    assert.deepEqual([it.state().isOn, it.waits(), there.calls.length], [isOn, [], 0]);
  }
});

test('what is told comes into the sheet, with the machine, the version and the project', async (t) => {
  const there = await drive(t);
  const it = reports(t, there.address);
  it.tell([decision({ item: 'Gấu bông', words: 'nâu, đeo nơ', count: 1, after: 7 }), { kind: 'error', at: AT, what: 'Thông báo', shown: 'Ổ đĩa đã đầy.' }]);
  await until(() => there.rows('Lỗi').length === 1, 'the rows');
  const [row] = there.rows('Quyết định');
  assert.deepEqual([row!['Dự án'], row!['Bản app'], row!['Máy'], row!['Món'], row!['Mô tả đã gõ'], row!['Sau (giây)']], ['Game Tết', '9.9.9', it.state().machine, 'Gấu bông', 'nâu, đeo nơ', 7]);
  assert.match(it.state().machine, /^[A-Z]{5}$/);
  await until(() => !it.waits().length, 'the folder to be empty');
});

for (const trouble of ['silent', 'page', 'lost'] as const) test(`with trouble on the way (${trouble}) everything waits, and comes once when it is over`, async (t) => {
  const there = await drive(t);
  there.trouble = trouble;
  const it = reports(t, there.address);
  it.tell([decision({ item: 'một' })]);
  await until(() => there.calls.length > 1, 'a second try');
  assert.equal(it.waits().length, 1);
  it.tell([decision({ item: 'hai' })]);
  there.trouble = null;
  await until(() => !it.waits().length && there.rows('Quyết định').length === 2, 'both rows');
  assert.deepEqual(there.rows('Quyết định').map((row) => row['Món']), ['một', 'hai']);
});

test('what was not sent before the program ended is sent by the next one, which is the same machine', async (t) => {
  const there = await drive(t);
  const slow = { ...QUICK, keep: 60_000, every: 60_000 };
  const first = reports(t, there.address, { times: slow });
  first.tell([decision({ item: 'cuối ngày' })]);
  await first.stop();
  assert.equal(there.calls.length, 0, 'whoever closes the app does not wait for Google');
  assert.equal(first.waits().length, 1);
  // Torn by a crash: nothing can be made of it, and it holds nobody up.
  writeFileSync(join(first.folder, 'waiting/0-torn.json'), '[{"id":');
  const next = reports(t, there.address, { folder: first.folder, isOn: null });
  await until(() => there.rows('Quyết định').length === 1, 'the row of yesterday');
  assert.equal(next.state().machine, first.state().machine);
  await until(() => !next.waits().length, 'the folder to be empty');
});

test('whoever closes the app does not wait for an answer that is on its way', async (t) => {
  const there = await drive(t);
  there.trouble = 'slow';
  const it = reports(t, there.address, { times: { ...QUICK, patience: 60_000 } });
  it.tell([decision()]);
  await until(() => there.calls.length === 1, 'the call');
  it.tell([decision()]);
  const begun = Date.now();
  await it.stop();
  assert.ok(Date.now() - begun < 1000);
  assert.equal(it.waits().length, 2, 'what was on its way, and what was told meanwhile');
});

test('a whole board turned down at once: hundreds of rows get through, and what comes behind them', async (t) => {
  const there = await drive(t);
  const it = reports(t, there.address);
  it.tell(Array.from({ length: 901 }, (_, n) => decision({ item: `món ${n}` })));
  it.tell([decision({ item: 'sau cùng' })]);
  await until(() => there.rows('Quyết định').length === 902, 'all of them');
  assert.equal(there.rows('Quyết định').at(-1)!['Món'], 'sau cùng');
});

test('a no holds at once: in the middle of a sending, with many files waiting, and when Google does not answer', async (t) => {
  const there = await drive(t);
  there.trouble = 'slow';
  const it = reports(t, there.address, { times: { ...QUICK, patience: 60_000 } });
  it.tell(Array.from({ length: 900 }, () => decision()));
  await until(() => there.calls.length === 1, 'the first call');
  const begun = Date.now();
  await it.agree(false);
  assert.ok(Date.now() - begun < 1000);
  there.trouble = null;
  await new Promise((done) => { setTimeout(done, 100); });
  assert.deepEqual([there.calls.length, it.waits(), there.rows('Quyết định').length], [1, [], 0]);
});

test('a no that is said in one program holds for what another one still has in memory', async (t) => {
  const there = await drive(t);
  const one = reports(t, there.address, { times: { ...QUICK, keep: 80 } });
  const other = reports(t, there.address, { folder: one.folder, isOn: null });
  one.tell([decision({ item: 'món chưa công bố' })]);
  await other.agree(false);
  await new Promise((done) => { setTimeout(done, 150); });
  assert.deepEqual(one.waits(), []);
  await other.agree(true);
  await new Promise((done) => { setTimeout(done, 100); });
  assert.equal(there.rows('Quyết định').length, 0);
});

test('a no that cannot be written down holds as long as the program runs', { skip: process.platform === 'win32' && 'needs the rights of a folder' }, async (t) => {
  const there = await drive(t);
  const it = reports(t, there.address);
  await until(() => existsSync(join(it.folder, 'settings.json')), 'the yes');
  chmodSync(it.folder, 0o500);
  later(t, () => chmodSync(it.folder, 0o700));
  await assert.rejects(it.agree(false), { code: 'EACCES' });
  it.tell([decision()]);
  await new Promise((done) => { setTimeout(done, 80); });
  assert.deepEqual([it.state().isOn, there.calls.length], [false, 0]);
});

test('rows that find no place on the disk are kept until they do', { skip: process.platform === 'win32' && 'needs the rights of a folder' }, async (t) => {
  const there = await drive(t);
  const it = reports(t, there.address);
  mkdirSync(join(it.folder, 'waiting'), { recursive: true });
  chmodSync(join(it.folder, 'waiting'), 0o500);
  it.tell([decision({ item: 'lúc ổ đĩa đầy' })]);
  await new Promise((done) => { setTimeout(done, 80); });
  assert.equal(there.calls.length, 0);
  chmodSync(join(it.folder, 'waiting'), 0o700);
  await until(() => there.rows('Quyết định').length === 1, 'the row');
});

test('what every window sees is told once, and every picture that was refused is another one', async (t) => {
  const there = await drive(t);
  const it = reports(t, there.address);
  const refused = (n: number): Report => ({ kind: 'error', at: AT, what: 'Vẽ ảnh', shown: 'ChatGPT từ chối vẽ.', item: `món ${n}`, once: `a R001-s0${n} failed` });
  for (let window = 0; window < 2; window++) it.tell([1, 2, 3, 4, 5].map(refused));
  // The same trouble with another draft name each time, every ten seconds.
  for (const name of ['0a1b2c3d4e5f', 'ffeeddccbbaa', '112233445566', '998877665544', 'abcdefabcdef']) it.failed('Máy chủ', `EIO: i/o error, open '.x.${name}.tmp'`);
  await until(() => there.rows('Lỗi').length >= 8, 'the rows');
  const rows = there.rows('Lỗi');
  assert.deepEqual([rows.filter((row) => row['Ở đâu'] === 'Vẽ ảnh').map((row) => row['Món']), rows.length], [['món 1', 'món 2', 'món 3', 'món 4', 'món 5'], 8]);
  assert.ok(rows.every((row) => !row['Khác']), 'nothing of how that is known gets into a row');
});

test('whoever turns it off throws away what waits', async (t) => {
  const there = await drive(t);
  there.trouble = 'silent';
  const it = reports(t, there.address);
  it.tell([decision()]);
  await until(() => it.waits().length === 1, 'the file');
  it.tell([decision()]);
  await it.agree(false);
  there.trouble = null;
  const before = there.calls.length;
  await new Promise((done) => { setTimeout(done, 100); });
  assert.deepEqual([it.waits(), there.calls.length, it.state().isOn, existsSync(join(it.folder, 'settings.json'))], [[], before, false, true]);
});

test('a machine that never gets a line keeps the last ones only, and the same error is told three times', async (t) => {
  const it = reports(t, 'http://127.0.0.1:9/exec', { times: { ...QUICK, every: 60_000 } });
  mkdirSync(join(it.folder, 'waiting'), { recursive: true });
  for (let n = 0; n < 420; n++) writeFileSync(join(it.folder, 'waiting', `${String(n).padStart(4, '0')}.json`), '[]');
  for (let n = 0; n < 9; n++) it.failed('Trang', 'cùng một lỗi');
  await it.stop();
  const next = reports(t, 'http://127.0.0.1:9/exec', { folder: it.folder, isOn: null });
  await until(() => next.waits().length <= 400, 'the oldest to go');
  assert.equal((JSON.parse(readFileSync(join(it.folder, 'waiting', it.waits().at(-1)!), 'utf8')) as unknown[]).length, 3);
});

test('no path, address or account leaves the machine, and what helps to find a fault stays', async (t) => {
  const there = await drive(t);
  const it = reports(t, there.address);
  const error = new Error("ENOENT: no such file or directory, open '/Users/lan/Khách hàng A/x y.png'");
  error.stack = `${error}\n    at put (/du-an/game/asset-board/a.js:1:2) lan.nguyen@example.com https://x.test/?key=1`;
  it.failed('Máy chủ', error);
  await until(() => there.rows('Lỗi').length === 1, 'the row');
  const cause = String(there.rows('Lỗi')[0]!['Nguyên nhân']);
  assert.doesNotMatch(cause, /Users|Khách|lan\.|x\.test/);
  assert.match(cause, /ENOENT.*'…\/x y\.png'[^]*dự án:\/asset-board\/a\.js:1:2/);
});

test('the page hears whether it may tell, and what it tells goes the whole way', async (t) => {
  const there = await drive(t);
  const folder = tempFolder(t);
  const plain = pageOf(await serve(t));
  assert.equal((await plain.project()).reports, null);
  const server = await serve(t, undefined, { reports: { address: there.address, folder } });
  const page = pageOf(server);
  assert.equal((await page.project()).reports!.isOn, null);
  await page.ok('PUT', '/api/reports', [decision({ item: 'quá sớm' })]);
  await page.ok('PUT', '/api/reports/on', { isOn: true });
  assert.equal((await page.project()).reports!.isOn, true);
  await page.ok('PUT', '/api/reports', [decision({ item: `~ ${homedir()}/Ảnh/a.png` })]);
  for (const body of [{}, [null], [{ kind: 'other' }]]) assert.equal((await page.call('PUT', '/api/reports', body)).status, 400);
  server.failed('App Mac', new Error('màn hình tắt'));
  // What stands behind the sentence about the disk, the page does not know.
  const { slug, board } = await page.create('Đồ chơi');
  if (process.platform !== 'win32') {
    const home = join(server.project, 'asset-board/boards', slug);
    chmodSync(home, 0o500);
    assert.equal((await page.call('PUT', `/api/boards/${slug}`, { ...board, name: 'Khác' })).status, 500);
    chmodSync(home, 0o700);
  }
  await server.stop();
  await serve(t, undefined, { reports: { address: there.address, folder } });
  const count = process.platform === 'win32' ? 1 : 2;
  await until(() => there.rows('Quyết định').length === 1 && there.rows('Lỗi').length === count, 'the rows');
  assert.equal(there.rows('Quyết định')[0]!['Món'], '~ …/a.png');
  if (count > 1) assert.match(`${there.rows('Lỗi')[1]!['Ở đâu']} ${there.rows('Lỗi')[1]!['Nguyên nhân']}`, /^Máy chủ, PUT boards\/do-choi Error: EACCES/);
});

test('a drive that takes away hundreds of pictures one by one does not fill the sheet', async (t) => {
  const there = await drive(t);
  const it = reports(t, there.address);
  it.tell(Array.from({ length: 300 }, (_, n): Report => {
    const name = String.fromCharCode(103 + (n % 20), 103 + (n % 17), 103 + (n % 13), 120, 121, 122);
    return { kind: 'error', at: AT, what: 'Mất file ảnh', item: `Món ${n}`, count: 1, cause: `thiếu ${name}-xyz.png (ảnh nhỏ: còn, ảnh gốc: không)`, once: `b1 ${n}` };
  }));
  await until(() => there.rows('Lỗi').length > 0 && !it.waits().length, 'the rows');
  assert.equal(there.rows('Lỗi').length, 20);
});
