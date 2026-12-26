/** Files that cannot be read for a while, because Git left a conflict in them: nothing is written over them, and nothing here is lost. */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import type { Item } from '../../../src/shared/types.ts';
import { bring, browser, item, open, outside, request, settle, shot, style, variant, world, type World } from './fake.ts';

beforeEach(() => { mock.timers.enable({ apis: ['setTimeout'] }); });
afterEach(() => { mock.timers.reset(); });
const pass = async (ms: number) => { mock.timers.tick(ms); await settle(); };

const project = () => world([
  {
    slug: 'a', name: 'Đồ chơi', items: ['i1', 'i2', 'i3'].map((id) => item(id, { variants: [variant(`v${id}`)] })),
    requests: [request('R001', [shot('R001-s01', ['i1', 'i2'])])],
  },
  { slug: 'b', items: [item('i9')], requests: [request('R001', [shot('R001-s01', ['i9'])])] },
]);
const rows = (disk: World) => disk.boards.get('a')!.items;
const change = (disk: World, id: string, patch: Partial<Item>) => { rows(disk).set(id, { ...rows(disk).get(id)!, ...patch }); };
const tear = (disk: World, path = 'boards/a') => outside(disk, () => { disk.torn.add(path); });
const mend = (disk: World) => outside(disk, () => { disk.torn.clear(); });
type Page = Awaited<ReturnType<typeof open>>;
const said = ({ store }: Page) => store.get().notices.map(({ kind, text }) => `${kind}: ${text}`);
/** What the host was told last about unsaved work. */
const dirty = ({ frame }: Page) => frame.posted.flatMap((message) => (message.type === 'dirty' ? [message.dirty] : [])).at(-1);

test('a board file that cannot be read any more: nothing is written over anything, and later all goes on', async () => {
  const at = await open(project());
  const { disk, store, row } = at;
  store.editItem('i1', { name: 'Của tôi' });
  store.setBoard({ variants: 5 });
  // A pull: the board file has a conflict, and a colleague's lock came into a row that Git could join.
  await outside(disk, () => { disk.torn.add('boards/a'); change(disk, 'i1', { variants: [variant('vi1', { state: 'picked', slot: 1 })] }); });
  assert.deepEqual([store.get().open, store.get().project!.boards.map(({ slug }) => slug)], [null, ['a', 'b']]);
  const [why, ...more] = said(at);
  assert.match(why!, /^error: Board “Đồ chơi” đang có xung đột Git\. Không có gì bị mất, nhưng đừng đóng Asset Board/);
  assert.equal(more.length, 0);
  await bring(disk, 'R001-s01.png', 'xx');
  await pass(60_000);
  assert.deepEqual([disk.log.filter((call) => call.startsWith('save')), disk.boards.get('a')!.inbox.size, dirty(at)], [[], 1, true]);
  assert.equal(rows(disk).get('i1')!.variants[0]!.state, 'picked');
  await assert.rejects(store.openBoard('a'), (error: Error) => why === `error: ${error.message}`);

  // The conflict is settled by hand, with the colleague's settings.
  await outside(disk, () => { disk.torn.clear(); disk.boards.get('a')!.board = { ...disk.boards.get('a')!.board, mode: 'single' }; });
  assert.deepEqual(said(at), ['done: Board “Đồ chơi” đọc lại được rồi, mở ra là làm tiếp được.']);
  assert.equal(store.get().open, null);
  await store.openBoard('a');
  await settle();
  await pass(400);
  const { name, variants } = rows(disk).get('i1')!;
  assert.deepEqual([name, variants.map(({ state }) => state)], ['Của tôi', ['picked', 'new']]);
  const { board, inbox } = disk.boards.get('a')!;
  assert.deepEqual([board.variants, board.mode, inbox.size, dirty(at)], [5, 'single', 0, false]);
  assert.deepEqual([row('i1'), store.get().open!.board], [rows(disk).get('i1'), board]);
  store.undo();
  assert.equal(row('i1')!.name, 'Món i1');
});

