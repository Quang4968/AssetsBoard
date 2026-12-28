/** Whenever pictures are asked for, everything on the canvas is put in order around them: what the person sees of that, how it is taken back, and how it is switched off. */
import assert from 'node:assert/strict';
import { arrange } from '../../../src/core/arrange.ts';
import { framed, tilesOf } from '../../../src/core/places.ts';
import type { Arrangement, BoardFull, Id, Spot } from '../../../src/shared/types.ts';
import { act, button, click, js, menu, middle, open, page, pick, picture, see } from './commands.ts';
import { by, corner, ground, isUnder, look, mouse, rest, scale } from './motions.ts';

const board = () => js<BoardFull>('JSON.parse(JSON.stringify(store.get().open))');
const isShown = ({ variant }: ReturnType<typeof tilesOf>[number]) => variant?.state !== 'rejected';
/** Where everything that is shown lies, and where it lies in order. */
const lies = async () => Object.fromEntries(tilesOf(await board()).filter(isShown).map(({ id, x, y }) => [id, [x, y]]));
const inOrder = async (way: Arrangement = 'item') => Object.fromEntries(arrange(way, tilesOf(await board()).filter(isShown).map(framed), true, true));
const without = (places: Record<Id, unknown>, ids: Id[]) => Object.fromEntries(Object.entries(places).filter(([id]) => !ids.includes(id)));
const kept = () => js<string>('store.get().open.board.order');
/** Asks for new versions of these pictures. Returns the frames that wait for them. */
const ask = async (pictures: Id[], wish: string, versions = 2): Promise<Id[]> => {
  const known = Object.keys(await lies());
  await js(`await desk.act.ask({ kind: 'again', pictures: ${JSON.stringify(pictures)}, wish: '${wish}', together: false, versions: ${versions} })`);
  await rest();
  return Object.keys(await lies()).filter((id) => !known.includes(id));
};
const states = () => js<string>(`store.get().open.requests.at(-1).shots.map(({ state }) => state).join()`);
const told = () => js<string[]>(`[...document.querySelectorAll('.notice')].map((one) => one.innerText.replace(/\\s+/g, ' ').trim()).filter((text) => /xếp|chỗ cũ/.test(text))`);
const NEWS = 'Đã tự xếp lại canvas để dễ nhìn ảnh đang tạo. Trả về chỗ cũ';
const pressIn = async (words: string) => page.click(...await js<[number, number]>(`(() => { const r = [...document.querySelectorAll('.notice button')].find((one) => one.innerText === '${words}').getBoundingClientRect(); return [r.x + 9, r.y + 9]; })()`));
/** Whether these lie whole in what the bars, the cards and the box leave free. */
const areSeen = (ids: Id[]) => js<boolean>(`(() => { const edge = (side) => parseFloat(desk.root.style.getPropertyValue('--inset-' + side));
  return ${JSON.stringify(ids)}.map((id) => document.querySelector('.tile[data-id="' + id + '"]')?.getBoundingClientRect()).every((r) =>
    r && r.left >= edge('left') && r.right <= innerWidth - edge('right') && r.top >= edge('top') && r.bottom <= innerHeight - edge('bottom')); })()`);
const view = async () => [...await corner(), await scale()];
const near = (a: number[], b: number[], what: string) => assert.ok(a.every((one, n) => Math.abs(one - b[n]!) < 1.5), `${what}: ${a}, not ${b}`);
/** Waits until this part of the canvas is shown, so large. */
const isSeen = ([x, y, zoom]: number[], what: string) => see(`(() => { const [x, y] = desk.canvas.spotAt({ clientX: 0, clientY: 0 }); return Math.hypot(x - ${x}, y - ${y}) < 1.5 && Math.abs(desk.canvas.scale() - ${zoom}) < 0.01; })()`, what);
const MESS = { v3x0: [2000, 900], v7x0: [-800, 400], v9x0: [40, 3000] } as Record<Id, Spot>;
/** A board where the person has put some pictures elsewhere, with one of them on the screen. */
const start = async (seen = ['v3x0']) => { await open(); await js(`store.place(${JSON.stringify(MESS)})`); await look(seen, 1); };

act('new versions come beside what they are drawn from, which stays where it is on the screen', async () => {
  await start();
  const before = await middle(picture('v3x0'));
  const fresh = await ask(['v3x0'], 'màu xanh');
  assert.equal(fresh.length, 2);
  assert.deepEqual(await lies(), await inOrder(), 'everything is in order');
  near(await middle(picture('v3x0')), before, 'the picture it is about has not moved on the screen');
  assert.ok(await areSeen(['v3x0', ...fresh]), 'and the new frames are seen beside it');
  assert.equal(await scale(), 1, 'as large as before');
});

