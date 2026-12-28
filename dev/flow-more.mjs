// What people do beside the straight way: one item from typed words, turn pictures down and take them back, sort out what came
// to the wrong items, bring pictures of their own, put the canvas in order, work with the list, make one picture out of three,
// change their mind after an export, and have pictures back whose files are gone.
//   npm run flow, or: node build.mjs --dev && node dev/flow-more.mjs [--dist <folder>] [--shots <folder>] [--keep] [--go-on]
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { answer, drawShot } from './fake-agent.mjs';
import { COMMAND } from './hands.mjs';
import { begin, check, near, same, table } from './walk.mjs';

const w = await begin('more');
const slug = 'phong-ngu';
const LIST = table([
  ['Mã', 'Tên', 'Mô tả', 'Số lượng ảnh', 'Kích cỡ'], ['1', 'Giường', 'gỗ sồi', '1', '900'], ['2', 'Đèn', 'chụp vải', '1', '200'], ['3', 'Gối', 'trắng', '1', '180'],
  ['4', 'Thảm', 'dệt tay', '1', ''], ['5', 'Tranh', 'khung gỗ', '1', '180'],
]);
const item = (name) => w.item(slug, name);
const names = () => w.items(slug).map(({ name }) => name);
/** The pictures of an item, the oldest first. */
const versions = (name) => item(name).variants.map(({ id }) => id);
const states = (ids) => ids.map((id) => w.variants(slug).find((one) => one.id === id)?.state);

const server = await w.serve();
// The fine pixels of a Mac: the canvas chooses the files of its pictures by them.
const page = await w.open(server, { theme: 'light' }, { width: 1440, height: 900, scale: 2 });
const undo = () => page.key('z', { mods: COMMAND });
/** Asks for so many versions of everything from now on. */
const count = async (n) => {
  await page.press((await page.texts('.prompt button')).find((text) => /\d bản$/.test(text)), '.prompt');
  await page.press(`${n} bản`, '.menu');
};
/** Every card and window is put away, nothing is chosen, and the whole board is in sight. */
const tidy = async () => {
  await page.click(...await page.bare());
  for (let n = 0; n < 4; n++) await page.key('Escape');
  await page.gone('.card');
  await page.key('f');
};

await w.step('one item from typed words, with nothing chosen', async () => {
  const words = 'Đèn ngủ, chụp vải kem, chân gỗ';
  await page.tap('#first-board');
  await page.type('Phòng ngủ');
  await page.key('Enter');
  await page.shown('.canvas-hint');
  await page.tap('.prompt');
  await page.shown('.prompt[data-open]');
  await page.type(words);
  await page.press('Chép yêu cầu', '.prompt');
  await w.becomes(() => w.items(slug).map(({ name, note }) => [name, note]), [['Đèn ngủ', 'chụp vải kem, chân gỗ']], 'the item on the disk');
  await w.until(() => w.request(slug, 1), 'the request on the disk');
  same(w.request(slug, 1).shots.map(({ wish, items }) => [wish, items.length]), [[words, 1], [words, 1]], 'what the request asks for');
  check((await page.copied()).includes(w.request(slug, 1).id), 'no line for the chat was copied');
  await w.becomes(async () => (await page.inState('waiting')).length, 2, 'waiting frames');
  await answer(w.project);
  await w.becomes(page.loaded, 2, 'pictures on the canvas');
});

await w.step('a list that is pasted on the canvas survives Escape', async () => {
  await page.click(...await page.bare());
  await page.paste({ text: LIST });
  await page.shown('dialog[open] #paste-text');
  same(await page.eval(`document.getElementById('paste-text').value`), LIST, 'the list in the window');
  await page.key('Escape');
  await page.gone('dialog[open]');
  await page.key('p');
  await page.press('Dán thêm danh sách món', '.items-card');
  await page.shown('dialog[open] #paste-text');
  same(await page.eval(`document.getElementById('paste-text').value`), LIST, 'the list after opening the window again');
  await page.press('Thêm 5 món', 'dialog');
  await w.becomes(names, ['Đèn ngủ', 'Giường', 'Đèn', 'Gối', 'Thảm', 'Tranh'], 'the items on the disk');
  same(item('Giường').size, 900, 'a size under the title Kích cỡ');
});

