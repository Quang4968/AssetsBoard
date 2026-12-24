import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import type { Request } from '../../../src/shared/types.ts';
import { ApiError } from '../../../src/web/app/api.ts';
import { bring, item, open, outside, page, pictures, request, settle, shot, world } from './fake.ts';

beforeEach(() => { mock.timers.enable({ apis: ['setTimeout'] }); });
afterEach(() => { mock.timers.reset(); });
const pass = async (ms: number) => { mock.timers.tick(ms); await settle(); };

const project = (...requests: Request[]) => world([{ slug: 'a', items: ['i1', 'i2', 'i3', 'i4'].map((id) => item(id)), requests }]);
type Page = ReturnType<typeof page>;
const counts = ({ row }: Page, ...ids: string[]) => ids.map((id) => row(id)!.variants.length);
const said = ({ store }: Page) => store.get().notices.map(({ kind, text }) => `${kind}: ${text}`);

test('a sheet: pictures first, then the items, then the request, and the file goes last', async () => {
  const names = ['i1', 'i2', 'i3'];
  const at = await open(project(request('R001', [shot('R001-s01', names), shot('R001-s02', names)])));
  await bring(at.disk, 'R001-s01.png', 'xxx?');
  const files = names.map((id) => at.row(id)!.variants[0]!.file);
  assert.deepEqual(at.disk.log, [
    'readInbox R001-s01.png',
    ...files.flatMap((file) => [`putPicture images ${file}`, `putPicture thumbs ${file}`]),
    'saveItems i1,i2,i3', 'saveRequest R001', 'clearInbox R001-s01.png',
  ]);
  const { id, ...rest } = at.row('i2')!.variants[0]!;
  // The time of the file: a second window that takes in the same picture makes the very same of it.
  assert.deepEqual(rest, {
    file: `${id}.png`, width: 301, height: 200, state: 'new', slot: null, requestId: 'R001', model: null, parent: null, check: true,
    createdAt: new Date(1001).toISOString(),
  });
  assert.deepEqual(at.shots(), ['done', 'waiting']);
  assert.deepEqual(said(at), ['done: Đã nhận 3 ảnh cho 3 món.']);
  // The agent's text now holds what is left to do.
  const { text } = at.disk.boards.get('a')!.requests.get('R001')!;
  assert.deepEqual([...text.matchAll(/^### \d+\. (\S+)$/gm)].map(([, file]) => file), ['R001-s02.png']);
});

test('files are taken one at a time in the order of their names, with the count left and one notice', async () => {
  const disk = project(
    request('R001', ['09', '10', '100'].map((n) => shot(`R001-s${n}`, ['i1', 'i2']))),
    request('R002', [shot('R002-s01', ['i3'])]),
  );
  for (const file of ['R002-s01.png', 'R001-s100.png', 'R001-s10.png', 'R001-s09.png', 'ghi-chu.png']) disk.drop('a', file, 'xx');
  const at = page(disk);
  const working: (string | null)[] = [];
  at.store.subscribe((state) => { if (state.working !== working.at(-1)) working.push(state.working); });
  await at.store.start();
  await settle();
  const order = ['R001-s09.png', 'R001-s10.png', 'R001-s100.png', 'R002-s01.png'];
  assert.deepEqual(disk.log.filter((call) => /^(read|clear)Inbox/.test(call)), order.flatMap((file) => [`readInbox ${file}`, `clearInbox ${file}`]));
  assert.deepEqual(working.filter(Boolean), [4, 3, 2, 1].map((n) => `Đang nhận ảnh, còn ${n}`));
  assert.equal(at.store.get().working, null);
  assert.equal(said(at)[0], 'done: Đã nhận 7 ảnh cho 3 món.');
  assert.equal(new Set(at.row('i1')!.variants.map(({ id }) => id)).size, 3);
  // It belongs to no shot, so nobody but the person decides about it.
  assert.deepEqual([...disk.boards.get('a')!.inbox.keys()], ['ghi-chu.png']);
});

const STRAY = 'Ảnh cần dùng thì kéo từ thư mục asset-board/boards/a/inbox thả vào board, không cần thì xoá file đi.';

test('files that fit no request are named once, together, with what to do about them', async () => {
  const at = await open(project(request('R001abcd', [shot('R001abcd-s01', ['i1']), shot('R001abcd-s02', ['i2'])])));
  const { disk, store } = at;
  await bring(disk, 'gau.png', 'x');
  await bring(disk, 'R007wxyz-s01.png', 'x');
  assert.deepEqual(said(at), [`error: 2 file không khớp yêu cầu nào của board này nên chưa vào món nào: “gau.png” và “R007wxyz-s01.png”. ${STRAY}`]);
  const [notice] = store.get().notices;
  await outside(disk, () => {});
  assert.equal(store.get().notices[0], notice, 'looked at again it is no news');
  store.dismiss(notice!.id);
  await outside(disk, () => {});
  assert.deepEqual(said(at), [], 'told once');
  await bring(disk, 'xe.png', 'x');
  assert.deepEqual(said(at), [`error: 1 file không khớp yêu cầu nào của board này nên chưa vào món nào: “xe.png”. ${STRAY}`]);
  // A name that is nearly right is no stranger.
  await bring(disk, 'R001abcd_s1 (1).png', 'x');
  assert.deepEqual(counts(at, 'i1'), [1]);
  const { inbox } = disk.boards.get('a')!;
  assert.deepEqual([...inbox.keys()], ['gau.png', 'R007wxyz-s01.png', 'xe.png']);
  // Cleared away by the person: the notice has nothing left to say.
  inbox.clear();
  disk.emit({ type: 'hello', writer: true });
  await settle();
  assert.deepEqual(said(at), ['done: Đã nhận 1 ảnh cho 1 món.']);
});

test('a picture of a request that was just made in another window is no stranger, nor one whose request is torn', async () => {
  const at = await open(project(request('R001', [shot('R001-s01', ['i1'])])));
  const { requests } = at.disk.boards.get('a')!;
  requests.set('R002', { request: request('R002', [shot('R002-s01', ['i2'])]), text: '' });
  await bring(at.disk, 'R002-s01.png', 'x');
  assert.deepEqual([counts(at, 'i2'), said(at)], [[1], ['done: Đã nhận 1 ảnh cho 1 món.']]);
  at.disk.torn.add('boards/a/requests/R001');
  await outside(at.disk, () => {});
  await bring(at.disk, 'R001-s01.png', 'x');
  assert.equal(said(at).length, 1);
  at.disk.torn.clear();
  await outside(at.disk, () => {});
  assert.deepEqual([counts(at, 'i1'), said(at)], [[1], ['done: Đã nhận 2 ảnh cho 2 món.']]);
});

test('a file that never becomes a whole picture fails its shot and makes room for the next try', async () => {
  const disk = project(request('R001', [shot('R001-s01', ['i1', 'i2']), shot('R001-s02', ['i3']), shot('R001-s03', ['i4'], { state: 'cancelled' })]));
  const half = disk.drop('a', 'R001-s01.png', 'nửa', true);
  disk.drop('a', 'R001-s02.error.txt', '', true);
  disk.drop('a', 'R001-s03.png', 'nửa', true);
  // It is announced once more when the page has found it by itself and is at work on the next one.
  disk.after = (call) => { if (call === 'clearInbox R001-s02.error.txt') disk.emit({ type: 'inbox', slug: 'a', file: half }); };
  const at = await open(disk);
  const broken = 'Không dùng được file ảnh vừa về: nó bị hỏng, ghi dở, hoặc lớn hơn 40 MB. Ảnh gốc nằm trong thư mục asset-board/trash của project.';
  assert.deepEqual(at.shots(), [`failed: ${broken}`, 'failed: Công cụ tạo ảnh không nói lý do.', 'cancelled']);
  assert.deepEqual(said(at), [`error: Không ra ảnh cho “Món i1” và “Món i2”: ${broken} Không ra ảnh cho “Món i3”: Công cụ tạo ảnh không nói lý do.`]);
  // The agent leaves out a picture whose file is already there.
  assert.equal(disk.boards.get('a')!.inbox.size, 0);
  assert.equal(disk.log.some((call) => call.startsWith('readInbox')), false);
  await at.store.resumeRequests(['R001']);
  await bring(disk, 'R001-s01.png', 'xx');
  assert.deepEqual(counts(at, 'i1', 'i2'), [1, 1]);
});

test('a sheet with fewer things than asked for: how many are missing, and that pictures may be with the wrong item', async () => {
  const disk = project(request('R001abcd', [1, 2, 3, 4, 5].map((n) => shot(`R001abcd-s0${n}`, ['i1', 'i2', 'i3']))));
  disk.drop('a', 'R001abcd-s01.png', 'x.x');
  disk.drop('a', 'R001abcd-s02.png', 'xxx');
  const at = await open(disk);
  const lacks = (n: number) => `Thiếu ${n} ảnh trong các món vẽ chung: “Món i1”, “Món i2” và “Món i3”. Ảnh của chúng có thể nằm nhầm chỗ, hãy xem lại rồi chuyển về đúng món.`;
  assert.deepEqual(said(at), [`error: Đã nhận 5 ảnh cho 3 món. ${lacks(1)}`]);
  assert.deepEqual(counts(at, 'i1', 'i2', 'i3'), [2, 1, 2]);
  assert.deepEqual(at.shots().slice(0, 3), ['done', 'done', 'waiting']);
  await bring(disk, 'R001abcd-s03.png', '..x');
  assert.deepEqual(said(at), [`error: Đã nhận 6 ảnh cho 3 món. ${lacks(3)}`]);
});

test('sheets that come one after the other add to the notice that is still there', async () => {
  const at = await open(project(request('R001', [1, 2, 3].map((n) => shot(`R001-s0${n}`, ['i1', 'i2'])))));
  await bring(at.disk, 'R001-s01.png', 'x.');
  await pass(60_000);
  await bring(at.disk, 'R001-s02.png', 'xx');
  assert.match(said(at).join(), /^error: Đã nhận 3 ảnh cho 2 món\. Thiếu 1 ảnh trong các món vẽ chung: “Món i1” và “Món i2”\./);
  at.store.dismiss(at.store.get().notices[0]!.id);
  await bring(at.disk, 'R001-s03.png', 'xx');
  assert.deepEqual(said(at), ['done: Đã nhận 2 ảnh cho 2 món.']);
});

test('the words of the tool mark the shot failed; the same reason is told once', async () => {
  const disk = project(request('R001', [
    shot('R001-s01', ['i1', 'i2']), shot('R001-s02', ['i3']), shot('R001-s03', ['i4'], { state: 'cancelled' }), shot('R001-s04', ['i4'], { state: 'done' }),
  ]));
  disk.drop('a', 'R001-s01.error.txt', ' Usage limit\n reached. ');
  disk.drop('a', 'R001-s02.error.txt', 'Usage limit reached.');
  disk.drop('a', 'R001-s03.error.txt', 'Busy');
  disk.drop('a', 'R001-s04.error.txt', 'Busy');
  const at = await open(disk);
  assert.deepEqual(at.shots(), ['failed: Usage limit reached.', 'failed: Usage limit reached.', 'cancelled', 'done']);
  assert.deepEqual(said(at), ['error: Không ra ảnh cho “Món i1”, “Món i2” và “Món i3”: Usage limit reached.']);
  assert.equal(disk.boards.get('a')!.inbox.size, 0);
  assert.equal(disk.boards.get('a')!.requests.get('R001')!.request.shots[0]!.state, 'failed');
});

test('what was refused is no news any more once it is asked for again or given up', async () => {
  const disk = project(request('R001', [shot('R001-s01', ['i1']), shot('R001-s02', ['i2'])]), request('R002', [shot('R002-s01', ['i3'])]));
  for (const name of ['R001-s01', 'R001-s02', 'R002-s01']) disk.drop('a', `${name}.error.txt`, 'Busy');
  const at = await open(disk);
  assert.deepEqual(said(at), ['error: Không ra ảnh cho “Món i1”, “Món i2” và “Món i3”: Busy']);
  await at.store.resumeRequests(['R001']);
  assert.deepEqual(said(at), ['error: Không ra ảnh cho “Món i3”: Busy'], 'the other request still waits for somebody');
  await bring(disk, 'R001-s01.png', 'x');
  assert.deepEqual(said(at), ['error: Đã nhận 1 ảnh cho 1 món. Không ra ảnh cho “Món i3”: Busy']);
  at.store.stopRequest('R002');
  await settle();
  assert.deepEqual(said(at).filter((text) => text.includes('Busy')), []);
  await bring(disk, 'R001-s02.error.txt', 'Busy');
  assert.equal(said(at).at(-1), 'error: Không ra ảnh cho “Món i2”: Busy');
  await bring(disk, 'R001-s02.png', 'x');
  assert.equal(said(at).at(-1), 'done: Đã nhận 1 ảnh cho 1 món.', 'it came after all');
});

test('a late picture of a failed or cancelled shot is still taken in, one of a finished shot is removed', async () => {
  const disk = project(request('R001', [
    shot('R001-s01', ['i1'], { state: 'failed', reason: 'Busy' }),
    shot('R001-s02', ['i2'], { state: 'cancelled' }), shot('R001-s03', ['i3'], { state: 'done' }),
  ]));
  for (const file of ['R001-s01.png', 'R001-s02.webp', 'R001-s03.png']) disk.drop('a', file, 'x');
  const at = await open(disk);
  assert.deepEqual(counts(at, 'i1', 'i2', 'i3'), [1, 1, 0]);
  assert.deepEqual(at.shots(), ['done', 'done', 'done']);
  assert.equal(disk.boards.get('a')!.inbox.size, 0);
  assert.deepEqual(said(at), ['done: Đã nhận 2 ảnh cho 2 món.']);
});

test('a picture nothing can be cut from fails its shot and makes room for the next try', async () => {
  const disk = project(request('R001', [shot('R001-s01', ['i1', 'i2']), shot('R001-s02', ['i3'])]));
  disk.drop('a', 'R001-s01.png', '..');
  disk.drop('a', 'R001-s02.png', 'broken');
  const at = await open(disk);
  assert.match(at.shots()[0]!, /^failed: Không tách được món nào/);
  assert.match(at.shots()[1]!, /^failed: Không đọc được ảnh vừa về\. File ảnh bị hỏng\./);
  assert.equal(at.texts().length, 1);
  // The agent leaves out a picture whose file is already there.
  assert.equal(disk.boards.get('a')!.inbox.size, 0);
  assert.match(await at.store.resumeRequests(['R001']), /R001\.md/);
  assert.deepEqual(at.shots(), ['waiting', 'waiting']);
  await bring(disk, 'R001-s01.png', 'xx');
  assert.deepEqual(counts(at, 'i1', 'i2'), [1, 1]);
});

test('a worker that breaks down once does not cost the picture', async () => {
  const disk = project(request('R001', [shot('R001-s01', ['i1'])]));
  disk.drop('a', 'R001-s01.png', 'x');
  let calls = 0;
  const at = await open(disk, { work: { async takeIn(...args) {
    if (!calls++) throw new Error('Phần xử lý ảnh bị dừng giữa chừng.');
    return pictures.takeIn(...args);
  } } });
  assert.deepEqual([calls, ...counts(at, 'i1'), ...at.shots()], [2, 1, 'done']);
});

test('a file that cannot be read does not hold up the others, and is tried again later', async () => {
  const disk = project(request('R001', [shot('R001-s01', ['i1']), shot('R001-s02', ['i2'])]));
  disk.drop('a', 'R001-s01.png', 'x');
  disk.drop('a', 'R001-s02.png', 'x');
  disk.before = (call) => { if (call === 'readInbox R001-s01.png') throw new ApiError(500, 'Phần mềm khác đang giữ file.'); };
  const at = await open(disk);
  assert.deepEqual(counts(at, 'i1', 'i2'), [0, 1]);
  assert.match(at.texts().join(), /Chưa nhận được ảnh vừa về\. Phần mềm khác đang giữ file\./);
  await pass(1000);
  await pass(2000);
  assert.equal(at.texts().filter((text) => text.includes('Chưa nhận được')).length, 1);
  disk.before = () => undefined;
  await pass(5000);
  assert.deepEqual(counts(at, 'i1'), [1]);
  assert.equal(at.texts().some((text) => text.includes('Chưa nhận được')), false);
});

test('while the server is silent one file is tried and not all of them, and the next trouble is told anew', async () => {
  const ids = ['i1', 'i2', 'i3'];
  const at = await open(project(request('R001', ids.map((id, n) => shot(`R001-s0${n + 1}`, [id])))));
  const { disk } = at;
  const troubles = () => at.texts().filter((text) => text.startsWith('Chưa nhận được ảnh vừa về.')).length;
  for (const files of [['R001-s01.png', 'R001-s02.png'], ['R001-s03.png']]) {
    disk.before = (call) => { if (call.startsWith('readInbox')) throw new ApiError(0, 'Không kết nối được.'); };
    for (const file of files) disk.drop('a', file, 'x');
    disk.log.length = 0;
    disk.emit({ type: 'hello', writer: true });
    await settle();
    assert.deepEqual([disk.log.filter((call) => call.startsWith('readInbox')).length, troubles()], [1, 1]);
    disk.before = () => undefined;
    // The first wait is short, also the second time.
    await pass(1000);
    assert.equal(troubles(), 0);
  }
  assert.deepEqual(counts(at, ...ids), [1, 1, 1]);
});

test('nothing is taken in while another window writes, everything as soon as this one may', async () => {
  const disk = project(request('R001', [shot('R001-s01', ['i1'])]));
  disk.writer = false;
  disk.drop('a', 'R001-s01.png', 'x');
  const at = await open(disk);
  await bring(disk, 'R001-s01.png', 'x');
  assert.deepEqual(counts(at, 'i1'), [0]);
  assert.deepEqual(disk.log, []);
  disk.writer = true;
  disk.emit({ type: 'writer', writer: true });
  await settle();
  assert.deepEqual(counts(at, 'i1'), [1]);
});

test('what the person changes while a picture is cut is kept, on the page and on the disk', async () => {
  const at = await open(project(request('R001', [shot('R001-s01', ['i1', 'i2'])])));
  const answers: (() => void)[] = [];
  at.disk.before = (call) => (call.startsWith('putPicture thumbs') ? new Promise<void>((done) => { answers.push(done); }) : undefined);
  await bring(at.disk, 'R001-s01.png', 'xx');
  at.store.editItem('i1', { name: 'Gấu' });
  at.store.editItem('i3', { name: 'Xe' });
  for (let n = 0; n < 2; n++) { answers.shift()!(); await settle(); }
  const { items } = at.disk.boards.get('a')!;
  for (const kept of [at.row('i1')!, items.get('i1')!]) assert.deepEqual([kept.name, kept.variants.length], ['Gấu', 1]);
  assert.equal(items.get('i3')!.name, 'Xe');
});
