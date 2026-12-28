// The whole job the way a person does it: paste, ask, take in, settle, export, draw again, move, come back. Checks the files it leaves.
//   npm run flow, or: node build.mjs --dev && node dev/flow.mjs [--dist <folder>] [--shots <folder>] [--keep] [--go-on]
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { answer, drawShot } from './fake-agent.mjs';
import { COMMAND } from './hands.mjs';
import { begin, check, files, json, LOCK, longest, near, same, table } from './walk.mjs';

const w = await begin('job');
const slug = 'do-choi';
const TABLE = table([
  ['Mã', 'Tên', 'Mô tả', 'Số ảnh', 'Cỡ', 'Số bắt đầu'], ['2', 'Xe đồ chơi', 'màu đỏ,\ncó giá nóc', '1', '224', '10'], ['3', 'Gấu bông', 'ngồi, đeo khăn', '2', '240', '1'],
  ['61', 'Vịt cao su', 'vàng, bóng', '1', '200', '1'], ['62', 'Tên lửa', 'nhựa, cánh tròn', '1', '', '1'], ['63', 'Trống', 'hai dùi gỗ', '1', '180', '1'],
  ['64', 'Khối gỗ', 'chữ A, B, C', '1', '180', '1'], ['', 'Con quay', 'gỗ sơn sọc', '1', '120', '1'],
]);
const NO_MORE = 'Hết lượt tạo ảnh, thử lại sau 13:00';
const board = () => json(w.board(slug, `${slug}.assetboard`));
const item = (name) => w.item(slug, name);
/** The pictures of an item, the oldest first. */
const versions = (name) => item(name).variants.map(({ id }) => id);
const picked = () => w.variants(slug).filter(({ state }) => state === 'picked').length;

let server = await w.serve();
const page = await w.open(server);
const lieAt = (places, when) => w.lieAt(page, slug, places, when);
const undo = () => page.key('z', { mods: COMMAND });
const redo = () => page.key('z', { mods: [COMMAND, 'shift'] });
/** Where the frames stood that waited for the first pictures. */
let frames = {};

await w.step('an empty project opens and stays empty', async () => {
  await page.shown('#first-board');
  check(!existsSync(w.home()), 'opening a project wrote into it');
  check(!(await page.eval('location.href')).includes('ikame'), 'the key stays in the address');
});

await w.step('the first board', async () => {
  await page.tap('#first-board');
  await page.type('Đồ chơi');
  await page.key('Enter');
  await page.shown('.canvas-hint');
  check((await page.texts('.canvas-hint')).join().includes('Đồ chơi'), 'the empty canvas does not name its board');
  check(existsSync(w.board(slug, `${slug}.assetboard`)), 'no board file');
  check(readFileSync(w.home('.gitignore'), 'utf8').includes('inbox'), 'the inbox is not kept out of Git');
});

await w.step('a style with two reference pictures, made from the box', async () => {
  await page.tap('.prompt');
  await page.shown('.prompt[data-open]');
  await page.press('Bộ phong cách', '.prompt');
  await page.press('Bộ mới', '.menu');
  await page.shown('dialog[open]');
  await page.type('Mềm, bo tròn');
  await page.key('Enter');
  await page.shown('.style-card .refs-block');
  const refs = ['coc.png', 'goi.png'].map((file) => join(w.work, file));
  for (const file of refs) writeFileSync(file, drawShot({ file, items: [file], columns: 1, rows: 1, width: 400, height: 400 }));
  await page.files('.refs-input', refs);
  await w.becomes(() => page.loaded('.refs-list'), 2, 'reference pictures in the card');
  await page.tap('#style-rules');
  await page.type('Soft painterly illustration, light from the upper left.');
  const style = () => { const [id] = files(w.home('styles')); return id && json(w.home('styles', id, 'style.json')); };
  await w.until(() => style()?.refs.length === 2 && style().rules, 'pictures and rules in the file of the style');
  await w.becomes(() => board().styleId, style().id, 'the style of the board');
  await page.press('Đóng', '.style-card');
});

await w.step('seven items from a table', async () => {
  await page.press('Dán danh sách món', '.canvas-hint');
  await page.shown('dialog[open]');
  await page.type(TABLE);
  await page.press('Thêm 7 món', 'dialog');
  const names = ['Xe đồ chơi', 'Gấu bông', 'Vịt cao su', 'Tên lửa', 'Trống', 'Khối gỗ', 'Con quay'];
  await w.becomes(() => w.items(slug).map(({ name }) => name), names, 'the items on the disk');
  const [car] = w.items(slug);
  same([car.code, car.note, car.size, car.start], ['2', 'màu đỏ, có giá nóc', 224, 10], 'the first row');
  await page.shown('.prompt[data-open] .many');
});