await w.step('an item without its tick is left out; a large one is drawn alone, the others share a sheet', async () => {
  await page.shown('.many tr[data-id]');
  same(await page.ids('.many tr[data-id]'), w.items(slug).slice(1).map(({ id }) => id), 'the items in the table');
  await page.tap(`.many tr[data-id="${item('Tranh').id}"] input[type="checkbox"]`);
  await count(1);
  await page.press('Chép yêu cầu', '.prompt');
  const { shots } = await w.until(() => w.request(slug, 2), 'the second request');
  same(shots.map(({ items }) => items.length).sort(), [1, 3], 'items per picture');
  check(!shots.some(({ items }) => items.includes(item('Tranh').id)), 'the item without its tick is asked for');
  await answer(w.project);
  await w.becomes(() => w.variants(slug).length, 6, 'pictures in the items');
  await tidy();
  await w.becomes(page.loaded, 6, 'pictures on the canvas');
});

await w.step('two pictures turned down, shown again and taken back', async () => {
  const two = [...versions('Đèn'), ...versions('Gối')];
  await page.choose(...two);
  await page.key('x');
  await w.becomes(() => states(two), ['rejected', 'rejected'], 'their states on the disk');
  await w.becomes(async () => (await page.tiles()).length, 4, 'pictures on the canvas');
  await page.menu(null, 'Hiện ảnh đã bỏ');
  const dimmed = async () => (await page.inState('rejected')).map(({ id }) => id).sort();
  await w.becomes(dimmed, two.toSorted(), 'pictures that are shown although they were turned down');
  await page.choose(...two);
  await page.menu(two[0], 'Lấy lại');
  await w.becomes(() => states(two), ['new', 'new'], 'their states on the disk');
  await page.menu(null, 'Ẩn ảnh đã bỏ');
  await w.becomes(async () => (await page.inState('new')).length, 6, 'pictures on the canvas');
});

await w.step('two pictures that came to the wrong items are given to another one', async () => {
  const two = [...versions('Đèn'), ...versions('Gối')];
  const places = w.places(slug);
  const owned = () => ['Đèn', 'Gối', 'Thảm'].map((name) => item(name).variants.length);
  await page.choose(...two);
  await page.menu(two[1], 'Chuyển sang món khác');
  await page.shown('dialog[open]');
  await page.type('tham');
  await page.key('Enter');
  await w.becomes(owned, [0, 0, 3], 'pictures of the lamp, the pillow and the carpet');
  same(w.places(slug), places, 'where the pictures lie');
  await undo();
  await w.becomes(owned, [1, 1, 1], 'their pictures after undo');
});

await w.step('own pictures: dropped on a picture, pasted, dropped on the free canvas, and as a new item', async () => {
  const own = join(w.work, 'goi-om.png');
  writeFileSync(own, drawShot({ file: 'own', items: ['own'], columns: 1, rows: 1, width: 300, height: 300 }));
  const [pillow] = versions('Gối');
  await page.drop([own], await page.on(pillow));
  await w.becomes(() => item('Gối').variants.length, 2, 'pictures of the pillow');
  const [, second] = item('Gối').variants;
  check(['images', 'thumbs'].every((folder) => existsSync(w.board(slug, folder, second.file))), 'the files of the picture are missing');
  await page.choose(pillow);
  await page.paste({ path: own });
  await w.becomes(() => item('Gối').variants.length, 3, 'pictures of the pillow, which was chosen');

  // On the free canvas nobody knows what it shows. It lies where it was let go.
  const at = await page.bare();
  const { box: before } = await page.tile(pillow);
  await page.drop([own], at);
  await page.shown('dialog[open]');
  await page.type('tranh');
  await page.key('Enter');
  await w.becomes(() => item('Tranh').variants.length, 1, 'pictures of the painting');
  const [{ box }, { box: after }] = [await page.tile(versions('Tranh')[0]), await page.tile(pillow)];
  // The canvas may have moved a little, so that all of it can be seen.
  const there = [at[0] + after.x - before.x, at[1] + after.y - before.y];
  check(near([box.x + box.w / 2, box.y + box.h / 2], there, 110), `it was let go at ${there} and lies at ${JSON.stringify(box)}`);

  await page.drop([own], await page.bare());
  await page.press('Thêm thành món mới', 'dialog');
  await w.until(() => item('goi om')?.variants.length === 1, 'an item with the name of the file');
  await w.becomes(page.loaded, 10, 'pictures on the canvas');
});

