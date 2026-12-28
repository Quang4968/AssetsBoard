/** The library of a style on the page: pictures that are added and taken off, the base of the board, the words of an AI, and the way back from each of them. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Library, Look, Sample } from '../../../src/shared/types.ts';
import { newLibrary } from '../../../src/core/library.ts';
import { filesIn, hasFolder, isImage, named } from '../../../src/web/app/dropped.ts';
import { deskOn } from './desk.ts';
import { browser, item, open, outside, reader, settle, style, variant, world } from './fake.ts';

const sample = (name: string, words = '', more: Partial<Sample> = {}): Sample => ({ file: `${name}.png`, name, words, ...more });
const lib = (...pictures: Sample[]): Library => ({ ...newLibrary('mem'), pictures });
/** Each picture is its own text, see `pictures` in fake.ts. */
const brought = (...names: string[]) => names.map((name) => ({ file: new File([name], `${name}.png`), name: `Kho/${name}` }));
function disk(library?: Library, refs: string[] = []) {
  const it = world([{ slug: 'a', items: [item('i1', { name: 'Gấu / bông', note: 'nâu', variants: [variant('v1')] })], board: { styleId: 'mem', variants: 1 } }, { slug: 'b', board: { styleId: 'mem' } }], [style('mem', { name: 'Mềm', refs })]);
  if (library) it.libraries.set('mem', library);
  it.boards.get('a')!.pictures.set('images/v1.png', new Blob(['ảnh v1']));
  return it;
}
async function page(library?: Library, refs?: string[]) {
  const at = await open(disk(library, refs));
  const mine = () => at.store.get().project!.libraries.find(({ id }) => id === 'mem');
  return { ...at, mine, names: () => mine()?.pictures.map(({ name }) => name).sort() ?? [], saved: () => at.disk.libraries.get('mem') };
}

test('pictures are added one after the other, each once, after its style is there, and all of them as one step', async () => {
  const { store, disk: on, names, saved, texts } = await page();
  store.editStyle('mem', { rules: 'warm' });
  await store.addSamples('mem', [...brought('tóc', 'mũ', 'tóc'), { file: new File(['{}'], 'mũ.png.meta'), name: 'x' }]);
  assert.deepEqual(names(), ['Kho/mũ', 'Kho/tóc']);
  assert.deepEqual(on.log, ['saveStyle mem', 'putRef mem', 'putRef mem', 'saveLibrary mem']);
  assert.deepEqual(await Promise.all([...on.refs.values()].map((one) => one.text())), ['tóc 512', 'mũ 512']);
  assert.deepEqual(saved(), store.get().project!.libraries[0]);
  assert.deepEqual(texts(), ['Đã thêm 2 ảnh vào kho ảnh mẫu, chưa tới 1 MB. Bỏ qua 1 ảnh đã có trong kho.'], 'the file of Unity is passed over without a word');
  assert.equal(store.get().notices[0]!.undoes, true);
  store.undo();
  assert.deepEqual([names(), on.refs.size], [[], 2], 'the files stay: a request may name them');
});

test('what cannot be used is told: only the same ones, too small, broken, and nothing that is a picture', async () => {
  const { store, texts, names } = await page();
  await store.addSamples('mem', brought('mũ'));
  const say = async (files: ReturnType<typeof brought>) => { await store.addSamples('mem', files); return texts().at(-1); };
  assert.equal(await say(brought('mũ')), 'Những ảnh này đã có trong kho.');
  assert.equal(await say(brought('x', 'mũ')), 'Chưa thêm ảnh nào. Bỏ qua 1 ảnh đã có trong kho và 1 ảnh quá nhỏ.');
  assert.equal(await say([{ file: new File(['x'], 'a.psd'), name: 'a' }]), 'Trong đó không có ảnh PNG, JPG hay WebP nào.');
  await store.addSamples('mem', brought('broken', 'nón'));
  const [bad, done] = store.get().notices.slice(-2);
  assert.deepEqual([bad!.text, bad!.isPrivate], ['Chưa thêm được 1 trong 2 ảnh. broken.png: Đây không phải file ảnh.', true]);
  assert.match(done!.text, /^Đã thêm 1 ảnh/);
  assert.deepEqual(names(), ['Kho/mũ', 'Kho/nón']);
});