await w.step('"Tạo cả loạt" lists them, and asks for two versions of each', async () => {
  await page.press('Thu gọn', '.prompt');
  await page.gone('.prompt[data-open]');
  await page.press('Tạo cả loạt', '.prompt');
  await page.shown('.many tr[data-id]');
  same(await page.ids('.many tr[data-id]'), w.items(slug).map(({ id }) => id), 'the items in the table');
  const count = async (n) => {
    const now = (await page.texts('.prompt button')).find((text) => /\d bản$/.test(text));
    check(now, 'the box does not say how many versions it asks for');
    await page.press(now, '.prompt');
    await page.press(`${n} bản`, '.menu');
    await w.becomes(() => board().variants, n, 'versions in the file of the board');
  };
  await count(1);
  await count(2);
  check((await page.texts('.prompt')).join().includes('14 ảnh'), `the box does not say that 14 pictures come: ${await page.texts('.prompt')}`);
  await page.press('Chép yêu cầu', '.prompt');
  const path = await w.until(async () => /"(.+)"/.exec(await page.copied())?.[1], 'a line for the chat that names a file');
  const { shots, text } = w.request(slug, 1);
  same(readFileSync(path, 'utf8'), text, 'the file that the line names');
  check(text.includes('Gấu bông, ngồi, đeo khăn') && text.includes('/refs/'), 'the text for the agent lacks an item or the style');
  same(shots.map((shot) => shot.items.length), [4, 3, 4, 3], 'items per sheet');
  check(existsSync(w.board(slug, 'inbox')), 'the agent finds no inbox');
});

await w.step('a frame waits for each picture, in a place of its own', async () => {
  await w.becomes(async () => (await page.inState('waiting')).length, 14, 'waiting frames');
  await w.becomes(() => Object.keys(w.places(slug)).length, 14, 'places on the disk');
  frames = w.places(slug);
  same(new Set(Object.values(frames).map(String)).size, 14, 'places that are not the same');
  await lieAt(frames, 'while they wait');
  await page.gone('.canvas-hint');
});

await w.step('the agent draws, one sheet is refused: the pictures lie where their frames stood', async () => {
  let first = true;
  await answer(w.project, { fail: () => { const fail = first; first = false; return fail ? NO_MORE : null; } });
  await w.becomes(() => w.variants(slug).length, 10, 'pictures in the items');
  await w.becomes(page.loaded, 10, 'pictures on the canvas');
  await w.becomes(() => files(w.board(slug, 'inbox')), [], 'what is left in the inbox');
  same(w.request(slug, 1).shots.map((shot) => shot.state), ['failed', 'done', 'done', 'done'], 'the states of the sheets');
  for (const { id, file, check: isDoubtful } of w.variants(slug)) {
    check(['images', 'thumbs'].every((folder) => existsSync(w.board(slug, folder, file))), `the files of ${id} are missing`);
    check(!isDoubtful, `${id} is marked as badly cut`);
    check(frames[id], `no frame waited for ${id}`);
  }
  const failed = await page.inState('failed');
  same(failed.length, 4, 'failed frames');
  check(failed[0].text.includes(NO_MORE), `the frame does not say why: ${failed[0].text}`);
  await lieAt(frames, 'after ten have come');
});

await w.step('"Thử lại" on a failed frame brings the rest', async () => {
  const before = await page.copied();
  await page.eval('window.copied.length = 0');
  await page.press('Thử lại', '.tile.failed');
  await w.becomes(() => page.copied(), before, 'the line for the chat');
  await w.becomes(() => w.request(slug, 1).shots[0].state, 'waiting', 'the refused sheet');
  await w.becomes(async () => (await page.inState('waiting')).length, 4, 'frames that wait again');
  await answer(w.project);
  await w.becomes(() => w.variants(slug).length, 14, 'pictures in the items');
  await w.becomes(page.loaded, 14, 'pictures on the canvas');
  await lieAt(frames, 'after all have come');
});

await w.step('settling by keyboard, undo and redo', async () => {
  await page.click(...await page.bare());
  for (const { variants, wanted } of w.items(slug)) for (const [n, { id }] of variants.entries()) {
    await page.key('Tab');
    same(await page.chosen(), [id], 'the picture that Tab goes to');
    if (n < wanted) await page.key('k');
  }
  await w.becomes(picked, 8, 'settled pictures on the disk');
  await w.becomes(async () => (await page.inState('picked')).length, 8, 'settled pictures on the canvas');
  await undo();
  await w.becomes(picked, 7, 'settled pictures after undo');
  await redo();
  await w.becomes(picked, 8, 'settled pictures after redo');
});

