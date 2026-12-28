/** A picture whose file is gone: how it looks, what its frame and its menu offer, and that it is there again as soon as its file is. */
import assert from 'node:assert/strict';
import { act, choose, js, menu, middle, open, page, pick, picture, see } from './commands.ts';
import { look } from './motions.ts';

/** What Chrome says of an address behind which nothing lies. The page of the tests has such ones for files that are not there. */
const isOfFile = (error: string) => error.includes('blob:nodedata:gone');
const quiet = () => { page.errors.splice(0, page.errors.length, ...page.errors.filter((error: string) => !isOfFile(error))); };
const folder = `disk.boards.get('do-choi')`;
/** The files of these pictures are gone, and the server tells the page. */
const lose = (ids: string[], { hasSmall = true, original = null as string | null } = {}) => js(`{ const gone = ${JSON.stringify(ids)};
  ${folder}.missing = [...${folder}.missing, ...gone.map((id) => ({ file: id + '.png', hasSmall: ${hasSmall}, original: ${JSON.stringify(original)} }))].sort((a, b) => (a.file < b.file ? -1 : 1));
  for (const id of gone) for (const at of ${hasSmall ? `['images']` : `['images', 'thumbs']`}) ${folder}.pictures.delete(at + '/' + id + '.png');
  disk.emit({ type: 'changed', slug: 'do-choi' }); }`);
/** Frames are made anew only with their board. */
const reopen = async () => { await js(`await store.openBoard('phong-ngu'); await store.openBoard('do-choi')`); };
interface Frame { words: string | null; button: string | null; off: boolean | null; opacity: string; isHidden: boolean; label: string }
const frame = (id: string) => js<Frame>(`(() => { const el = document.querySelector('${picture(id).replaceAll("'", '"')}'); const [img, gone] = ['img', '.tile-gone'].map((at) => el.querySelector(at)); const button = gone?.querySelector('button');
  return { words: gone?.querySelector('span').textContent ?? null, button: button?.innerText ?? null, off: button?.disabled ?? null, opacity: getComputedStyle(img).opacity, isHidden: getComputedStyle(img).visibility === 'hidden', label: el.ariaLabel }; })()`);
const over = (id: string) => `document.querySelector('.tile[data-id="${id}"] .tile-gone')`;
const context = async (id: string) => { await page.click(...await middle(picture(id)), { button: 'right' }); };

act('the small picture stays, dimmed, with words over it, and a button where the picture can be cut anew', async () => {
  await open();
  await look(['v0x0', 'v1x0', 'v2x0', 'v3x0'], 1);
  assert.deepEqual(await frame('v0x0'), { words: null, button: null, off: null, opacity: '1', isHidden: false, label: 'Gấu bông, bản 1' });
  await lose(['v0x0'], { original: 'x.png' });
  await lose(['v1x0']);
  await see(`${over('v0x0')} && ${over('v1x0')}`, 'the page hears of it');
  assert.deepEqual(await frame('v0x0'), { words: 'Thiếu file ảnh', button: 'Khôi phục ảnh', off: false, opacity: '0.35', isHidden: false, label: 'Gấu bông, bản 1, thiếu file ảnh' });
  const { words, button, label } = await frame('v1x0');
  assert.deepEqual([words, button, label], ['Thiếu file ảnh', null, 'Lọ thuỷ tinh, bản 1, đã chốt, thiếu file ảnh']);
  for (const [id, end] of [['v0x0', /thì bấm Khôi phục ảnh, board cắt lại từ ảnh AI đã trả về\.$/], ['v1x0', /thì nhấn N để vẽ bản khác\.$/]] as const) {
    const [x, y] = await js<[number, number]>(`(() => { const r = document.querySelector('.tile[data-id="${id}"]').getBoundingClientRect(); return [r.x + 12, r.y + 12]; })()`);
    await page.move(x, y);
    await see(`document.querySelector('.tile[data-id="${id}"]').title.includes('Thiếu file ${id}.png')`, 'what the pointer tells');
    assert.match(await js(`document.querySelector('.tile[data-id="${id}"]').title`), end);
  }
  // Words and button stay inside of their frame, at every zoom at which they are there.
  for (const zoom of [0.6, 0.75, 1, 2]) {
    await js(`desk.canvas.zoomTo(${zoom})`);
    await page.sleep(200);
    const out = await js<string[]>(`(() => { const box = document.querySelector('.tile[data-id="v0x0"]').getBoundingClientRect(); const all = [...${over('v0x0')}.children].map((one) => one.getBoundingClientRect());
      return [...all.filter((r) => r.left < box.left || r.right > box.right || r.top < box.top || r.bottom > box.bottom).map((r) => JSON.stringify(r)), ...(all[0].bottom > all[1].top + 1 ? ['one over the other'] : [])]; })()`);
    assert.deepEqual(out, [], `at ${zoom}`);
  }
  quiet();
});