test('it can be stopped, and what came until then stays and is saved', async () => {
  const { store, disk: on, saved, texts } = await page();
  const stop = new AbortController();
  let puts = 0;
  on.before = (call) => { if (call.startsWith('putRef') && ++puts === 25) stop.abort(); };
  await store.addSamples('mem', brought(...Array.from({ length: 60 }, (_, n) => `ảnh ${n}`)), stop.signal);
  assert.deepEqual([puts, saved()!.pictures.length], [25, 25]);
  assert.match(texts().at(-1)!, /^Đã thêm 25 ảnh/);
  assert.equal(on.log.filter((call) => call.startsWith('saveLibrary')).length >= 1, true);
  assert.equal(store.get().working, null);
});

test('without a server it does not go through two hundred files to say the same of each', async () => {
  const { store, disk: on, texts, saved } = await page();
  let puts = 0;
  on.before = (call) => { if (call.startsWith('putRef') && ++puts > 2) throw new Error('Ổ đĩa đầy.'); };
  await store.addSamples('mem', brought('một', 'hai', 'ba', 'bốn', 'năm'));
  assert.deepEqual([puts, saved()!.pictures.length], [3, 2]);
  assert.ok(texts().includes('Chưa thêm được 3 trong 5 ảnh. ba.png: Ổ đĩa đầy.'), texts().join('\n'));
});

test('a library holds three hundred: of a larger folder some of every part come, and a full one takes no more', async () => {
  const { store, names, texts } = await page(lib(...Array.from({ length: 290 }, (_, n) => sample(`cũ${n}`))));
  const many = ['Nam', 'Nữ'].flatMap((folder) => Array.from({ length: 620 }, (_, n) => ({ file: new File([`${folder} ${n}`], `${n}.png`), name: `${folder}/${String(n).padStart(3, '0')}` })));
  await store.addSamples('mem', many);
  assert.ok(texts().includes('Kho giữ nhiều nhất 300 ảnh. Có 1.240 ảnh nên board lấy 10 ảnh rải đều trong các thư mục con.'), texts().join('\n'));
  const came = names().filter((name) => !name.startsWith('cũ'));
  assert.deepEqual([came.length, came.filter((name) => name.startsWith('Nam/')).length], [10, 5]);
  await store.addSamples('mem', brought('nữa'));
  assert.equal(texts().at(-1), 'Kho đã đủ 300 ảnh. Bỏ bớt rồi thêm lại.');
});

test('a picture whose file has gone is brought back by adding it once more, with the words it had', async () => {
  const { store, disk: on, mine } = await page();
  await store.addSamples('mem', brought('mũ'));
  const { file } = mine()!.pictures[0]!;
  store.describeSample('mem', file, 'nón lá');
  await store.flush();
  await outside(on, () => { on.lost = { mem: [file] }; on.refs.clear(); });
  await store.addSamples('mem', brought('mũ'));
  assert.deepEqual([on.refs.size, store.get().project!.lost.mem, mine()!.pictures[0]!.words], [1, [], 'nón lá']);
});

test('what is brought back is told by itself, needs no room, and an undo of what came with it leaves it there', async () => {
  const { store, disk: on, mine, texts } = await page();
  await store.addSamples('mem', brought('mũ'));
  const { file } = mine()!.pictures[0]!;
  store.describeSample('mem', file, 'nón lá');
  await store.flush();
  const lose = () => outside(on, () => { on.lost = { mem: [file] }; on.refs.delete(`mem/${file}`); });
  await lose();
  await store.addSamples('mem', brought('mũ', 'áo'));
  assert.equal(texts().at(-1), 'Đã thêm 1 ảnh vào kho ảnh mẫu, chưa tới 1 MB. Đã có lại file cho 1 ảnh đang thiếu trong kho.');
  store.undo();
  assert.deepEqual(mine()!.pictures.map(({ name, words }) => [name, words]), [['Kho/mũ', 'nón lá']]);
  await store.addSamples('mem', brought(...Array.from({ length: 299 }, (_, n) => `đầy ${n}`)));
  await lose();
  await store.addSamples('mem', brought('áo', 'mũ', 'váy'));
  assert.deepEqual([mine()!.pictures.length, store.get().project!.lost.mem], [300, []]);
  assert.equal(texts().at(-1), 'Đã có lại file cho 1 ảnh đang thiếu trong kho.');
});

