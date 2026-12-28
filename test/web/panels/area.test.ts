/** The whole way of an outlined part: from the window to the box, to the image tool, and back into the original. */
import assert from 'node:assert/strict';
import { act, click, js, open, page, press, said, see, tile, visible, words } from '../page.ts';

/** On the first bear: a part in its belly, or one at the top where its head ends. */
const [BELLY, TOP] = ['Math.hypot(x - 170, y - 250) < 60', 'Math.hypot(x - 155, y - 60) < 55'];
/** What a page needs to work on pictures: the parts of the product, and the pixels of a picture by its id. */
const tools = `const [{ askForArea }, { createWork }, { firstLook }] = await Promise.all(['redraw', 'work', 'open'].map((name) => import('/web/edit/' + name + '.js')));
  const maskOf = ({ width, height }, isIn) => ({ width, height, data: Uint8ClampedArray.from({ length: width * height }, (_, n) => (isIn(n % width, Math.floor(n / width)) ? 255 : 0)) });`;
/** The window with this part of the bear chosen, and the button that asks for it. `change`: something was painted before. */
const ask = (part: string, change = false) => js(`await (async () => {
  ${tools}
  const el = document.createElement('div');
  const dialog = document.createElement('dialog');
  dialog.append(el);
  dialog.onclose = () => { dialog.remove(); desk.canvas.focus(); };
  document.getElementById('app').append(dialog);
  dialog.showModal();
  const look = await firstLook(store, 'v0x0');
  const work = createWork(look, () => {});
  if (${change}) { const data = look.picture.data.slice(); for (let i = 0; i < data.length; i += 4) data[i] = 255 - data[i]; work.step({ picture: { ...look.picture, data } }); }
  work.step({ area: { mask: maskOf(look.picture, (x, y) => ${part}), seeds: [], before: null } });
  await askForArea({ desk, picture: 'v0x0', work, table: { el }, say() {}, close: () => dialog.close() });
})()`);
const start = async (part = BELLY, change = false) => {
  await click(tile('v0x0'));
  await ask(part, change);
  await see(`document.activeElement?.id === 'prompt-text'`, 'the keyboard is in the box');
};
const made = `store.get().open.items[0].variants.filter(({ requestId }) => requestId && requestId !== 'R002kqvm')`;
/** Asks for it, and lets the image tool answer. */
const answered = async (options = '') => {
  await press('Chép yêu cầu');
  await see(`store.get().open.requests.at(-1).shots[0].area`, 'the request knows the part');
  await js(`agent({ pause: 0, ${options} })`);
  await see(`${made}.length === 2`, 'both pictures are on the board', 15_000);
};

act('the box shows which part is meant, asks what shall be there, and forgets the part when told to', async () => {
  const besideLine = () => js<number>(`(([style, fold]) => fold - style)(['.prompt-style', '.prompt-top > .icon-btn'].map((at) => (({ top, bottom }) => (top + bottom) / 2)(document.querySelector(at).getBoundingClientRect())))`);
  await open();
  await js('desk.prompt.many()');
  assert.ok(Math.abs(await besideLine()) <= 1, 'with the table, before any part was outlined');
  await js('desk.prompt.fold()');
  await start();
  assert.match((await words('.prompt-from'))[0]!, /^và chỉ vẽ lại vùng khoanh:/);
  assert.equal(await js(`document.querySelector('#prompt-text').placeholder`), 'Trong vùng khoanh cần gì? Ví dụ: nơ màu đỏ, có chấm bi');
  await see(`document.querySelector('.prompt-area img').naturalWidth > 0`, 'the picture with the line is there');
  const [area] = await js<{ w: number; h: number }[]>(`${visible('.prompt-area img')}.map((one) => ({ w: one.clientWidth, h: one.clientHeight }))`);
  assert.deepEqual(area, { w: 50, h: 50 });
  assert.ok(Math.abs(await besideLine()) <= 1, `the way out stands ${await besideLine()} px beside the line`);
  assert.equal(await js(`store.planRequest({ kind: 'again', pictures: ['v0x0'], wish: 'a', together: false }).problem`), null);
  await press('Bỏ vùng khoanh, vẽ lại cả ảnh');
  assert.match((await words('.prompt-from'))[0]!, /^và vẽ lại từ: Bản mới Món mới Khoanh vùng/);
  assert.deepEqual(await js(`${visible('.prompt-area')}.length`), 0);
  assert.ok(Math.abs(await besideLine()) <= 1, 'the same without a part');
});

act('letters typed right after the window closed stand in the box, and words from before are still there', async () => {
  await open();
  await click(tile('v0x0'));
  await page!.key('r');
  await page!.type('nơ màu đỏ');
  await ask(BELLY);
  await see(`document.activeElement?.id === 'prompt-text'`, 'the keyboard is in the box');
  // On the canvas this letter would ask for more versions.
  await page!.type(', có chấm n');
  assert.equal(await js(`document.querySelector('#prompt-text').value`), 'nơ màu đỏ, có chấm n');
  assert.equal(await js(`store.get().open.requests.length`), 1);
});

