/** A picture that was asked for because of one outlined part, on its way from the inbox to the board. */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { ApiError } from '../../../src/web/app/api.ts';
import { bring, item, open, pictures, request, settle, shot, variant, world } from './fake.ts';

beforeEach(() => { mock.timers.enable({ apis: ['setTimeout'] }); });
afterEach(() => { mock.timers.reset(); mock.restoreAll(); });

const AREA = 'vung-1.png';
/** A bear, and a request for its bow. `files`: what is in the folder with the pictures. */
function project(files: Record<string, string> = { 'v1.png': 'gau', [AREA]: 'gau khoanh', 'vung-1-trong.png': 'no' }) {
  const asked = (n: number) => shot(`R001-s0${n}`, ['i1'], { from: 'v1', wish: 'nơ đỏ', area: AREA });
  const disk = world([{ slug: 'a', items: [item('i1', { variants: [variant('v1')] })], requests: [request('R001', [asked(1), asked(2)])] }]);
  for (const [file, text] of Object.entries(files)) disk.boards.get('a')!.pictures.set(`images/${file}`, new Blob([text]));
  return disk;
}
type Page = Awaited<ReturnType<typeof open>>;
const latest = ({ row }: Page) => row('i1')!.variants.at(-1)!;
const fileOf = async (at: Page) => at.disk.boards.get('a')!.pictures.get(`images/${latest(at).file}`)!.text();
/** The server answers for a file that is not there. */
const missing = () => mock.method(globalThis, 'fetch', async () => new Response(null, { status: 404 }));

test('only the outlined part goes into the original, and nobody has to look at it', async () => {
  const at = await open(project());
  // The cut alone would be uncertain: it does not matter any more.
  await bring(at.disk, 'R001-s01.png', 'x?');
  assert.equal(await fileOf(at), 'gau + x? 0 in no');
  const { check, parent, width, height } = latest(at);
  assert.deepEqual([check, parent, width, height], [false, 'v1', 'gau'.length, 1], 'as large as the original');
  assert.deepEqual(at.shots(), ['done', 'waiting']);
  assert.deepEqual(at.texts(), ['Đã nhận 1 ảnh cho 1 món.']);
});

test('one that shows something else stays as it came, and somebody should look at it', async () => {
  const at = await open(project(), { work: { async takeIn(...args) {
    const taken = await pictures.takeIn(...args);
    return { ...taken, cuts: [{ ...taken.cuts[0]!, png: new Blob(['other']) }] };
  } } });
  await bring(at.disk, 'R001-s01.png', 'x');
  assert.deepEqual([await fileOf(at), latest(at).check, latest(at).width], ['other', true, 300]);
});

test('without the original, or without the file of the part, it is taken in as it came', async () => {
  const at = await open(project({ 'v1.png': 'gau' }));
  missing();
  await bring(at.disk, 'R001-s01.png', 'x');
  assert.deepEqual([await fileOf(at), latest(at).check], ['x 0', true]);
  const gone = await open(project());
  gone.disk.boards.get('a')!.items.set('i1', item('i1'));
  gone.disk.emit({ type: 'changed', slug: 'a' });
  await settle();
  await bring(gone.disk, 'R001-s02.png', 'x');
  assert.deepEqual([await fileOf(gone), latest(gone).check, gone.shots()], ['x 0', true, ['waiting', 'done']]);
});

test('a worker that breaks down once does not cost the part, and a file nobody can open does not hold up the picture', async () => {
  let calls = 0;
  const graft: typeof pictures.graft = async (...args) => { if (!calls++) throw new Error('Phần xử lý ảnh bị dừng giữa chừng.'); return pictures.graft(...args); };
  const at = await open(project(), { work: { graft } });
  await bring(at.disk, 'R001-s01.png', 'x');
  assert.deepEqual([calls, await fileOf(at)], [2, 'gau + x 0 in no']);
  const broken = await open(project(), { work: { graft: async () => { throw new Error('File ảnh bị hỏng.'); } } });
  await bring(broken.disk, 'R001-s01.png', 'x');
  assert.deepEqual([await fileOf(broken), latest(broken).check, broken.shots()], ['x 0', true, ['done', 'waiting']]);
});

test('while the server is silent the picture waits, and gets its part once it is back', async () => {
  const at = await open(project());
  const silent = mock.method(globalThis, 'fetch', async () => { throw new ApiError(0, 'Không kết nối được.'); });
  await bring(at.disk, 'R001-s01.png', 'x');
  assert.deepEqual([at.row('i1')!.variants.length, at.shots(), at.disk.boards.get('a')!.inbox.size], [1, ['waiting', 'waiting'], 1]);
  silent.mock.restore();
  mock.timers.tick(1000);
  await settle();
  assert.equal(await fileOf(at), 'gau + x 0 in no');
});

test('two windows that take the same picture in write the same', async () => {
  const [one, other] = [await open(project()), await open(project())];
  for (const at of [one, other]) await bring(at.disk, 'R001-s01.png', 'x');
  assert.deepEqual(latest(one), latest(other));
  assert.equal(await fileOf(one), await fileOf(other));
});
