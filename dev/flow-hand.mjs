// What people do with one picture by hand: touch it up, cut a part out, compare two versions, save a file, name another picture with @,
// try several colours at once, and have only an outlined part drawn anew.
//   npm run flow, or: node build.mjs --dev && node dev/flow-hand.mjs [--dist <folder>] [--shots <folder>] [--keep] [--go-on]
import { existsSync, readFileSync } from 'node:fs';
import { answer } from './fake-agent.mjs';
import { COMMAND } from './hands.mjs';
import { begin, check, files, same, table } from './walk.mjs';

const w = await begin('hand');
const slug = 'do-choi';
const item = (name) => w.item(slug, name);
/** The pictures of an item, the oldest first. */
const versions = (name) => item(name).variants;
const last = (name) => versions(name).at(-1);
const bytes = (file) => readFileSync(w.board(slug, 'images', file));

const server = await w.serve();
const page = await w.open(server, { theme: 'light' }, { width: 1440, height: 900 });
const undo = () => page.key('z', { mods: COMMAND });
/** A point of the picture on the table, from 0 to 1 in both directions. */
const onTable = async (x, y) => { const [{ x: left, y: top, w: width, h: height }] = await page.boxes('.edit-sheet'); return [left + x * width, top + y * height]; };
const stroke = async (from, to) => page.drag(...await onTable(...from), ...await onTable(...to));
const edit = async (id) => { await page.choose(id); await page.key('e'); await page.shown('.edit-sheet'); };

await w.step('two items get their pictures', async () => {
  await page.tap('#first-board');
  await page.type('Đồ chơi');
  await page.key('Enter');
  await page.shown('.canvas-hint');
  await page.click(...await page.bare());
  await page.paste({ text: table([['Mã', 'Tên', 'Mô tả'], ['501', 'Gấu bông', 'nâu'], ['502', 'Thỏ', 'trắng']]) });
  await page.press('Thêm 2 món', 'dialog');
  // The box has opened with the table of both.
  await page.shown('.many');
  await page.press('Chép yêu cầu', '.prompt');
  await w.until(() => w.request(slug, 1), 'the request on the disk');
  await answer(w.project);
  await w.becomes(page.loaded, 4, 'pictures on the canvas');
  await page.choose(versions('Gấu bông')[0].id);
  await page.key('k');
  await w.becomes(() => versions('Gấu bông').map(({ state }) => state), ['picked', 'new'], 'the first one is settled');
});

await w.step('a picture is touched up: a new version takes its place, the old one stays as it was', async () => {
  const [old] = versions('Gấu bông');
  const before = bytes(old.file);
  await edit(old.id);
  check(await page.isOff('Lưu thành bản mới', '.edit'), 'there is something to save before anything was done');
  await page.key('b');
  // From side to side: the thing the agent drew may have a hole in its middle.
  await stroke([0.05, 0.5], [0.95, 0.5]);
  await page.press('Lưu thành bản mới', '.edit');
  await page.gone('.edit');
  await w.becomes(() => versions('Gấu bông').map(({ state }) => state), ['new', 'new', 'picked'], 'the new version is settled in its place');
  const made = last('Gấu bông');
  same([made.parent, made.slot, made.requestId], [old.id, 1, null], 'what the new version is');
  check(bytes(old.file).equals(before), 'the old picture is another one now');
  check(!bytes(made.file).equals(before), 'nothing was painted');
  check(await page.arrow(old.id, made.id), 'no arrow from the old picture to the new one');
  await undo();
  await w.becomes(() => versions('Gấu bông').map(({ state }) => state), ['picked', 'new'], 'one undo takes all of it back');
  await page.key('z', { mods: [COMMAND, 'shift'] });
  await w.becomes(() => versions('Gấu bông').length, 3, 'redo');
});

await w.step('a part is chosen, taken out, and what was not saved is asked about', async () => {
  const { id } = last('Gấu bông');
  await edit(id);
  await page.key('l');
  const corners = await Promise.all([[0.3, 0.3], [0.7, 0.3], [0.7, 0.7], [0.3, 0.7]].map(([x, y]) => onTable(x, y)));
  for (const at of [...corners, corners[0]]) await page.click(...at);
  await page.press('Tách thành ảnh riêng', '.edit');
  await w.becomes(() => versions('Gấu bông').length, 4, 'the part on the disk');
  await page.press('Xoá phần trong vùng', '.edit');
  await page.key('Escape');
  await page.press('Sửa tiếp', '.edit');
  await page.press('Huỷ', '.edit');
  await page.press('Không lưu', '.edit');
  await page.gone('.edit');
  same(versions('Gấu bông').length, 4, 'nothing else was saved');
  same(await page.chosen(), [last('Gấu bông').id], 'the part is chosen on the canvas');
});