act('new frames come out of the picture they are drawn from', async () => {
  await start();
  await js(`window.seen = []; const note = () => { const r = [...document.querySelectorAll('.tile.waiting')].at(-1)?.getBoundingClientRect(); const s = document.querySelector('.tile[data-id="v3x0"]').getBoundingClientRect(); if (r) seen.push(Math.hypot(r.x - s.x, r.y - s.y)); if (seen.length < 40) requestAnimationFrame(note); }; requestAnimationFrame(note)`);
  await js(`window.asking = desk.act.ask({ kind: 'again', pictures: ['v3x0'], wish: 'màu xanh', together: false, versions: 1 }); await asking`);
  await rest();
  const [least, most] = await js<[number, number]>(`(() => { const last = seen.at(-1); return [Math.min(...seen.slice(-30)), Math.max(...seen)]; })()`);
  assert.ok(least < most && most < 1200, `${least} to ${most} px away from it`);
});

act('one undo gives the request up and puts everything back, seen as it was; and the way back', async () => {
  await start();
  const [lay, seen] = [await lies(), await view()];
  await ask(['v3x0'], 'màu xanh');
  const [order, shown] = [await lies(), await view()];
  await js('store.undo()');
  await rest();
  assert.deepEqual([await lies(), await states()], [lay, 'cancelled,cancelled']);
  await isSeen(seen, 'the view as it was');
  assert.deepEqual(await told(), [], 'and nothing is offered that is done already');
  await js('store.redo()');
  await rest();
  assert.deepEqual([await lies(), await states()], [order, 'waiting,waiting']);
  await isSeen(shown, 'and the view of then');
});

act('of several times each undo takes back one, with its view', async () => {
  await start();
  const views = [await view()];
  await ask(['v3x0'], 'màu xanh');
  await look(['v7x0'], 1.5);
  views.push(await view());
  await ask(['v7x0'], 'màu đỏ', 3);
  for (const n of [1, 0]) {
    await js('store.undo()');
    await rest();
    await isSeen(views[n]!, `view ${n}`);
  }
});

act('after an undo the next request is seen as well', async () => {
  await start();
  for (const [one, other] of [['v3x0', 'v7x0'], ['v7x0', 'v9x0'], ['v9x0', 'v3x0']] as const) {
    await look([one], 1);
    await ask([one], 'màu xanh');
    await js('store.undo()');
    await look([other], 1);
    const fresh = await ask([other], 'màu đỏ');
    assert.ok(await areSeen([other, ...fresh]), `${one}, then ${other}`);
    await js('store.undo()');
  }
});

act('when its pictures are here an undo only puts back what it has moved, and says so', async () => {
  await start();
  const lay = await lies();
  const fresh = await ask(['v3x0'], 'màu xanh');
  await js('await agent()');
  await see(`${JSON.stringify(fresh)}.every((id) => store.get().open.items.some(({ variants }) => variants.some((one) => one.id === id)))`, 'the pictures');
  await js('store.undo()');
  const now = await lies();
  assert.deepEqual([Object.keys(now).filter((id) => !(id in lay)).sort(), without(now, fresh)], [fresh.toSorted(), lay], 'the new ones stay');
  assert.deepEqual((await js<string[]>('store.get().notices.map(({ text }) => text)')).filter((text) => /Đã bỏ|về chỗ cũ/.test(text)), ['Ảnh đã về chỗ cũ. Các ảnh vừa vẽ vẫn còn.']);
});

act('it is told the first time on a board, and whenever it takes something out of a place that the person has chosen', async () => {
  await start();
  await ask(['v3x0'], 'màu xanh');
  assert.deepEqual(await told(), [NEWS]);
  await js('for (const { id } of store.get().notices) store.dismiss(id)');
  await ask(['v7x0'], 'màu đỏ');
  assert.deepEqual(await told(), [], 'they know by now');
  await js(`store.place({ v9x0: [5000, 5000] })`);
  await ask(['v3x0'], 'màu tím');
  assert.deepEqual(await told(), [NEWS]);
});