await w.step('put in order by item, and back', async () => {
  await tidy();
  const orderly = JSON.stringify(w.places(slug));
  await page.carry(versions('Gối')[1], 30, -60);
  await w.until(() => JSON.stringify(w.places(slug)) !== orderly, 'the moved picture on the disk');
  const strewn = w.places(slug);
  await page.press('Tự xếp', '.top');
  await page.press('Theo món', '.menu');
  await w.until(() => JSON.stringify(w.places(slug)) !== JSON.stringify(strewn), 'other places on the disk');
  const places = w.places(slug);
  for (const { name, variants } of w.items(slug)) {
    const [first, ...others] = variants.map(({ id }) => places[id]);
    check(others.every(([x, y]) => y === first[1] && x > first[0]), `the pictures of ${name} do not stand side by side: ${JSON.stringify([first, ...others])}`);
  }
  await w.lieAt(page, slug, places, 'after they were put in order');
  await undo();
  await w.lieAt(page, slug, strewn, 'after undo');
});

await w.step('the list: looking for an item without accents, those that are not done, another order, another name', async () => {
  await page.key('p');
  const rows = () => page.ids('.items-card .item-row');
  const all = w.items(slug).map(({ id }) => id);
  await w.becomes(rows, all, 'the rows');
  await page.fill('Tìm mã, tên, mô tả', 'goi', '.items-card');
  await w.becomes(rows, ['Gối', 'goi om'].map((name) => item(name).id), 'what is found for "goi"');
  await page.selectAll();
  await page.key('Backspace');
  await w.becomes(rows, all, 'the rows when nothing is looked for');

  await page.choose(versions('Giường')[0]);
  await page.key('k');
  await w.becomes(() => states(versions('Giường')), ['picked'], 'the bed on the disk');
  await page.press('Chưa chốt đủ', '.items-card');
  await w.becomes(rows, all.filter((id) => id !== item('Giường').id), 'the items that are not done');
  await page.press('Tất cả', '.items-card');
  await w.becomes(rows, all, 'the rows without a filter');

  const row = (name) => `.item-row[data-id="${item(name).id}"]`;
  const [x, y] = await page.middle(row('Thảm'));
  const [, top] = await page.middle(row('Đèn ngủ'));
  await page.drag(x, y, x, top - 14);
  await w.becomes(() => names()[0], 'Thảm', 'the first item on the disk');
  await w.becomes(async () => (await rows())[0], item('Thảm').id, 'the first row');

  await page.point(row('Tranh'));
  await page.press('Sửa Tranh', row('Tranh'));
  await page.fill('Tên', 'Tranh treo', '.item-form');
  await page.key('Enter');
  await w.until(() => item('Tranh treo'), 'the new name on the disk');
  check((await page.tile(versions('Tranh treo')[0])).text.includes('Tranh treo'), 'the canvas has the old name');
});