await w.step('a frame is cut out of a picture', async () => {
  const [old] = versions('Thỏ');
  await page.choose(old.id);
  await page.key('c');
  await page.shown('.crop-bar');
  await page.key('Enter');
  await w.becomes(() => versions('Thỏ').length, 3, 'the cut picture on the disk');
  const cut = last('Thỏ');
  same([cut.parent, cut.state], [old.id, 'new'], 'what it is');
  check(Math.abs(cut.width - old.width * 0.8) < 2 && Math.abs(cut.height - old.height * 0.8) < 2, `${cut.width}×${cut.height} out of ${old.width}×${old.height}`);
});

await w.step('two versions are compared, and the better one is settled right there', async () => {
  const [a, b] = versions('Thỏ');
  await page.choose(a.id, b.id);
  await page.key('v');
  await page.shown('.compare');
  for (const _ of [1, 2, 3]) await page.key('ArrowRight');
  await page.press('Chốt bản này', '.compare');
  await w.becomes(() => versions('Thỏ').filter(({ state }) => state === 'picked').length, 1, 'one is settled');
  await page.key('Escape');
  await page.gone('.compare');
});

await w.step('a picture is saved as a file with a name', async () => {
  await page.menu(last('Thỏ').id, 'Lưu PNG');
  await w.becomes(() => files(w.home('png', slug)), ['tho-3.png'], 'the file');
  check(readFileSync(w.home('png', slug, 'tho-3.png')).equals(bytes(last('Thỏ').file)), 'it is another picture');
});

await w.step('three colours at once, with another picture named by @', async () => {
  const [bear] = versions('Gấu bông');
  const [rabbit] = versions('Thỏ');
  await page.choose(bear.id);
  await page.key('r');
  await page.shown('.prompt[data-open]');
  await page.type('đổi nơ sang màu <màu>, kiểu nơ như @th');
  await page.key('Enter');
  await w.becomes(async () => (await page.eval('document.querySelector("#prompt-text").value')).trim(), 'đổi nơ sang màu <màu>, kiểu nơ như @Thỏ 1', 'the name in the box');
  const fields = await page.boxes('.values input');
  await page.click(fields[0].x + 20, fields[0].y + 12);
  await page.paste({ text: 'đỏ\nxanh lá\nvàng' });
  await page.press('Chép yêu cầu', '.prompt');
  await w.until(() => w.request(slug, 2), 'the request on the disk');
  const { shots, text } = w.request(slug, 2);
  same(shots.map(({ from, named, wish }) => [from, named, wish]),
    ['đỏ', 'xanh lá', 'vàng'].map((colour) => [bear.id, [rabbit.id], `đổi nơ sang màu ${colour}, kiểu nơ như @[${rabbit.id}]`]), 'what is asked for');
  check(text.includes(`${bear.file}\`, \`${w.board(slug, 'images', rabbit.file)}`), 'the pictures do not go along in their order');
  check(/kiểu nơ như reference image 2\b/.test(text), 'the prompt does not say which picture is meant');
  await answer(w.project);
  await w.becomes(() => versions('Gấu bông').length, 7, 'three new versions');
});

await w.step('only an outlined part is drawn anew, and all around it stays', async () => {
  const [bear] = versions('Gấu bông');
  for (let n = 0; n < 3; n++) await page.key('Escape');
  await page.choose(bear.id);
  await page.key('r');
  await page.press('Khoanh vùng', '.prompt');
  await page.shown('.edit-sheet');
  const ring = Array.from({ length: 13 }, (_, n) => [0.5 + 0.2 * Math.cos((n * Math.PI) / 6), 0.5 + 0.2 * Math.sin((n * Math.PI) / 6)]);
  for (const [x, y] of ring) await page.click(...await onTable(x, y));
  await page.press('Nhờ AI vẽ lại vùng này', '.edit');
  await page.gone('.edit');
  await page.shown('.prompt-area');
  await page.type('một chiếc nơ đỏ');
  await page.key('Enter');
  const { shots: [shot] } = await w.until(() => w.request(slug, 3), 'the request on the disk');
  check(shot.area && existsSync(w.board(slug, 'images', shot.area)), 'the outlined picture is not on the disk');
  await answer(w.project);
  await w.until(() => versions('Gấu bông').length > 7, 'the new version');
  const made = last('Gấu bông');
  same([made.parent, made.width, made.height], [bear.id, bear.width, bear.height], 'as large as the picture it came from');
});

await w.end();