test('a board without unsaved work that cannot be read: one notice in the words of now, and the other boards go on', async () => {
  const at = await open(project());
  const { disk, store, row } = at;
  await tear(disk);
  assert.deepEqual(said(at), ['error: Board “Đồ chơi” đang có xung đột Git. Không có gì bị mất.']);
  disk.boards.get('a')!.board = { ...disk.boards.get('a')!.board, name: 'Tên khác' };
  await assert.rejects(store.openBoard('a'), { message: 'Board “Tên khác” đang có xung đột Git. Không có gì bị mất.' });
  // Whoever tried shows the new sentence, and the old one is gone.
  assert.deepEqual(said(at), []);
  store.notify('error', 'Board “Tên khác” đang có xung đột Git. Không có gì bị mất.');
  await store.openBoard('b');
  await bring(disk, 'R001-s01.png', 'x', 'b');
  assert.equal(row('i9')!.variants.length, 1);
  // Settled without a word from the server: opening it is enough.
  disk.torn.clear();
  await store.openBoard('a');
  assert.deepEqual(said(at), ['done: Đã nhận 1 ảnh cho 1 món.']);
});

test('a board that is gone takes the unsaved work along that was kept of it', async () => {
  const { leave } = browser();
  const at = await open(project());
  const { disk, store } = at;
  store.editItem('i1', { name: 'Của tôi' });
  await tear(disk);
  assert.deepEqual([dirty(at), leave()], [true, true]);
  await outside(disk, () => { disk.torn.clear(); disk.boards.delete('a'); });
  await pass(400);
  assert.deepEqual([said(at), store.get().project!.boards.map(({ slug }) => slug), dirty(at), leave()], [[], ['b'], false, false]);
  // Removed here, its notice goes as well.
  await store.openBoard('b');
  await outside(disk, () => { disk.torn.add('boards/b'); }, 'b');
  assert.match(said(at).join(), /^error: Board “b” đang có xung đột Git/);
  await store.deleteBoard('b');
  assert.deepEqual([said(at), store.get().project!.boards], [[], []]);
});

test('another board took the name of the open one, or of one with unsaved work: they are not mixed', async () => {
  for (const torn of [false, true]) {
    const at = await open(project());
    const { disk, store } = at;
    store.editItem('i1', { name: 'Của tôi' });
    store.place({ vi1: [900, 900] });
    if (torn) await tear(disk);
    const old = disk.boards.get('a')!;
    const other = { ...old, board: { ...old.board, id: 'moi', name: 'Mới' }, items: new Map(), requests: new Map(), layout: { ...old.layout, id: 'moi', places: {} } };
    await outside(disk, () => { disk.torn.clear(); disk.boards.set('a', other); });
    assert.deepEqual([store.get().open, store.get().project!.boards.map(({ name }) => name)], [null, ['Mới', 'b']]);
    assert.match(said(at).join(), torn ? /^done: Board “Mới” đọc lại được rồi/ : /^error: Board “Đồ chơi” không còn trong project/);
    await store.openBoard('a');
    await store.flush();
    assert.deepEqual([store.get().open!.board.name, store.get().open!.items, rows(disk).size, disk.boards.get('a')!.layout], ['Mới', [], 0, other.layout]);
  }
});

test('a board that could not be read is looked at before or after it is opened again, never meanwhile', async () => {
  for (const first of ['look', 'open']) {
    const { disk, store } = await open(project());
    await tear(disk);
    const answers: (() => void)[] = [];
    let loads = 0;
    disk.after = (call) => (call === 'loadBoard a' ? new Promise<void>((done) => { loads++; answers.push(done); }) : undefined);
    disk.torn.clear();
    if (first === 'look') await mend(disk);
    const going = store.openBoard('a');
    await settle();
    if (first === 'open') await mend(disk);
    // The server takes the page for one that knows what it has read. Of two readings at once the older could be the one that is shown.
    assert.equal(answers.length, 1);
    while (answers.length) { answers.shift()!(); await settle(); }
    await going;
    assert.deepEqual([store.get().open!.slug, loads], ['a', first === 'look' ? 2 : 1]);
  }
});

test('pictures the person was just adding when the board had to be closed are there when it is opened again', async () => {
  const { disk, store, row } = await open(project());
  let answer = () => {};
  disk.after = (call) => (call.startsWith('putPicture thumbs') ? new Promise<void>((done) => { answer = done; }) : undefined);
  const adding = store.dropPictures('i3', [new File(['ảnh'], 'a.png')]);
  await settle();
  await tear(disk);
  answer();
  await adding;
  await settle();
  assert.equal(store.get().open, null);
  await mend(disk);
  await store.openBoard('a');
  await pass(400);
  assert.deepEqual([row('i3')!.variants.length, rows(disk).get('i3')!.variants.length], [2, 2]);
});