test('the same folder once more after it was stopped brings all that was left, however much is there already', async () => {
  const { store, disk: on, mine, texts } = await page();
  const folder = brought(...Array.from({ length: 280 }, (_, n) => `ảnh ${n}`));
  const stop = new AbortController();
  let puts = 0;
  on.before = (call) => { if (call.startsWith('putRef') && ++puts === 160) stop.abort(); };
  await store.addSamples('mem', folder, stop.signal);
  await store.addSamples('mem', folder);
  assert.equal(mine()!.pictures.length, 280);
  assert.equal(texts().at(-1), 'Đã thêm 120 ảnh vào kho ảnh mẫu, chưa tới 1 MB. Bỏ qua 160 ảnh đã có trong kho.');
  await store.addSamples('mem', folder);
  assert.equal(texts().at(-1), 'Những ảnh này đã có trong kho.');
  assert.equal(texts().some((text) => text.startsWith('Kho giữ nhiều nhất')), false, 'nothing was left out');
});

test('a folder with nothing in it is told as well', async () => {
  const { store, texts } = await page();
  await store.addSamples('mem', []);
  assert.deepEqual(texts(), ['Trong đó không có ảnh PNG, JPG hay WebP nào.']);
});

test('whoever takes the base of the board off hears that it is gone', async () => {
  const { store, texts } = await page({ ...lib(sample('a', '', { isBase: true }), sample('b')), base: { 'id-a': 'a.png' } });
  store.removeSamples('mem', ['b.png']);
  assert.deepEqual(texts(), ['Đã bỏ 1 ảnh khỏi kho ảnh mẫu.']);
  store.removeSamples('mem', ['a.png']);
  assert.ok(texts().includes('Ảnh vừa bỏ đang là khuôn chung nên khuôn chung của board này đã tắt.'), texts().join());
});

test('taking pictures off, and back: with their words, and the board draws from its base again', async () => {
  const { store, mine, saved, texts } = await page({ ...lib(sample('a', 'mũ', { isBase: true }), sample('b')), base: { 'id-a': 'a.png' } });
  store.removeSamples('mem', ['a.png', 'gone.png']);
  await settle();
  assert.deepEqual([mine(), saved()], [lib(sample('b')), lib(sample('b'))]);
  assert.equal(texts().at(-1), 'Đã bỏ 1 ảnh khỏi kho ảnh mẫu.');
  store.undo();
  await store.flush();
  assert.deepEqual(saved(), { ...lib(sample('a', 'mũ', { isBase: true }), sample('b')), base: { 'id-a': 'a.png' } });
});

test('the base of a board: chosen, changed, switched off, and each step back', async () => {
  const { store, mine, texts } = await page(lib(sample('cô gái'), sample('anh ấy')));
  const now = () => mine()!.base['id-a'];
  store.useBase('cô gái.png');
  assert.deepEqual([now(), mine()!.pictures.map(({ isBase }) => isBase)], ['cô gái.png', [true, undefined]]);
  assert.equal(texts().at(-1), 'Từ giờ mọi món mới trên board này vẽ theo khuôn chung “cô gái”.');
  store.useBase('anh ấy.png');
  store.useBase(null);
  assert.deepEqual([now(), mine()!.pictures.map(({ isBase }) => isBase)], [undefined, [true, true]], 'it is still there to switch to');
  store.undo();
  assert.equal(now(), 'anh ấy.png');
  store.undo();
  assert.deepEqual([now(), mine()!.pictures.map(({ isBase }) => isBase)], ['cô gái.png', [true, undefined]]);
  store.undo();
  assert.deepEqual(mine(), lib(sample('cô gái'), sample('anh ấy')));
  store.useBase('gone.png');
  assert.equal(now(), undefined);
  await store.openBoard('b');
  store.useBase('anh ấy.png');
  assert.deepEqual(mine()!.base, { 'id-b': 'anh ấy.png' }, 'each board has its own');
});