act('put back from the notice, everything lies where it did and stays there from now on, and what was asked for still comes', async () => {
  await start();
  const [lay, seen] = [await lies(), await view()];
  const fresh = await ask(['v3x0'], 'màu xanh');
  await js(`store.togglePick(['v7x0'])`);
  await pressIn('Trả về chỗ cũ');
  await rest();
  assert.deepEqual([without(await lies(), fresh), await states(), await kept()], [lay, 'waiting,waiting', 'own'], 'also when they have done something else since');
  await isSeen(seen, 'seen as it was');
  assert.deepEqual(await told(), ['Ảnh đã về chỗ cũ. Từ giờ board này không tự xếp nữa. Vẫn tự xếp']);
  const before = await lies();
  const more = await ask(['v7x0'], 'màu đỏ');
  assert.deepEqual(without(await lies(), more), before, 'nothing moves');
  await pressIn('Vẫn tự xếp');
  assert.equal(await kept(), 'item');
});

act('after several requests the menu still puts back what the person had, and finds room for what has come since', async () => {
  await start();
  const lay = await lies();
  const fresh = [...await ask(['v3x0'], 'màu xanh'), ...await ask(['v7x0'], 'màu đỏ')];
  await js(`store.place({ v9x0: [7000, 7000] })`);
  fresh.push(...await ask(['v3x0'], 'màu tím'));
  await click(button('Tự xếp'));
  await pick('Trả ảnh về chỗ trước khi tự xếp');
  await rest();
  assert.deepEqual(without(await lies(), fresh), { ...lay, v9x0: [7000, 7000] }, 'one that was moved in between lies where it was put then');
  const all = tilesOf(await board()).filter(isShown);
  const covers = all.flatMap((a, n) => all.slice(n + 1).filter((b) => (fresh.includes(a.id) || fresh.includes(b.id)) && a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h).map((b) => `${a.id} on ${b.id}`));
  assert.deepEqual(covers, [], 'the new ones lie on nothing');
  await click(button('Tự xếp'));
  assert.deepEqual((await menu()).slice(-2), ['Tự xếp mỗi khi tạo ảnh', '(Trả ảnh về chỗ trước khi tự xếp)'], 'there is nothing more to put back');
});

act('with the last of two requests taken back the menu still puts back what the person had', async () => {
  await start();
  const lay = await lies();
  const fresh = await ask(['v3x0'], 'màu xanh');
  await ask(['v7x0'], 'màu đỏ');
  await js('store.undo()');
  await rest();
  await click(button('Tự xếp'));
  await pick('Trả ảnh về chỗ trước khi tự xếp');
  await rest();
  assert.deepEqual(without(await lies(), fresh), lay);
});

act('the notice takes back only the last order, and what was moved by hand since stays where it was put', async () => {
  await start();
  const fresh = await ask(['v3x0'], 'màu xanh');
  await js(`store.place({ v5x0: [6000, 6000] })`);
  const lay = await lies();
  const more = await ask(['v7x0'], 'màu đỏ');
  assert.deepEqual(await told(), [NEWS]);
  await js(`store.place({ v9x0: [7000, 7000] })`);
  await pressIn('Trả về chỗ cũ');
  await rest();
  assert.deepEqual(without(await lies(), more), { ...lay, v9x0: [7000, 7000] });
  assert.ok(fresh.every((id) => id in lay), 'the frames of the request before are among them');
});

act('what a notice offers is about the board it was told on: with another one open it is gone', async () => {
  await start();
  await js(`await store.openBoard('phong-ngu'); store.setBoard({ order: 'grid' }); await store.openBoard('do-choi')`);
  await look(['v3x0'], 1);
  await ask(['v3x0'], 'màu xanh');
  assert.deepEqual(await told(), [NEWS]);
  await js(`await store.openBoard('phong-ngu')`);
  await see(`!store.get().notices.some(({ putsBack }) => putsBack)`, 'nothing to put back here');
  await js(`await store.openBoard('do-choi')`);
  await look(['v7x0'], 1);
  await ask(['v7x0'], 'màu đỏ');
  await pressIn('Trả về chỗ cũ');
  await js(`await store.openBoard('phong-ngu')`);
  await see(`!store.get().notices.some(({ staysPut }) => staysPut)`, 'nothing to switch on here');
  assert.equal(await kept(), 'grid');
});

act('put back, the board goes on with the order it had when the person wants that after all', async () => {
  await start();
  await js(`store.setBoard({ order: 'grid' })`);
  await ask(['v3x0'], 'màu xanh');
  await pressIn('Trả về chỗ cũ');
  await see(`store.get().open.board.order === 'own'`, 'it stays as it is');
  await pressIn('Vẫn tự xếp');
  assert.equal(await kept(), 'grid');
  await js(`store.setBoard({ order: 'own' })`);
  await click(button('Tự xếp'));
  assert.ok((await menu()).includes('(Trả ảnh về chỗ trước khi tự xếp)'));
});

