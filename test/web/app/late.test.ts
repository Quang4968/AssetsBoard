/** Pictures that come at a bad moment: a file they belong to cannot be read just then, or somebody else was faster. None gets lost, and none comes twice. */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { ApiError } from '../../../src/web/app/api.ts';
import { bring, item, open, outside, request, settle, shot, world, type World } from './fake.ts';

beforeEach(() => { mock.timers.enable({ apis: ['setTimeout'] }); });
afterEach(() => { mock.timers.reset(); });
const pass = async (ms: number) => { mock.timers.tick(ms); await settle(); };

const project = () => world([{ slug: 'a', items: ['i1', 'i2', 'i3'].map((id) => item(id)), requests: [request('R001', [shot('R001-s01', ['i1', 'i2'])])] }]);
type Page = Awaited<ReturnType<typeof open>>;
const counts = ({ row }: Page, ...ids: string[]) => ids.map((id) => row(id)?.variants.length ?? null);
/** What the disk has of it: pictures per item, the shot, files left in the inbox. */
const kept = (disk: World) => {
  const { items, requests, inbox } = disk.boards.get('a')!;
  return [[...items.values()].map(({ variants }) => variants.length), requests.get('R001')!.request.shots[0]!.state, inbox.size];
};
/** Holds the first call of this name back until it is let go. */
function pause(disk: World, name: string) {
  const waiting: { go: () => void } = { go: () => {} };
  let once = true;
  disk.before = (call) => { if (once && call.startsWith(name)) { once = false; return new Promise<void>((done) => { waiting.go = done; }); } return undefined; };
  return waiting;
}

test('an item whose file cannot be read for now gets its picture once it can', async () => {
  const disk = project();
  disk.torn.add('boards/a/items/i2');
  disk.drop('a', 'R001-s01.png', 'xx');
  const at = await open(disk);
  assert.deepEqual([counts(at, 'i1', 'i2'), at.shots(), at.texts()], [[1, null], ['waiting'], ['Đã nhận 1 ảnh cho 1 món.']]);
  // Someone settled the conflict in Git.
  await outside(disk, () => { disk.torn.clear(); });
  assert.deepEqual([counts(at, 'i1', 'i2'), at.shots(), kept(disk)], [[1, 1], ['done'], [[1, 1, 0], 'done', 0]]);
});

test('an item that can be read again while its sheet is cut, or no longer: the sheet is done when both have their part', async () => {
  for (const before of [true, false]) {
    const disk = project();
    if (before) disk.torn.add('boards/a/items/i1');
    const at = await open(disk);
    const waiting = pause(disk, 'putPicture thumbs');
    await bring(disk, 'R001-s01.png', 'xx');
    await outside(disk, () => { if (before) disk.torn.clear(); else disk.torn.add('boards/a/items/i1'); });
    waiting.go();
    await settle();
    if (!before) {
      assert.deepEqual([counts(at, 'i1', 'i2'), at.shots(), disk.boards.get('a')!.inbox.size], [[null, 1], ['waiting'], 1]);
      await outside(disk, () => { disk.torn.clear(); });
    }
    assert.deepEqual([counts(at, 'i1', 'i2'), kept(disk)], [[1, 1], [[1, 1, 0], 'done', 0]]);
  }
});

test('an item that can be read again just when the rest of its sheet is saved gets its part without another word', async () => {
  const disk = project();
  disk.torn.add('boards/a/items/i1');
  const at = await open(disk);
  const waiting = pause(disk, 'saveItems');
  await bring(disk, 'R001-s01.png', 'xx');
  await outside(disk, () => { disk.torn.clear(); });
  // Something more to save: the new look into the inbox ends before the sheet is through.
  at.store.editItem('i3', { name: 'Xe' });
  waiting.go();
  await settle();
  assert.deepEqual([counts(at, 'i1', 'i2'), kept(disk)], [[1, 1], [[1, 1, 0], 'done', 0]]);
});

test('a request that cannot be read while its sheet is cut hears of the sheet later', async () => {
  for (const state of ['waiting', 'failed'] as const) {
    const disk = project();
    disk.boards.get('a')!.requests.set('R001', { text: '', request: request('R001', [shot('R001-s01', ['i1', 'i2'], { state })]) });
    const at = await open(disk);
    const cutting = pause(disk, 'putPicture thumbs');
    await bring(disk, 'R001-s01.png', 'xx');
    await outside(disk, () => { disk.torn.add('boards/a/requests/R001'); });
    const saving = pause(disk, 'saveItems');
    cutting.go();
    await settle();
    assert.deepEqual([counts(at, 'i1', 'i2'), disk.boards.get('a')!.inbox.size], [[1, 1], 1]);
    // It is back, as it was before the sheet came, while the items are still being saved.
    await outside(disk, () => { disk.torn.clear(); });
    saving.go();
    await settle();
    assert.deepEqual([at.shots(), kept(disk)], [['done'], [[1, 1, 0], 'done', 0]], state);
  }
});