test('new items are drawn from the base, a new version is not, and what goes along is written into the request for good', async () => {
  const { store } = await page({ ...lib(sample('cô gái', '', { isBase: true }), sample('ao_dai'), sample('kiem')), base: { 'id-a': 'cô gái.png' } }, ['a.png']);
  const { request } = await store.makeRequest({ kind: 'new', text: 'áo dài' });
  const [shot] = store.get().open!.requests.find(({ id }) => id === request)!.shots;
  assert.deepEqual([shot!.base, shot!.samples], ['cô gái.png', ['a.png', 'ao_dai.png', 'kiem.png']]);
  store.removeSamples('mem', ['ao_dai.png']);
  await settle();
  assert.deepEqual(store.get().open!.requests.find(({ id }) => id === request)!.shots[0]!.samples, ['a.png', 'ao_dai.png', 'kiem.png']);
  assert.equal(store.planRequest({ kind: 'again', pictures: ['v1'], wish: 'đỏ', together: false }).base, undefined);
});

test('a picture of the canvas as the base: it is brought into the library, and one step takes both back', async () => {
  const { act, store, disk: on, said } = await deskOn(disk());
  await act.asBase('v1');
  const [library] = store.get().project!.libraries;
  const [picture] = library!.pictures;
  assert.deepEqual([library!.base, picture!.name, picture!.isBase], [{ 'id-a': picture!.file }, 'Gấu / bông, nâu', true]);
  assert.equal(await [...on.refs.values()][0]!.text(), 'ảnh v1 1024', 'larger than an example: everything new keeps its details');
  assert.equal(said().at(-1), 'Từ giờ mọi món mới trên board này vẽ theo khuôn chung “Gấu / bông, nâu”. [undo]');
  store.undo();
  assert.deepEqual(store.get().project!.libraries, [newLibrary('mem')]);
  store.setBoard({ styleId: null });
  await act.asBase('v1');
  assert.equal(said().at(-1), 'Board chưa dùng bộ phong cách nào. Tạo một bộ trước rồi chọn khuôn chung.');
});

test('one whose file is not there makes no base and no example, and the person hears it at once', async () => {
  const { act, store, disk: on, said } = await deskOn(disk());
  await outside(on, () => { on.boards.get('a')!.missing = [{ file: 'v1.png', hasSmall: false, original: null }]; });
  await act.asBase('v1');
  assert.match(said().at(-1)!, /^Bản 1 của .* thiếu file ảnh nên chưa dùng làm khuôn chung được/);
  await act.asModel(['v1']);
  assert.match(said().at(-1)!, /^Bản 1 của .* thiếu file ảnh nên chưa dùng làm ảnh mẫu được/);
  assert.deepEqual([on.refs.size, store.get().project!.libraries], [0, []]);
});

test('the fourth example goes into the library, called after its item', async () => {
  const { act, store } = await deskOn(disk(undefined, ['a.png', 'b.png', 'c.png']));
  await act.asModel(['v1']);
  assert.deepEqual([store.get().project!.styles[0]!.refs.length, store.get().project!.libraries[0]!.pictures.map(({ name }) => name)], [3, ['Gấu   bông, nâu']]);
});

test('a folder that was typed into the name or the note of an item is no part of what its picture is called in the library', async () => {
  const { act, store } = await deskOn(disk(undefined, ['a.png', 'b.png', 'c.png']));
  const { id } = store.get().open!.items.find(({ variants }) => variants.some((one) => one.id === 'v1'))!;
  store.editItem(id, { name: 'Kiếm băng', note: 'như C:\\Users\\Lan\\Items' });
  await act.asModel(['v1']);
  await act.asBase('v1');
  assert.deepEqual(store.get().project!.libraries[0]!.pictures.map(({ name }) => name), ['Kiếm băng, như']);
});