act('switched off in the menu, everything can still be put back, and nobody is asked to go on', async () => {
  await start();
  const lay = await lies();
  const fresh = await ask(['v3x0'], 'màu xanh');
  await js(`store.setBoard({ order: 'own' })`);
  await click(button('Tự xếp'));
  await pick('Trả ảnh về chỗ trước khi tự xếp');
  await rest();
  assert.deepEqual(without(await lies(), fresh), lay);
  assert.deepEqual(await told(), ['Ảnh đã về chỗ cũ. Từ giờ board này không tự xếp nữa.']);
});

act('the key puts a board in order this once: one that the person keeps by hand is not touched by the next request', async () => {
  await start();
  await js(`store.setBoard({ order: 'own' })`);
  await page.key('a');
  await rest();
  assert.deepEqual([await lies(), await kept()], [await inOrder(), 'own']);
});

act('a wheel that still turns while everything is put in order loses nothing out of sight', async () => {
  await start();
  const [x, y] = await middle(picture('v3x0'));
  await js(`window.asking = desk.act.ask({ kind: 'again', pictures: ['v3x0'], wish: 'màu xanh', together: false }).then(async () => { for (let n = 1; n <= 5; n++) {
    await new Promise((done) => setTimeout(done, 25));
    document.querySelector('.canvas').dispatchEvent(new WheelEvent('wheel', { deltaY: 8, bubbles: true, cancelable: true }));
  } }); await asking`);
  await rest();
  near(await middle(picture('v3x0')), [x, y - 40], 'the picture it is about has only gone as far as the wheel took it');
});

act('no notice lies over the new frames while there is room below them', async () => {
  await start();
  await js(`await desk.act.ask({ kind: 'again', pictures: ['v3x0', 'v9x0', 'v11x0'], wish: 'gộp', together: true, versions: 3 })`);
  await rest();
  const [notices, frames] = await js<[number, number]>(`[Math.max(...[...document.querySelectorAll('.notice')].map((one) => one.getBoundingClientRect().bottom)),
    Math.min(...store.get().open.requests.at(-1).shots.map((_, n) => [...document.querySelectorAll('.tile.waiting')].filter((one) => one.innerText.includes('gộp'))[n].getBoundingClientRect().top))]`);
  assert.ok(await js<number>(`document.querySelectorAll('.notice').length`) === 2 && frames >= notices, `frames from ${frames}, notices to ${notices}`);
});

act('a board is kept in the order its menu says, and its file remembers that', async () => {
  await start();
  await click(button('Tự xếp'));
  await pick('Lưới');
  await ask(['v3x0'], 'màu xanh');
  assert.deepEqual([await kept(), await lies()], ['grid', await inOrder('grid')]);
  for (const [now, next] of [['true', 'own'], ['false', 'item']] as const) {
    await click(button('Tự xếp'));
    assert.equal(await js(`[...document.querySelectorAll('.menu button')].at(-2).getAttribute('aria-checked')`), now);
    await pick('Tự xếp mỗi khi tạo ảnh');
    assert.equal(await kept(), next);
  }
  await js(`store.setBoard({ order: 'own' }); await store.flush()`);
  assert.equal(await js(`disk.boards.get('do-choi').board.order`), 'own');
  await js(`await store.openBoard('phong-ngu')`);
  assert.equal(await kept(), 'item', 'each board has its own');
});

act('whatever goes wrong while it is put in order, the request is handed over', async () => {
  await start();
  await js(`{ const real = store.placeAround; store.placeAround = () => { store.placeAround = real; throw new Error('no room'); }; }`);
  await js(`await desk.act.ask({ kind: 'again', pictures: ['v3x0'], wish: 'màu xanh', together: false })`);
  assert.ok((await js<string[]>('store.get().notices.map(({ text }) => text)')).some((text) => /^Đã chép yêu cầu/.test(text)));
  assert.match(page.errors.splice(0).join(), /no room/);
});

act('new items on an empty board are seen whole, and nobody is told of an order that moved nothing', async () => {
  await open('board=some&items=4');
  await js(`store.removeItems(store.get().open.items.map(({ id }) => id)); store.addItems(['Bút', 'Thước', 'Tẩy'].map((name) => ({ code: '', name, note: '', wanted: 1, size: null, start: 1 })))`);
  await js(`await desk.act.ask({ kind: 'items', items: store.get().open.items.map(({ id }) => id), versions: 2 })`);
  await rest();
  const all = Object.keys(await lies());
  assert.equal(all.length, 6);
  assert.deepEqual([await lies(), await areSeen(all), await told()], [await inOrder(), true, []]);
});