await w.step('three pictures made into one', async () => {
  await tidy();
  const three = ['Giường', 'Đèn', 'Thảm'].map((name) => w.items(slug).find((one) => one.name === name).variants[0]);
  const wish = 'một góc phòng ngủ có cả ba món';
  await page.choose(...three.map(({ id }) => id));
  await page.key('r');
  await page.press('Gộp thành một', '.prompt');
  await page.tap('#prompt-text');
  await page.type(wish);
  await page.press('Chép yêu cầu', '.prompt');
  const { shots, text } = await w.until(() => w.request(slug, 3), 'the third request');
  same(shots.map(({ from, also }) => [from, ...also].toSorted()), [three.map(({ id }) => id).toSorted()], 'the pictures it is made of');
  check(shots[0].prompt.includes(wish) && three.every(({ file }) => text.includes(`/images/${file}`)), 'the text for the agent lacks the wish or a picture');
  const [frame] = await w.until(async () => { const found = await page.inState('waiting'); return found.length === 1 && found; }, 'one waiting frame');
  for (const { id } of three) check(await page.arrow(id, frame.id), `no arrow runs from ${id} to the new picture`);
  await answer(w.project);
  await w.until(() => w.variants(slug).some(({ id, parent }) => id === frame.id && parent === shots[0].from), 'the picture in its item');
  await w.becomes(page.loaded, 11, 'pictures on the canvas');
});

await w.step('an export says what is too small and which files are old, and leaves what was changed by hand', async () => {
  await tidy();
  for (const name of ['Đèn', 'Gối']) { await page.choose(versions(name)[0]); await page.key('k'); }
  await w.becomes(() => states(['Giường', 'Đèn', 'Gối'].map((name) => versions(name)[0])), ['picked', 'picked', 'picked'], 'the settled pictures');
  await page.key('e', { mods: COMMAND });
  await page.shown('.export-card');
  check((await page.texts('.export-card')).join().includes('cỡ ghi 900'), 'nothing says that the bed is too small');
  const overview = `tong-quan-${slug}.png`;
  await page.press('Xuất vào thư mục', '.export-card');
  await w.becomes(() => w.exported(slug), ['1-1.png', '2-1.png', '3-1.png', overview], 'the exported files');

  await page.choose(versions('Gối')[0]);
  await page.key('k');
  await w.becomes(() => states(versions('Gối')), ['new', 'new', 'new'], 'the pillow is free again');
  await page.press('Xuất vào thư mục', '.export-card');
  await page.press('Bỏ 1 ảnh này', '.export-card');
  await w.becomes(() => w.exported(slug), ['1-1.png', '2-1.png', overview], 'what is left');

  const lamp = w.home('exports', slug, '2-1.png');
  writeFileSync(lamp, drawShot({ file: 'by hand', items: ['retouched'], columns: 1, rows: 1, width: 200, height: 200 }));
  const retouched = readFileSync(lamp);
  await page.press('Xuất vào thư mục', '.export-card');
  await w.until(async () => (await page.texts('.export-card')).join().includes('sửa tay'), 'a word about the picture that was changed by hand');
  check(readFileSync(lamp).equals(retouched), 'the export wrote over a picture that was changed by hand');
});

await w.step('files of pictures that somebody took away are cut anew out of what was drawn, the whole sheet with one press', async () => {
  await tidy();
  // Both came on one sheet, and the first one is settled.
  const [lamp, pillow] = [versions('Đèn')[0], versions('Gối')[0]];
  const file = (id) => w.board(slug, 'images', `${id}.png`);
  const said = () => [...w.items(slug).map((one) => JSON.stringify(one)), JSON.stringify(w.places(slug))];
  const [board, was] = [said(), [lamp, pillow].map((id) => readFileSync(file(id)))];
  for (const id of [lamp, pillow]) rmSync(file(id));
  const lacking = async () => page.eval(`[...document.querySelectorAll('.tile.missing')].map((one) => one.dataset.id).sort()`);
  await w.until(async () => JSON.stringify(await lacking()) === JSON.stringify([lamp, pillow].sort()), 'the canvas says that both are missing');
  await page.tap(`.tile[data-id="${lamp}"] .tile-gone button`);
  await w.until(() => [lamp, pillow].every((id) => existsSync(file(id))), 'both files are there again');
  check([lamp, pillow].every((id, n) => readFileSync(file(id)).equals(was[n])), 'what came back is another picture');
  await w.becomes(lacking, [], 'pictures that are missing');
  same(said(), board, 'the items and places on the disk');
  // Until the page has heard of it, it may have asked for one of them.
  page.errors.splice(0, page.errors.length, ...page.errors.filter((error) => ![lamp, pillow].some((id) => error.includes('404') && error.includes(`/images/${id}.png`))));
});

await w.end();