test('one of the library that always goes along, until three do', async () => {
  const { store, texts } = await page(lib(sample('a'), sample('b')), ['x.png', 'y.png']);
  const refs = () => store.get().project!.styles[0]!.refs;
  store.alwaysAlong('mem', 'a.png');
  assert.deepEqual(refs(), ['x.png', 'y.png', 'a.png']);
  store.alwaysAlong('mem', 'b.png');
  assert.equal(texts().at(-1), 'Đã đủ 3 ảnh luôn đi kèm. Bỏ bớt một ảnh rồi thử lại.');
  store.undo();
  assert.deepEqual(refs(), ['x.png', 'y.png']);
});

test('an AI looks at a sheet: its words are kept at once, and never those that a hand has written', async (t) => {
  t.mock.method(globalThis, 'fetch', async (address: string) => new Response(address));
  const { store, disk: on, mine, saved } = await page(lib(sample('a'), sample('b', 'của tôi'), sample('c')));
  on.writers = [{ id: 'gemini', way: 'key', key: 'x' }];
  let asked: string[] = [];
  on.look = (files): Look => {
    asked = files;
    // Written while the AI is at it.
    store.describeSample('mem', 'c.png', 'mới viết');
    return { words: files.map((file) => ({ file, words: `AI ${file}` })), proposal: { rules: 'Soft.', meaning: 'Mềm.' } };
  };
  const came = await store.lookAtLibrary('mem', 'gemini', ['a.png', 'b.png', 'c.png'], true, null, new AbortController().signal);
  await settle();
  assert.deepEqual([asked, came], [['a.png', 'b.png', 'c.png'], { rules: 'Soft.', meaning: 'Mềm.' }]);
  assert.deepEqual(mine()!.pictures.map(({ words }) => words), ['AI a.png', 'của tôi', 'mới viết']);
  assert.deepEqual(saved(), mine());
  assert.equal(store.get().project!.styles[0]!.rules, 'soft', 'the rules wait for the person');
  store.takeRules('mem', came!.rules);
  assert.equal(store.get().project!.styles[0]!.rules, 'Soft.');
  store.undo();
  assert.equal(store.get().project!.styles[0]!.rules, 'soft');
});

test('a file that is no picture keeps none of the others from being looked at', async (t) => {
  t.mock.method(globalThis, 'fetch', async (address: string) => new Response(address.includes('b.png') ? 'broken' : address));
  const { store, disk: on, mine } = await page(lib(sample('a'), sample('b'), sample('c')));
  on.writers = [{ id: 'gemini', way: 'key', key: 'x' }];
  on.look = (files): Look => ({ words: files.map((file) => ({ file, words: `AI ${file}` })), proposal: null });
  const look = (...files: string[]) => store.lookAtLibrary('mem', 'gemini', files, false, null, new AbortController().signal);
  await look('a.png', 'b.png', 'c.png');
  assert.deepEqual(mine()!.pictures.map(({ words }) => words), ['AI a.png', '', 'AI c.png']);
  await assert.rejects(look('b.png'), /không phải file ảnh/);
});

test('nothing of an answer is kept that nobody waits for any more', async (t) => {
  t.mock.method(globalThis, 'fetch', async () => new Response('x'));
  const { store, disk: on, mine } = await page(lib(sample('a')));
  on.writers = [];
  const stop = new AbortController();
  on.before = (call) => (call.startsWith('look') ? new Promise(() => {}) : undefined);
  const asking = store.lookAtLibrary('mem', 'gemini', ['a.png'], false, null, stop.signal);
  await settle();
  stop.abort(new Error('đủ rồi'));
  await assert.rejects(asking);
  assert.equal(mine()!.pictures[0]!.words, '');
});

test('two windows: each adds and describes, and both have all of it', async () => {
  const on = disk(lib(sample('a')));
  const [one, two] = [await open(on), await open(on)];
  await one.store.addSamples('mem', brought('mũ'));
  await two.store.addSamples('mem', brought('nón'));
  one.store.describeSample('mem', 'a.png', 'tóc dài');
  await one.store.flush();
  on.tell();
  await settle();
  const names = ({ store }: typeof one) => store.get().project!.libraries[0]!.pictures.map(({ name, words }) => `${name} ${words}`.trim()).sort();
  assert.deepEqual([names(one), names(two)], [['Kho/mũ', 'Kho/nón', 'a tóc dài'], ['Kho/mũ', 'Kho/nón', 'a tóc dài']]);
  assert.deepEqual([one, two].flatMap(({ texts }) => texts().filter((text) => /[Cc]hưa lưu/.test(text))), []);
});

