import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { tilesOf } from '../../../src/core/places.ts';
import { ApiError } from '../../../src/web/app/api.ts';
import { bring, item, open as openOn, page, request, settle, shot, variant, world, type Options } from './fake.ts';

beforeEach(() => { mock.timers.enable({ apis: ['setTimeout'] }); });
afterEach(() => { mock.timers.reset(); for (const undo of undos.splice(0)) undo(); });

const undos: (() => void)[] = [];
/** Puts something of a browser in place for one test. */
function browser(name: string, value: unknown): void {
  const old = Object.getOwnPropertyDescriptor(globalThis, name);
  undos.push(() => { if (old) Object.defineProperty(globalThis, name, old); else Reflect.deleteProperty(globalThis, name); });
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
}
const open = (options?: Options) => openOn(world([{ slug: 'a', items: [item('i1')] }]), options);

test('news goes after 5 s, errors stay until they are closed, the same text is there once', async () => {
  const { store } = await open();
  const texts = () => store.get().notices.map(({ kind, text }) => `${kind} ${text}`);
  store.notify('info', 'một');
  store.notify('error', 'hai');
  mock.timers.tick(3000);
  store.notify('done', 'một');
  store.notify('done', 'ba');
  assert.deepEqual(texts(), ['error hai', 'done một', 'done ba']);
  mock.timers.tick(4999);
  assert.deepEqual(texts(), ['error hai', 'done một', 'done ba']);
  mock.timers.tick(1);
  assert.deepEqual(texts(), ['error hai']);
  mock.timers.tick(600_000);
  store.dismiss(store.get().notices[0]!.id);
  assert.deepEqual(texts(), []);
});

test('a notice that offers all requests stays while one of this machine waits; of two the later one counts', async () => {
  const requests = ['R001', 'R002'].map((id) => request(id, [shot(`${id}-s01`, ['i1'])]));
  const items = [item('i1')];
  const { disk, store } = await openOn(world([{ slug: 'a', items, requests, elsewhere: ['R002'] }, { slug: 'b', items, requests }]));
  const notices = () => store.get().notices.map(({ text, offersAll }) => (offersAll ? `${text}+` : text));
  store.notify('done', 'một', { offersAll: true });
  store.notify('done', 'hai', { offersAll: true });
  store.notify('info', 'ba');
  mock.timers.tick(600_000);
  assert.deepEqual(notices(), ['hai+']);
  store.editItem('i1', { name: 'A' });
  assert.deepEqual(notices(), ['hai+']);
  // The other request waits on another machine: from here there is nothing to hand over.
  await bring(disk, 'R001-s01.png', 'x');
  assert.deepEqual(notices(), ['Đã nhận 1 ảnh cho 1 món.']);
  // Without anything to offer it is a notice like any other.
  store.notify('done', 'bốn', { offersAll: true });
  assert.deepEqual(notices().at(-1), 'bốn');
  mock.timers.tick(5000);
  assert.deepEqual(notices(), []);
  await store.openBoard('b');
  store.notify('error', 'năm', { offersAll: true });
  store.stopRequest('R001');
  assert.deepEqual(notices().filter((text) => text.endsWith('+')), ['năm+']);
  store.stopRequest('R002');
  assert.deepEqual(notices().filter((text) => text.startsWith('năm')), []);
});

test('what was said when a request was handed over goes with its last picture, also while another one waits', async () => {
  const requests = [request('R001', [shot('R001-s01', ['i1'])]), request('R002', [shot('R002-s01', ['i2']), shot('R002-s02', ['i2'])])];
  const { disk, store } = await openOn(world([{ slug: 'a', items: [item('i1'), item('i2')], requests }]));
  const isTold = () => store.get().notices.some(({ text }) => text === 'một');
  store.notify('done', 'một', { asks: ['R002'], offersAll: true });
  mock.timers.tick(600_000);
  await bring(disk, 'R002-s01.png', 'x');
  assert.equal(isTold(), true);
  await bring(disk, 'R002-s02.png', 'y');
  assert.equal(isTold(), false);
});