test('one item whose file cannot be written holds up nothing else, and is kept until it can', async () => {
  const at = await open(project());
  const { disk, store, row } = at;
  await tear(disk, 'boards/a/items/i2');
  assert.equal(row('i2'), undefined, 'a row that nobody has touched here is shown again when it can be read');
  await mend(disk);
  store.editItem('i2', { name: 'Hai' });
  disk.torn.add('boards/a/items/i2');
  store.editItem('i1', { name: 'Một' });
  store.editItem('i3', { name: 'Ba' });
  store.renameBoard('Tên mới');
  await store.flush();
  assert.deepEqual([rows(disk).get('i1')!.name, rows(disk).get('i3')!.name, disk.boards.get('a')!.board.name], ['Một', 'Ba', 'Tên mới']);
  const [why] = said(at);
  assert.match(why!, /^error: Có thay đổi chưa lưu được, những thay đổi khác vẫn lưu\. File boards\/a\/items\/i2 đang có xung đột Git\. Đừng đóng/);
  assert.ok(store.get().open!.problems.length, 'the bar across the top names the file too');

  // What comes after it is saved in the usual rhythm, and neither requests nor going to another board wait for it.
  store.editItem('i1', { name: 'Một nữa' });
  await pass(400);
  assert.equal(rows(disk).get('i1')!.name, 'Một nữa');
  assert.match((await store.makeRequest({ kind: 'items', items: ['i1', 'i3'] })).line, /R002[a-z]{4}\.md/);
  await store.openBoard('b');
  await pass(60_000);
  assert.deepEqual([said(at), dirty(at)], [[why], true]);
  await store.openBoard('a');
  assert.equal(row('i2')!.name, 'Hai');
  await outside(disk, () => { disk.torn.clear(); change(disk, 'i2', { note: 'Của bạn' }); });
  assert.deepEqual([rows(disk).get('i2')!.name, rows(disk).get('i2')!.note], ['Hai', 'Của bạn']);
  assert.deepEqual([said(at), dirty(at)], [['done: Đã lưu lại được mọi thay đổi.'], false]);
});

test('an item whose file cannot be written: removing its row waits as well, removing its board does not', async () => {
  const at = await open(project());
  const { disk, store, row } = at;
  disk.torn.add('boards/a/items/i2');
  store.removeItems(['i2']);
  await store.flush();
  assert.match(said(at).join(), /Có thay đổi chưa lưu được/);
  await mend(disk);
  assert.deepEqual([row('i2'), rows(disk).has('i2')], [undefined, false]);
  store.editItem('i1', { name: 'Của tôi' });
  disk.torn.add('boards/a/items/i1');
  await store.flush();
  assert.equal(dirty(at), true);
  await store.deleteBoard('a');
  assert.deepEqual([dirty(at), said(at).filter((text) => text.includes('chưa lưu được'))], [false, []]);
});

test('a style whose file is torn, made again under its old name, is another style; the board keeps its own until the person chooses', async () => {
  const disk = world([{ slug: 'a', items: [item('i1')], board: { styleId: 'mem' } }], [style('mem', { name: 'Mềm' })]);
  disk.torn.add('styles/mem');
  const at = await open(disk);
  const { store } = at;
  await store.createStyle('Mềm');
  store.editItem('i1', { name: 'A' });
  await store.flush();
  const [made] = store.get().project!.styles;
  assert.match(made!.id, /^mem-[a-z]{4}$/);
  assert.deepEqual([rows(disk).get('i1')!.name, disk.styles.get(made!.id)!.name], ['A', 'Mềm']);
  const used = () => [store.get().open!.board.styleId, disk.boards.get('a')!.board.styleId];
  assert.deepEqual(used(), ['mem', 'mem']);
  assert.match(said(at).join(), /^info: Đã tạo bộ “Mềm”\. Board này vẫn giữ bộ cũ/);
  await mend(disk);
  assert.equal(store.get().project!.styles.length, 2);
  // By hand, also while its own cannot be read.
  await outside(disk, () => { disk.torn.add('styles/mem'); disk.styles.set('mem', style('mem', { name: 'Của bạn' })); });
  store.setBoard({ styleId: made!.id });
  await store.flush();
  assert.deepEqual(used(), [made!.id, made!.id]);
  // One that can be read makes way for a new one, as does none at all.
  await store.createStyle('Cứng');
  assert.match(used()[1]!, /^cung-[a-z]{4}$/);
});