await w.step('a missing code stops the export, the card leads to the form of the item, which takes it', async () => {
  await page.key('e', { mods: COMMAND });
  await page.shown('.export-card .problems');
  check((await page.texts('.export-card .problems')).join().includes('Con quay'), 'the card does not say which item it is about');
  check(await page.isOff('Xuất vào thư mục', '.export-card'), 'exporting is possible without a code');
  await page.tap('.export-card .problems button');
  await page.shown('.item-form');
  await page.fill('Mã', '65', '.item-form');
  await page.key('Enter');
  await w.becomes(() => item('Con quay').code, '65', 'the code on the disk');
  await page.gone('.export-card .problems');
});

const NAMES = ['2-10.png', '3-1.png', '3-2.png', '61-1.png', '62-1.png', '63-1.png', '64-1.png', '65-1.png', 'tong-quan-do-choi.png'];

await w.step('the export, in the sizes of the table', async () => {
  await page.press('Xuất vào thư mục', '.export-card');
  await w.becomes(() => w.exported(slug), NAMES, 'the exported files');
  same(['2-10.png', '3-2.png', '63-1.png'].map((name) => longest(w.home('exports', slug, name))), [224, 240, 180], 'their sizes');
});

await w.step('another version settled on takes the place and the file name of the first', async () => {
  const file = w.home('exports', slug, '65-1.png');
  const before = readFileSync(file);
  await page.choose(versions('Con quay')[1]);
  await page.key('k');
  await w.becomes(() => item('Con quay').variants.map(({ state, slot }) => [state, slot]), [['new', null], ['picked', 1]], 'state and number of both versions');
  check((await page.texts('.notice')).join().includes('chỉ cần một ảnh'), 'nobody says that the first one is free again');
  await page.press('Xuất vào thư mục', '.export-card');
  await w.until(() => !readFileSync(file).equals(before), 'another picture under the same name');
  same(w.exported(slug), NAMES, 'the exported files');
});

await w.step('a new version of one picture, with a wish', async () => {
  const wish = 'đổi khăn sang màu xanh lá';
  const [bear] = item('Gấu bông').variants;
  await page.choose(bear.id);
  await page.key('r');
  await page.shown('.prompt[data-open]');
  same(await page.eval('document.activeElement.id'), 'prompt-text', 'what the keyboard writes in');
  await page.type(wish);
  await page.key('Enter');
  const { shots, text } = await w.until(() => w.request(slug, 2), 'the second request');
  same(shots.map((shot) => [shot.from, shot.wish, shot.items]), [1, 2].map(() => [bear.id, wish, [item('Gấu bông').id]]), 'what it asks for');
  check(shots.every(({ prompt }) => prompt.includes(wish)), `the prompt lacks the wish: ${shots[0].prompt}`);
  check(text.includes(wish) && text.includes(`/images/${bear.file}`), 'the text for the agent lacks the wish or the picture');
  await w.becomes(async () => (await page.inState('waiting')).length, 2, 'waiting frames');
  const [fresh] = await page.inState('waiting');
  check((await page.eval(`eyes.tile(${JSON.stringify(fresh.id)})`)).at, 'the new frame is out of sight');
  check(await page.arrow(bear.id, fresh.id), 'no arrow runs from the picture to its new version');
  await answer(w.project);
  await w.becomes(() => item('Gấu bông').variants.map(({ parent }) => parent), [null, null, bear.id, bear.id], 'what the pictures come from');
  // The others have made room for them, and what is far out of sight is not loaded.
  for (const { id } of item('Gấu bông').variants) await w.becomes(() => page.loaded(`.tile[data-id="${id}"]`), 1, `the picture ${id} on the canvas`);
  check(await page.arrow(bear.id, fresh.id), 'the arrow is gone now that the picture is there');
  await w.becomes(() => files(w.board(slug, 'inbox')), [], 'what is left in the inbox');
});