test('an item whose file cannot be written: its sheet stays in the inbox until it can', async () => {
  const at = await open(project());
  const { disk } = at;
  disk.torn.add('boards/a/items/i2');
  await bring(disk, 'R001-s01.png', 'xx');
  assert.deepEqual([kept(disk)[0], disk.boards.get('a')!.inbox.size], [[1, 0, 0], 1]);
  await outside(disk, () => { disk.torn.clear(); });
  assert.deepEqual([at.shots(), kept(disk)], [['done'], [[1, 1, 0], 'done', 0]]);
});

test('a sheet that cannot be saved: one notice and not two, and it is through as soon as saving works', async () => {
  const at = await open(project());
  const { disk } = at;
  disk.before = (call) => { if (call.startsWith('save')) throw new ApiError(500, 'Ổ đĩa đã đầy.'); };
  await bring(disk, 'R001-s01.png', 'xx');
  await pass(1000);
  assert.deepEqual(at.texts().map((text) => text.slice(0, 13)).filter((text) => text.startsWith('Chưa')), ['Chưa lưu được']);
  assert.equal(disk.boards.get('a')!.inbox.size, 1);
  disk.before = () => undefined;
  await pass(2000);
  assert.deepEqual([at.shots(), kept(disk)], [['done'], [[1, 1, 0], 'done', 0]]);
});

test('a file that another window has taken in by now is no news', async () => {
  const at = await open(project());
  const file = at.disk.drop('a', 'R001-s01.png', 'xx');
  at.disk.boards.get('a')!.inbox.clear();
  at.disk.emit({ type: 'inbox', slug: 'a', file });
  await settle();
  assert.deepEqual([at.shots(), at.texts(), at.store.get().working], [['waiting'], [], null]);
});

test('a picture the person has moved by now does not come back to its first row when its sheet is taken in once more', async () => {
  const disk = project();
  const first = await open(disk);
  disk.before = (call) => { if (call.startsWith('saveRequest')) throw new ApiError(500, 'Phần mềm khác đang giữ file.'); };
  await bring(disk, 'R001-s01.png', 'xx');
  first.store.movePictures([first.row('i1')!.variants[0]!.id], 'i3');
  await pass(1000);
  first.store.stop();
  disk.before = () => undefined;
  const next = await open(disk);
  assert.deepEqual([counts(next, 'i1', 'i2', 'i3'), next.shots(), next.texts()], [[0, 1, 1], ['done'], []]);
});

test('another board is opened: the picture that is being cut ends on its own board, the ones behind it wait there', async () => {
  const shots = ['01', '02'].map((n) => shot(`R001-s${n}`, ['i1']));
  const { disk, store, row, texts } = await open(world([{ slug: 'a', items: [item('i1')], requests: [request('R001', shots)] }, { slug: 'b' }]));
  const cutting = pause(disk, 'putPicture thumbs');
  for (const { file } of shots) disk.drop('a', file, 'x');
  disk.emit({ type: 'hello', writer: true });
  await settle();
  const going = store.openBoard('b');
  await settle();
  assert.equal(store.get().open!.slug, 'a');
  cutting.go();
  await going;
  const { items, requests, inbox } = disk.boards.get('a')!;
  const states = () => requests.get('R001')!.request.shots.map(({ state }) => state);
  assert.deepEqual([store.get().open!.slug, items.get('i1')!.variants.length, states(), inbox.size], ['b', 1, ['done', 'waiting'], 1]);
  await store.openBoard('a');
  await settle();
  assert.deepEqual([row('i1')!.variants.length, states(), inbox.size], [2, ['done', 'done'], 0]);
  // The same with one that the person brings.
  const adding = pause(disk, 'putPicture thumbs');
  const added = store.dropPictures('i1', [new File(['ảnh'], 'a.png')]);
  await settle();
  const again = store.openBoard('b');
  await settle();
  assert.equal(store.get().open!.slug, 'a');
  adding.go();
  await Promise.all([added, again]);
  assert.deepEqual([store.get().open!.slug, items.get('i1')!.variants.length, texts().some((text) => text.startsWith('Chưa'))], ['b', 3, false]);
});

test('an inbox that answers when its board was left already says nothing on the next one', async () => {
  const at = await open(world([{ slug: 'a' }, { slug: 'b' }]));
  const { disk, store } = at;
  disk.drop('a', 'gau.png', 'x');
  const looking = pause(disk, 'inbox');
  disk.emit({ type: 'hello', writer: true });
  await settle();
  await store.openBoard('b');
  looking.go();
  await settle();
  assert.deepEqual([store.get().open!.slug, at.texts()], ['b', []]);
  await store.openBoard('a');
  await settle();
  assert.match(at.texts().join(), /“gau\.png”/);
});