test('on another board it stays as long as any other notice', async () => {
  const { store } = await openOn(world([{ slug: 'a', items: [item('i1')], requests: [request('R001', [shot('R001-s01', ['i1'])])] }, { slug: 'b' }]));
  const texts = () => store.get().notices.map(({ text }) => text);
  store.notify('done', 'một', { asks: ['R001'] });
  await store.openBoard('b');
  store.setView({ left: 'items' });
  assert.deepEqual(texts(), ['một']);
  mock.timers.tick(5000);
  assert.deepEqual(texts(), []);
});

test('what a notice offers is about the board it was told on, and about pictures that are needed', async () => {
  const requests = [request('R001', [shot('R001-s01', ['i1'])])];
  const boards = ['a', 'b'].map((slug) => ({ slug, items: [item('i1', { variants: [variant('v1')] })], requests }));
  const { store } = await openOn(world(boards));
  store.notify('done', 'một', { offersAll: true });
  await store.openBoard('b');
  assert.deepEqual(store.get().notices, []);
  // Nobody needs the picture any more that is still to come.
  store.notify('done', 'hai', { offersAll: true });
  store.togglePick(['v1']);
  assert.deepEqual(store.get().notices, []);
  const without = await openOn(world());
  without.store.notify('done', 'ba', { offersAll: true });
  assert.equal(without.store.get().notices[0]!.offersAll, undefined);
});

test('without a line to the server for a while the page counts as disconnected, until it is greeted again', async () => {
  const disk = world([{ slug: 'a' }]);
  const { store } = page(disk);
  assert.equal(store.get().connected, true);
  await store.start();
  disk.lose();
  assert.equal(store.get().connected, false);
  disk.emit({ type: 'changed', slug: 'a' });
  assert.equal(store.get().connected, false);
  disk.emit({ type: 'hello', writer: true });
  assert.equal(store.get().connected, true);
});

test('what the canvas shows beside the pictures is remembered, also where storage is forbidden the page works', async () => {
  const { store } = await open();
  const tastes = (at: Awaited<ReturnType<typeof open>>) => {
    const { backdrop, names, arrows, dots } = at.store.get().view;
    return { backdrop, names, arrows, dots };
  };
  const usual = { backdrop: 'theme', names: true, arrows: true, dots: true } as const;
  assert.deepEqual(tastes(await open()), usual);
  const own = { backdrop: 'warm', names: false, arrows: false, dots: false } as const;
  store.setView(own);
  assert.deepEqual(tastes(await open()), own);
  store.setView({ arrows: true, rejected: true });
  const next = await open();
  assert.deepEqual([tastes(next), next.store.get().view.rejected], [{ ...own, arrows: true }, false], 'each by itself, and nothing else of the view');
  localStorage.setItem('asset-board.backdrop', 'rainbow');
  assert.equal(tastes(await open()).backdrop, 'theme');
  for (const name of ['localStorage', 'sessionStorage']) Object.defineProperty(globalThis, name, { get() { throw new Error('denied'); }, configurable: true });
  const blocked = await open();
  assert.deepEqual(tastes(blocked), usual);
  blocked.store.setView({ backdrop: 'dark', names: false });
  assert.deepEqual(tastes(blocked), { ...usual, backdrop: 'dark', names: false });
});