act('what comes back is the original with only the outlined part in it', async () => {
  await open();
  await start();
  await page!.type('chấm bi vàng');
  await answered();
  const results = await js<{ outside: number; inside: number; size: string; check: boolean; parent: string }[]>(`await (async () => {
    const old = await store.openPicture('v0x0');
    const list = [];
    for (const { id, check, parent } of ${made}) {
      const now = await store.openPicture(id);
      let [outside, inside] = [0, 0];
      // The seam runs a few px around what was chosen.
      for (let i = 0; i < old.data.length; i++) {
        const [x, y] = [(i >> 2) % old.width, Math.floor((i >> 2) / old.width)];
        if (old.data[i] !== now.data[i]) { if (Math.hypot(x - 170, y - 250) < 66) inside++; else outside++; }
      }
      list.push({ outside, inside, size: [now.width - old.width, now.height - old.height].join(), check, parent });
    }
    return list;
  })()`);
  for (const { inside, ...rest } of results) {
    assert.deepEqual(rest, { outside: 0, size: '0,0', check: false, parent: 'v0x0' });
    assert.ok(inside > 5000, `${inside} bytes are new`);
  }
  assert.equal(await js(`document.querySelectorAll('.tile-doubt').length`), 1, 'the one from the start, which has nothing to do with it');
});

act('once it was asked for and put away the next wish is about the whole picture again, while an outline that was not sent waits with its words', async () => {
  await open();
  await start();
  await page!.type('chấm bi vàng');
  /** What the box is about once it is opened for the bear, and the words in it. The bear may still be on its way to its place. */
  const opened = async () => {
    await see(`${visible(tile('v0x0'))}.length === 1`, 'the bear is there');
    await js(`store.setView({ chosen: ['v0x0'] }), desk.canvas.focus()`);
    await page!.key('r');
    await see('desk.prompt.isOpen()', 'the box is open');
    return [(await words('.prompt-from'))[0]!.replace(/:.*/, ''), await js(`document.querySelector('#prompt-text').value`)];
  };
  await page!.key('Escape');
  await press('Tạo cả loạt');
  await page!.key('Escape');
  assert.deepEqual(await opened(), ['và chỉ vẽ lại vùng khoanh', 'chấm bi vàng'], 'after a look at the list');
  await press('Chép yêu cầu');
  await see(`store.get().open.requests.at(-1).shots[0].area`, 'the request knows the part');
  // Other words about the same part were not sent yet.
  await page!.type(' to');
  await js(`await store.openBoard('phong-ngu'), await store.openBoard('do-choi')`);
  assert.deepEqual(await opened(), ['và chỉ vẽ lại vùng khoanh', 'chấm bi vàng to'], 'after a look at another board');
  await press('Chép yêu cầu');
  await see(`store.get().open.requests.at(-1).shots[0].wish === 'chấm bi vàng to' && store.get().open.requests.at(-1).shots[0].area`, 'it is about the part');
  await page!.key('Escape');
  assert.deepEqual(await opened(), ['và vẽ lại từ', '']);
  await page!.type('cả con màu vàng');
  await press('Chép yêu cầu');
  await see(`store.get().open.requests.at(-1).shots[0].wish === 'cả con màu vàng'`, 'it was asked for');
  assert.equal(await js(`store.get().open.requests.at(-1).shots[0].area`), null);
});

act('when the tool draws something else the picture stays as it came, and the "!" says what can be done', async () => {
  await open();
  await start(TOP);
  await page!.type('đội mũ');
  await answered('strays: true');
  const id = await js<string>(`${made}[0].id`);
  assert.deepEqual(await js(`${made}.map(({ check }) => check)`), [true, true]);
  await see(`document.querySelector('${tile(id)} .tile-doubt')`, 'the picture is marked');
  assert.match(await js(`document.querySelector('${tile(id)} .tile-doubt').title`), /^AI vẽ lại cả ảnh, không chỉ vùng khoanh\..* Sửa ảnh .*Khôi phục$/);
  assert.match(await js(`document.querySelector('${tile(id)}').ariaLabel`), /AI vẽ lại cả ảnh/);
  assert.match(await js(`document.querySelector('${tile('v10x1')} .tile-doubt').title`), /^Tờ này cắt chưa chắc/, 'any other one says what it said');
});

act('what was painted before is saved as a version, and the request is about that one', async () => {
  await open();
  await start(BELLY, true);
  const [first, , own] = await js<{ id: string; parent: string | null; state: string }[]>(`store.get().open.items[0].variants.map(({ id, parent, state }) => ({ id, parent, state }))`);
  assert.deepEqual([own!.parent, own!.state, first!.id], ['v0x0', 'new', 'v0x0']);
  assert.deepEqual(await js(`store.get().view.chosen`), [own!.id]);
  await page!.type('chấm bi');
  await press('Chép yêu cầu');
  await see(`store.get().open.requests.length === 2`, 'it was asked for');
  assert.deepEqual(await js(`(({ from, area, wish }) => [from, Boolean(area), wish])(store.get().open.requests.at(-1).shots[0])`), [own!.id, true, 'chấm bi']);
  assert.match(await said(), /^Đã chép yêu cầu/);
});