test('a style that two change at once: both are kept, also while its file is torn', async () => {
  const at = await open(world([{ slug: 'a', items: [item('i1')], board: { styleId: 'mem' } }], [style('mem', { refs: ['a.png'] }), style('cu')]));
  const { disk, store } = at;
  store.editStyle('mem', { rules: 'Của tôi' });
  disk.torn.add('styles/mem');
  disk.torn.add('styles/cu');
  await store.flush();
  assert.match(said(at).join(), /File styles\/mem đang có xung đột Git/);
  assert.deepEqual(store.get().project!.styles.map(({ id, rules }) => [id, rules]), [['mem', 'Của tôi']]);
  await outside(disk, () => { disk.torn.clear(); disk.styles.set('mem', style('mem', { name: 'Tên của bạn', refs: ['a.png', 'b.png'] })); });
  assert.deepEqual(disk.styles.get('mem'), style('mem', { name: 'Tên của bạn', rules: 'Của tôi', refs: ['a.png', 'b.png'] }));
  assert.deepEqual(store.get().project!.styles.map(({ id }) => id), ['mem', 'cu']);
  assert.deepEqual(said(at), ['done: Đã lưu lại được mọi thay đổi.']);
});

test('a layout that cannot be read: the pictures stay where they are, a move is kept, and nothing is written over the file', async () => {
  const at = await open(project());
  const { disk, store } = at;
  const folder = disk.boards.get('a')!;
  const places = () => store.get().open!.layout.places;
  store.place({ vi1: [900, 900] });
  await store.flush();
  const [before, file] = [places(), folder.layout];
  await tear(disk, 'boards/a/layout');
  await pass(60_000);
  assert.deepEqual([places(), said(at), dirty(at), folder.layout === file], [before, [], false, true]);
  assert.match(store.get().open!.problems.join(), /File boards\/a\/layout đang có xung đột Git/);
  // Pictures asked for meanwhile find a place, and nothing is the matter with that. One that is moved is a change that cannot be saved.
  await store.makeRequest({ kind: 'items', items: ['i3'] });
  await pass(400);
  assert.deepEqual([said(at), Object.keys(places()).length], [[], Object.keys(before).length + 3]);
  store.place({ vi2: [-500, -500] });
  await pass(400);
  assert.match(said(at).join(), /^error: Có thay đổi chưa lưu được, những thay đổi khác vẫn lưu\. File boards\/a\/layout đang có xung đột Git/);
  assert.deepEqual([dirty(at), folder.layout === file], [true, true]);

  // A colleague moved another one, and somebody mended the file.
  await outside(disk, () => { disk.torn.clear(); folder.layout = { ...file, places: { ...file.places, vi3: [700, -700] } }; });
  await pass(400);
  assert.deepEqual([places().vi1, places().vi2, places().vi3], [[900, 900], [-500, -500], [700, -700]]);
  assert.deepEqual([folder.layout.places, dirty(at), said(at)], [places(), false, ['done: Đã lưu lại được mọi thay đổi.']]);
});

test('a board that is opened while its layout cannot be read: places are found and not saved, later all lies where the file says', async () => {
  const disk = project();
  const folder = disk.boards.get('a')!;
  folder.layout = { ...folder.layout, places: { ...folder.layout.places, vi1: [900, 900] } };
  delete folder.layout.places.vi3;
  const { places } = folder.layout;
  disk.torn.add('boards/a/layout');
  const at = await open(disk);
  await pass(60_000);
  const shown = () => at.store.get().open!.layout.places;
  assert.deepEqual([Object.keys(shown()).length, disk.log.filter((call) => call.startsWith('save')), said(at), dirty(at)], [5, [], [], undefined]);
  await mend(disk);
  await pass(400);
  assert.deepEqual(shown(), { ...places, vi3: shown().vi3 });
  assert.deepEqual([folder.layout.places, disk.log.filter((call) => call.startsWith('save'))], [shown(), ['saveLayout a']]);
});