act('without the small file there are the words alone; a file that is there and cannot be opened is not called missing', async () => {
  await open();
  await lose(['v2x0'], { hasSmall: false, original: 'x.png' });
  await js(`for (const at of ['images', 'thumbs']) ${folder}.pictures.delete(at + '/v4x0.png')`);
  await reopen();
  await look(['v2x0', 'v4x0'], 1);
  await see(`${over('v2x0')}?.parentNode.classList.contains('bare') && ${over('v4x0')}`, 'both have been tried');
  const [lost, blocked] = [await frame('v2x0'), await frame('v4x0')];
  assert.deepEqual([lost.words, lost.button, lost.isHidden], ['Thiếu file ảnh', 'Khôi phục ảnh', true]);
  assert.deepEqual([blocked.words, blocked.button, blocked.isHidden, blocked.label.endsWith('thiếu file ảnh')], ['Chưa mở được ảnh', null, true, true]);
  quiet();
});

act('a file that comes back is seen at once, not when the next try is due', async () => {
  await open();
  await js(`window.kept = ${folder}.pictures.get('thumbs/v2x0.png')`);
  await lose(['v2x0'], { hasSmall: false });
  await reopen();
  await look(['v2x0'], 1);
  await see(`${over('v2x0')}?.parentNode.classList.contains('bare')`, 'nothing of it is there');
  // By now the pause between two tries is long.
  await page.sleep(5000);
  await js(`{ for (const at of ['images', 'thumbs']) ${folder}.pictures.set(at + '/v2x0.png', kept); ${folder}.missing = []; window.since = performance.now(); disk.emit({ type: 'changed', slug: 'do-choi' }); }`);
  await see(`!${over('v2x0')} && document.querySelector('.tile[data-id="v2x0"] img').naturalWidth > 0`, 'it is there', 2500);
  assert.ok(await js<number>('performance.now() - since') < 2500);
  assert.equal((await frame('v2x0')).opacity, '1');
  quiet();
});

act('seen from afar when its file comes back, it says no longer that this cannot be opened', async () => {
  await open();
  // The page finds out first, before the server has told of it.
  await js(`window.kept = ${folder}.pictures.get('images/v2x0.png'); ${folder}.pictures.delete('images/v2x0.png')`);
  await reopen();
  await look(['v2x0'], 2);
  const title = async () => {
    const [x, y] = await js<[number, number]>(`(() => { const r = document.querySelector('.tile[data-id="v2x0"]').getBoundingClientRect(); return [r.x + 10, r.y + 10]; })()`);
    await page.move(5, 5);
    await page.move(x, y);
    return `document.querySelector('.tile[data-id="v2x0"]').title`;
  };
  await see(`${await title()}.includes('Không mở được file')`, 'the whole file was tried');
  await lose(['v2x0']);
  await see(over('v2x0'), 'the server tells of it');
  await js('desk.canvas.zoomTo(0.4)');
  await page.sleep(300);
  await js(`{ ${folder}.pictures.set('images/v2x0.png', kept); ${folder}.missing = []; disk.emit({ type: 'changed', slug: 'do-choi' }); }`);
  await see(`!${over('v2x0')}`, 'it is back');
  assert.doesNotMatch(await js(await title()), /file/);
  quiet();
});

/** Every bit of a picture, as a short text. */
const pixels = (id: string) => js<string>(`await (async () => { const { data, width, height } = await store.openPicture('${id}'); return width + 'x' + height + ' ' + data.reduce((sum, value, n) => (sum * 31 + value * (n % 7 + 1)) % 1000003, 7); })()`);
/** Draws what is waited for, and keeps it in the trash as the server does. Resolves to the `count` pictures that came of it. */
const drawn = (count = 2) => js<string[]>(`await (async () => {
  disk.before = (call) => { const [what, file] = call.split(' '); if (what === 'clearInbox') disk.trash.set('20261228-095512-' + file, ${folder}.inbox.get(file).data); };
  const known = new Set(store.get().open.items.flatMap(({ variants }) => variants.map(({ id }) => id)));
  await agent({ pause: 0 });
  const came = () => store.get().open.items.flatMap(({ variants }) => variants.map(({ id }) => id)).filter((id) => !known.has(id));
  for (let n = 0; n < 200 && !(came().length === ${count} && disk.trash.size); n++) await new Promise((done) => { setTimeout(done, 50); });
  await store.flush();
  return came();
})()`);