await w.step('pictures moved by hand, one alone and two together, and back', async () => {
  // Out of the way of both cards and the box.
  await page.click(...await page.bare());
  for (let n = 0; n < 4; n++) await page.key('Escape');
  await page.gone('.card');
  await page.key('f');
  const before = w.places(slug);
  const way = (id) => w.places(slug)[id].map((n, i) => n - before[id][i]);
  const [car] = versions('Xe đồ chơi');
  const { scale } = await page.tile(car);
  // Frames stick to the lines of their neighbours, so not to the pixel.
  const about = (id, dx, dy) => near(way(id), [dx / scale, dy / scale], 9 / scale);
  await page.carry(car, 60, 45);
  await w.until(() => about(car, 60, 45), `the car on the disk, moved by about 60 and 45 px of the window (scale ${scale})`);
  const moved = w.places(slug);
  same(Object.keys(moved).filter((id) => String(moved[id]) !== String(before[id])), [car], 'the pictures that moved');

  const drums = versions('Trống');
  const [left, right] = [await page.tile(drums[0]), await page.tile(drums[1])];
  await page.drag(left.box.x - 14, left.box.y + left.box.h + 10, right.box.x + right.box.w / 2, right.box.y + 12);
  same((await page.chosen()).toSorted(), drums.toSorted(), 'what a frame drawn on the canvas takes');
  await page.carry(drums[0], -40, 50);
  await w.until(() => drums.every((id) => about(id, -40, 50)), 'both drums on the disk, moved by about -40 and 50 px of the window');
  same(way(drums[0]), way(drums[1]), 'how far each of them went');
  const together = w.places(slug);
  await undo();
  await lieAt(moved, 'after one undo');
  await undo();
  await lieAt(before, 'after two');
  for (let n = 0; n < 2; n++) await redo();
  await lieAt(together, 'after both are made again');
});

/** Asks for a new version of a picture. Returns the frames that wait. */
const askAgain = async (id, wish) => {
  await page.choose(id);
  await page.key('r');
  await page.shown('.prompt[data-open]');
  await page.type(wish);
  await page.key('Enter');
  await page.shown('.tile.waiting');
  await page.click(...await page.bare());
  return (await page.inState('waiting')).map(({ id: frame }) => frame);
};
const said = async () => (await page.texts('.notice')).join(' | ');

await w.step('asking puts the canvas in order, and one undo gives up the pictures and brings everything back', async () => {
  const [car, bear] = [versions('Xe đồ chơi')[0], versions('Gấu bông')[0]];
  const before = w.places(slug);
  const fresh = await askAgain(car, 'thêm bánh dự phòng');
  check((await said()).includes('Đã tự xếp lại canvas'), `nobody says that the canvas was put in order: ${await said()}`);
  await w.until(() => fresh.every((id) => w.places(slug)[id]) && String(w.places(slug)[car]) !== String(before[car]), 'an order with the new frames on the disk');
  const [source, ...frames] = await Promise.all([car, ...fresh].map((id) => page.tile(id)));
  check(frames[0].at[1] === source.at[1] && frames.every((one) => one.at[0] > source.at[0] + 100), `the frames do not stand beside their picture: ${JSON.stringify([source, ...frames].map(({ at }) => at))}`);
  for (const id of [car, ...fresh]) check((await page.eval(`eyes.tile(${JSON.stringify(id)})`)).at, `${id} is out of sight`);
  await undo();
  await lieAt(before, 'after the undo');
  await w.becomes(async () => (await page.inState('waiting')).length, 0, 'waiting frames after the undo');
  check(!(await said()).includes('Đã tự xếp lại'), 'the notice still offers to put everything back');

  // Whoever does not want that presses the button in the notice: what was asked for still comes.
  const frame = await askAgain(bear, 'thêm mũ len');
  await page.press('Trả về chỗ cũ', '.notice');
  await lieAt(before, 'after "Trả về chỗ cũ"');
  await w.becomes(() => board().order, 'own', 'how the board is kept in order');
  same((await page.inState('waiting')).map(({ id }) => id), frame, 'the frames that still wait');
  await undo();
  await undo();
  await w.becomes(async () => (await page.inState('waiting')).length, 0, 'waiting frames after both are taken back');
  await page.press('Tự xếp', '.top');
  await page.press('Tự xếp mỗi khi tạo ảnh', '.menu');
  await w.becomes(() => board().order, 'item', 'how the board is kept in order');
});

await w.step('the same canvas after closing and opening the app, in dark', async () => {
  const seen = async () => (await page.tiles()).map(({ id, state, at }) => [id, state, at]).sort();
  const before = await seen();
  await server.stop();
  check(!existsSync(w.home(LOCK)), 'the project is still locked');
  server = await w.serve();
  await page.go(server.address({ theme: 'dark' }));
  await w.becomes(page.loaded, 16, 'pictures on the canvas');
  await w.becomes(seen, before, 'pictures, states and places');
  same(await page.eval('document.documentElement.dataset.theme'), 'dark', 'the theme of the host');
});

await w.end();