test('the view lets go of pictures that are gone or hidden, and of an item that is gone', async () => {
  const items = [item('i1', { variants: [variant('v1'), variant('v2'), variant('v3', { state: 'rejected' })] }), item('i2', { variants: [variant('v4')] })];
  const at = await openOn(world([{ slug: 'a', items, requests: [request('R001', [shot('R001-s01', ['i2'])])] }]));
  const { disk, store } = at;
  const chosen = () => store.get().view.chosen;
  const [coming] = tilesOf(store.get().open!).filter((tile) => tile.coming).map(({ id }) => id);
  store.setView({ chosen: ['v1', 'v3', coming!, 'gone'], item: 'i2' });
  assert.deepEqual(chosen(), ['v1', coming], 'one that was turned down is not on the canvas');
  store.setView({ rejected: true, chosen: ['v1', 'v3'] });
  assert.deepEqual(chosen(), ['v1', 'v3']);
  store.setView({ rejected: false });
  assert.deepEqual(chosen(), ['v1']);
  store.setView({ chosen: ['v1', 'v2', 'v4', coming!] });
  const before = chosen();
  store.editItem('i1', { name: 'Gấu' });
  store.togglePick(['v2']);
  assert.equal(chosen(), before, 'nothing happened to it');
  store.toggleReject(['v1']);
  assert.deepEqual(chosen(), ['v2', 'v4', coming]);
  // The picture that was waited for has the id its empty place had.
  await bring(disk, 'R001-s01.png', 'x');
  assert.ok(at.row('i2')!.variants.some(({ id }) => id === coming));
  assert.deepEqual([chosen(), store.get().view.item], [['v2', 'v4', coming], 'i2']);
  store.removeItems(['i2']);
  assert.deepEqual([chosen(), store.get().view.item], [['v2'], null]);
  store.undo();
  assert.deepEqual([chosen(), store.get().view.item], [['v2'], null]);
});

test('a waiting picture that nothing came of is let go as well', async () => {
  const requests = [request('R001', [shot('R001-s01', ['i1', 'i2']), shot('R001-s02', ['i1'])])];
  const { disk, store } = await openOn(world([{ slug: 'a', items: [item('i1'), item('i2')], requests }]));
  const ids = tilesOf(store.get().open!).map(({ id }) => id);
  store.setView({ chosen: ids });
  // The second cell stayed empty.
  await bring(disk, 'R001-s01.png', 'x.');
  assert.deepEqual(store.get().view.chosen, ids.filter((id) => !id.startsWith('R001-s01-2')));
  store.stopRequest('R001');
  assert.deepEqual(store.get().view.chosen, ids.filter((id) => id.startsWith('R001-s01-1')));
});

test('a notice that takes back the last step goes with the next one, whatever that is, and stays 9 s', async () => {
  const items = [item('i1', { variants: [variant('v1'), variant('v2')] })];
  const { store, texts } = await openOn(world([{ slug: 'a', items, requests: [request('R001', [shot('R001-s01', ['i1'])])] }, { slug: 'b', items }]));
  const step = () => {
    store.toggleReject(['v1']);
    store.notify('info', 'Đã bỏ 1 ảnh.', { undoes: true });
    assert.equal(store.get().notices.at(-1)!.undoes, true);
  };
  const told = () => texts().includes('Đã bỏ 1 ảnh.');
  step();
  mock.timers.tick(8999);
  assert.equal(told(), true);
  mock.timers.tick(1);
  assert.equal(told(), false);
  const next: Record<string, () => unknown> = {
    'an edit': () => store.editItem('i1', { note: `${Math.random()}` }), 'a move on the canvas': () => store.place({ v2: [Math.random() * 1000, 5] }),
    'an undo': store.undo, 'a redo': () => { store.undo(); store.notify('info', 'Đã bỏ 1 ảnh.', { undoes: true }); store.redo(); },
    'pictures brought by hand': () => store.dropPictures('i1', [new File(['ảnh'], 'a.png')]), 'giving up on a request': () => store.stopRequest('R001'),
  };
  for (const [what, act] of Object.entries(next)) { step(); await act(); assert.equal(told(), false, what); }
  // What changes nothing is no step, nor is what cannot be taken back.
  step();
  store.togglePick([]);
  store.setBoard({ variants: 5 });
  assert.equal(told(), true);
  // On another board its button would take back something else.
  await store.openBoard('b');
  assert.equal(told(), false);
});

test('an empty patch of the view still reaches the screens', async () => {
  const { store } = await open();
  let calls = 0;
  store.subscribe(() => calls++);
  store.setView({});
  await settle();
  assert.equal(calls, 1);
});

test('the theme of the host wins, without one the page follows the system', async () => {
  const system = Object.assign(new EventTarget(), { matches: true });
  browser('matchMedia', () => system);
  const free = await open();
  assert.equal(free.store.get().theme, 'dark');
  system.matches = false;
  system.dispatchEvent(new Event('change'));
  assert.equal(free.store.get().theme, 'light');
  free.frame.say({ source: 'ikame-host', type: 'theme', theme: 'dark' });
  system.dispatchEvent(new Event('change'));
  assert.equal(free.store.get().theme, 'dark');
  const told = await open({ start: { theme: 'light' } });
  system.matches = true;
  system.dispatchEvent(new Event('change'));
  assert.equal(told.store.get().theme, 'light');
});