act('one press brings the whole sheet back: the same pictures at the same places, still settled', async () => {
  await open();
  const [one, two] = await drawn() as [string, string];
  await js(`store.togglePick(['${one}']); await store.flush()`);
  const all = () => js<string>(`JSON.stringify([[...${folder}.items], ${folder}.layout.places])`);
  const [board, was] = [await all(), [await pixels(one), await pixels(two)]];
  const original = await js<string>('[...disk.trash.keys()][0]');
  await js('for (const { id } of store.get().notices) store.dismiss(id)');
  await lose([one, two], { original });
  await see(over(one), 'they are missing');
  await look([one, two], 1);
  const calls = await js<number>('disk.log.length');
  await page.click(`.tile[data-id="${one}"] .tile-gone button`);
  await see(`!${over(one)} && !${over(two)}`, 'both are there again');
  assert.deepEqual([await pixels(one), await pixels(two)], was, 'pixel for pixel');
  assert.equal(await all(), board);
  assert.deepEqual(await js(`disk.log.slice(${calls}).filter((call) => /^save/.test(call))`), []);
  assert.deepEqual(await js(`store.get().notices.map(({ text }) => text)`), ['Đã khôi phục 2 ảnh.']);
  quiet();
});

act('a part that was drawn anew is put into its source again, which comes back first', async () => {
  await open();
  const [one] = await drawn() as [string];
  await js(`{ const { width, height, data } = await store.openPicture('${one}');
    // The middle of it is outlined.
    const inside = new Uint8ClampedArray(width * height * 4).map((_, n) => { const [x, y] = [(n >> 2) % width, Math.floor((n >> 2) / width)]; return x > width / 4 && x < width * 3 / 4 && y > height / 4 && y < height * 3 / 4 ? 255 : 0; });
    window.area = await store.keepArea({ width, height, data: data.slice() }, { width, height, data: inside });
    await store.makeRequest({ kind: 'again', pictures: ['${one}'], wish: 'nơ đỏ', together: false, area, versions: 1 }); }`);
  const [part] = await drawn(1) as [string];
  assert.equal(await js(`store.get().open.items.flatMap(({ variants }) => variants).find(({ id }) => id === '${part}').check`), false, 'it was put into its source');
  const [was, originals] = [[await pixels(one), await pixels(part)], await js<string[]>('[...disk.trash.keys()]')];
  assert.notEqual(was[0], was[1]);
  const of = (id: string) => originals.find((name) => name.includes(id.split('-').slice(0, 2).join('-')))!;
  await lose([one], { original: of(one) });
  await lose([part], { original: of(part) });
  await see(over(part), 'they are missing');
  assert.equal(await js(`await store.restorePictures(['${part}'])`), 2);
  assert.deepEqual([await pixels(one), await pixels(part)], was, 'pixel for pixel');
  quiet();
});

act('the menu says it first, for as many as can be brought back, and has no such line where every file is there', async () => {
  await open();
  await choose('v3x0');
  await context('v3x0');
  assert.ok(!(await menu()).some((line) => line.includes('Khôi phục')));
  await page.key('Escape');
  await lose(['v0x0', 'v2x0'], { original: 'x.png' });
  await lose(['v1x0']);
  await see(over('v1x0'), 'they are missing');
  const first = async (ids: string[]) => { await choose(...ids); await context(ids[0]!); const lines = await menu(); await page.key('Escape'); return lines.slice(0, 2); };
  // Not in the middle, where the button is.
  const corner = async (id: string) => js<[number, number]>(`(() => { const r = document.querySelector('.tile[data-id="${id}"]').getBoundingClientRect(); return [r.x + 8, r.y + 8]; })()`);
  await look(['v0x0', 'v1x0', 'v2x0', 'v3x0'], 1);
  assert.deepEqual(await first(['v3x0', 'v0x0', 'v1x0', 'v2x0']), ['Xếp gọn', 'Khôi phục ảnh (2)']);
  await choose('v1x0');
  await page.click(...await corner('v1x0'), { button: 'right' });
  assert.equal((await menu())[0], '(Khôi phục ảnh)');
  assert.match(await js(`document.querySelector('.menu:not([hidden]) button').innerText`), /không khôi phục được/);
  await page.key('Escape');
  await choose('v0x0');
  await page.click(...await corner('v0x0'), { button: 'right' });
  await js(`desk.act.restore = async (ids) => { window.restored = ids; }`);
  await pick('Khôi phục ảnh');
  assert.deepEqual(await js('window.restored'), ['v0x0']);
});

act('where the project may only be looked at the button is there, and off', async () => {
  await open('reading');
  await lose(['v0x0'], { original: 'x.png' });
  await see(over('v0x0'), 'it is missing');
  assert.deepEqual([(await frame('v0x0')).button, (await frame('v0x0')).off], ['Khôi phục ảnh', true]);
  await js(`disk.writer = true; disk.emit({ type: 'writer', writer: true })`);
  await see(`!${over('v0x0')}.querySelector('button').disabled`, 'now this window writes');
});