act('of pictures that lie too far apart to be seen together the first one is shown, so large that it can be read', async () => {
  await open('board=some&items=300');
  const ids = await js<Id[]>(`store.get().open.items.flatMap(({ variants }) => variants.find(({ state }) => state !== 'rejected')?.id ?? [])`);
  await js('desk.canvas.fit()');
  await rest();
  const fresh = await ask([ids[2]!, ids.at(-1)!], 'tươi hơn', 1);
  assert.equal(fresh.length, 2);
  assert.ok(await scale() > 0.4, `${await scale()}`);
  assert.ok(await areSeen([await js<Id>('store.get().open.requests.at(-1).shots[0].from')]), 'what the first one is drawn from');
});

act('while something is in the hand nothing moves under it', async () => {
  const stays = async (what: string, during: () => Promise<unknown>, after: () => Promise<unknown>) => {
    await start(['v3x0', 'v7x0']);
    const lay = await lies();
    await during();
    await js(`await desk.act.ask({ kind: 'again', pictures: ['v3x0'], wish: 'màu xanh', together: false })`);
    const now = await lies();
    assert.deepEqual(Object.fromEntries(Object.keys(lay).map((id) => [id, now[id]])), lay, what);
    await after();
  };
  let at: Spot = [0, 0];
  await stays('a picture is carried', async () => { at = await middle(picture('v7x0')); await mouse('Pressed', at); await mouse('Moved', by(at, 30, 20)); await mouse('Moved', by(at, 60, 40)); }, async () => {
    await mouse('Moved', by(at, 80, 50));
    await mouse('Released', by(at, 80, 50));
    // What was asked for meanwhile would have begun to glide by then.
    await rest();
    await isUnder('v7x0', by(at, 80, 50), 'it lies where the hand let go of it');
  });
  await stays('an area is spanned', async () => { at = await ground(); await mouse('Pressed', at); await mouse('Moved', by(at, 20, 20)); }, () => mouse('Released', by(at, 20, 20)));
  await stays('a part is cut out', async () => { await js(`desk.act.crop('v7x0')`); await see('desk.crop.isOn()', 'the frame'); }, () => js('desk.crop.leave()'));
  await stays('a window lies over it', () => js(`{ const one = document.createElement('dialog'); one.id = 'over'; document.querySelector('#app').append(one); one.showModal(); }`), () => js(`document.querySelector('#over').remove()`));
  await stays('a name is typed', async () => { await page.click(...await middle(`${picture('v7x0')} .tile-name`), { count: 2 }); await see(`document.querySelector('.tile-field') !== null`, 'the field'); }, () => page.key('Escape'));
});

act('while the file with the places cannot be read nothing is put in order over it', async () => {
  await start();
  await js(`await store.flush(); disk.torn.add('boards/do-choi/layout'); disk.emit({ type: 'changed', slug: 'do-choi' })`);
  await see('store.get().open.unreadable.length === 1', 'that it cannot be read');
  const before = await lies();
  const fresh = await ask(['v3x0'], 'màu xanh');
  assert.deepEqual([fresh.length, without(await lies(), fresh)], [2, before]);
});

act('in a window that only shows nothing is put in order', async () => {
  await open('reading');
  const lay = await lies();
  await js(`await desk.act.ask({ kind: 'again', pictures: ['v3x0'], wish: 'màu xanh', together: false })`);
  assert.deepEqual(await lies(), lay);
});

act('an arrow that runs behind the name of a chosen picture does not strike it through', async () => {
  await start();
  await ask(['v3x0'], 'màu xanh');
  await js(`store.setView({ chosen: ['v3x1'] })`);
  await see(`document.querySelector('.tile[data-id="v3x1"] .tile-name.other')?.checkVisibility()`, 'its name');
  assert.deepEqual(await js(`(() => { const [name, version] = document.querySelector('.tile[data-id="v3x1"] .tile-name.other').children; const ground = getComputedStyle(document.querySelector('.canvas')).backgroundColor;
    const [a, b] = [name, version].map((one) => one.getBoundingClientRect()); return [name, version].map((one) => getComputedStyle(one).backgroundColor === ground).concat(Math.abs(b.left - a.right) < 1 || Math.abs(a.left - b.right) < 1); })()`), [true, true, true]);
});