test('a line goes to the chat and a folder is opened by the host when it can, otherwise the server opens the folder', async () => {
  const { store, frame, disk } = await open();
  store.reveal('asset-board/exports/a');
  assert.deepEqual([store.get().can.reveal, disk.log.at(-1)], [false, 'openFolder asset-board/exports/a']);
  disk.before = (call) => { if (call.startsWith('openFolder')) throw new ApiError(404, 'Không thấy thư mục này nữa.'); };
  store.reveal('asset-board/exports/b');
  await settle();
  assert.equal(store.get().notices.at(-1)!.text, 'Không thấy thư mục này nữa.');
  frame.can = { askAgent: true, reveal: true };
  frame.say({ source: 'ikame-host', type: 'can', askAgent: true, reveal: true });
  assert.deepEqual(store.get().can, { askAgent: true, reveal: true });
  assert.equal(await store.sendToChat('Đọc file'), 'sent');
  store.reveal('asset-board/exports/a');
  const source = 'ikame-asset-board';
  assert.deepEqual(frame.posted.slice(-2), [{ source, type: 'askAgent', text: 'Đọc file', files: [] }, { source, type: 'reveal', path: 'asset-board/exports/a' }]);
});

test('without the chat the line is copied: the new way, the old way, or the person is told to do it', async () => {
  const { store, texts } = await open();
  const copied: string[] = [];
  const field = { style: {}, value: '', select() {}, remove() {}, append() {}, setAttribute() {}, toggleAttribute() {}, dataset: {} };
  const ways = { clipboard: true, command: true };
  browser('navigator', { clipboard: { async writeText(text: string) { if (!ways.clipboard) throw new Error('NotAllowedError'); copied.push(text); } } });
  browser('HTMLElement', class {});
  browser('document', Object.assign(new EventTarget(), {
    visibilityState: 'visible', activeElement: null, body: { append() {} }, createElement: () => field, querySelectorAll: () => [],
    execCommand() { if (ways.command) copied.push(`old ${field.value}`); return ways.command; },
  }));
  assert.equal(await store.sendToChat('một'), 'copied');
  ways.clipboard = false;
  assert.equal(await store.sendToChat('hai'), 'copied');
  assert.deepEqual(copied, ['một', 'old hai']);
  ways.command = false;
  await assert.rejects(store.sendToChat('ba'), { name: 'ApiError', message: /Chưa tự chép được.*: ba$/ });
  assert.equal(texts().length, 1);
  assert.match(texts()[0]!, /^Chưa tự chép được/);
});

test('a frame that is loaded anew shows its own board again, not the one another frame opened last', async () => {
  const disk = world([{ slug: 'a' }, { slug: 'b' }, { slug: 'c' }]);
  const history = { state: null as unknown, replaceState(state: unknown) { history.state = state; } };
  browser('history', history);
  await (await openOn(disk)).store.openBoard('b');
  const own = history.state;
  history.state = null;
  await (await openOn(disk)).store.openBoard('c');
  history.state = null;
  assert.equal((await openOn(disk)).store.get().open!.slug, 'c', 'a new one begins with the board that was opened last');
  history.state = own;
  assert.equal((await openOn(disk)).store.get().open!.slug, 'b');
});

test('an error of the program itself is told in words for the person, with its own at the end', async () => {
  const log = mock.method(console, 'error', () => {});
  const disk = world([{ slug: 'a' }]);
  const { store } = await openOn(disk);
  disk.before = () => { throw new TypeError('x is not a function'); };
  const message = 'Asset Board gặp lỗi ngoài dự kiến. Hãy đóng Asset Board rồi mở lại. (x is not a function)';
  await assert.rejects(store.createBoard('Mới'), { name: 'ApiError', message });
  assert.ok(log.mock.callCount());
  log.mock.restore();
});