test('two windows both make the first library of a style: neither loses its pictures', async () => {
  const on = disk();
  const [one, two] = [await open(on), await open(on)];
  await Promise.all([one.store.addSamples('mem', brought('mũ')), two.store.addSamples('mem', brought('nón'))]);
  await settle();
  assert.deepEqual(on.libraries.get('mem')!.pictures.map(({ name }) => name).sort(), ['Kho/mũ', 'Kho/nón']);
});

test('where another window writes nothing is added, changed or asked', async () => {
  const on = disk(lib(sample('a')));
  const { store, texts } = await open(reader(on));
  await store.addSamples('mem', brought('mũ'));
  store.removeSamples('mem', ['a.png']);
  store.describeSample('mem', 'a.png', 'x');
  store.useBase('a.png');
  store.takeRules('mem', 'x');
  await assert.rejects(store.lookAtLibrary('mem', 'gemini', ['a.png'], false, null, new AbortController().signal), /chỉ xem được/);
  assert.deepEqual([on.libraries.get('mem'), on.refs.size, store.get().project!.styles[0]!.rules], [lib(sample('a')), 0, 'soft']);
  assert.match(texts().join(), /chỉ xem được/);
  assert.deepEqual(on.log, []);
});

test('whoever closes the page while a library is being changed is asked first', async () => {
  const at = browser();
  const { store } = await page(lib(sample('a')));
  store.describeSample('mem', 'a.png', 'mũ');
  assert.equal(at.leave(), true);
  await store.flush();
  assert.equal(at.leave(), false);
});

// ---------------------------------------------------------------- what is dropped

const fileEntry = (path: string) => ({ isDirectory: false, name: path.split('/').at(-1)!, fullPath: path, file: (done: (file: File) => void) => done(new File([path], path.split('/').at(-1)!)) });
/** A folder that hands out two at a time, as a browser does with a hundred. */
const folderEntry = (path: string, inside: object[]) => ({ isDirectory: true, name: path.split('/').at(-1)!, fullPath: path, createReader: () => { const left = [...inside]; return { readEntries: (done: (some: object[]) => void) => done(left.splice(0, 2)) }; } });
const dropped = (entries: (object | null)[], files: File[] = []) => ({ items: entries.map((entry) => ({ kind: 'file', webkitGetAsEntry: () => entry })), files }) as unknown as DataTransfer;

test('a folder comes with all that is in it, each called after its place in there', async () => {
  const data = dropped([folderEntry('/Ảnh của Lan', [folderEntry('/Ảnh của Lan/Nữ', ['1', '2', '3', '4', '5'].map((n) => fileEntry(`/Ảnh của Lan/Nữ/toc_${n}.png`))), fileEntry('/Ảnh của Lan/.DS_Store'), fileEntry('/Ảnh của Lan/mũ.webp')]), fileEntry('/kiếm.png')]);
  assert.equal(hasFolder(data), true);
  assert.deepEqual((await filesIn(data)).map(({ name }) => name), ['Nữ/toc_1', 'Nữ/toc_2', 'Nữ/toc_3', 'Nữ/toc_4', 'Nữ/toc_5', 'mũ', 'kiếm']);
});

test('files without a folder, and a browser that knows nothing of folders', async () => {
  const files = [new File(['x'], 'mũ.png')];
  assert.equal(hasFolder(dropped([fileEntry('/mũ.png')])), false);
  assert.deepEqual((await filesIn(dropped([null], files))).map(({ name }) => name), ['mũ']);
  const chosen = Object.defineProperty(new File(['x'], 'toc.png'), 'webkitRelativePath', { value: 'Kho/Nữ/toc.png' });
  assert.deepEqual(named([chosen]).map(({ name }) => name), ['Nữ/toc']);
  assert.deepEqual(['a.png', 'b.JPEG', 'c.webp', 'd.png.meta', 'e.psd', '.DS_Store'].map((name) => isImage(new File([], name))), [true, true, true, false, false, false]);
  assert.equal(isImage(new File([], 'dán', { type: 'image/png' })), true);
});
