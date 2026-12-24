// Several boards, and several windows on one project: two pages that change a board at the same time, a second program that may
// only look, and a window as narrow as a panel at the side.
//   npm run flow, or: node build.mjs --dev && node dev/flow-windows.mjs [--dist <folder>] [--shots <folder>] [--keep] [--go-on]
import { existsSync } from 'node:fs';
import { answer } from './fake-agent.mjs';
import { COMMAND } from './hands.mjs';
import { begin, check, files, json, same, table } from './walk.mjs';

const w = await begin('windows');
const slug = 'nha-bep';
const LIST = table([['1', 'Cốc', 'sứ trắng'], ['2', 'Nồi', 'nắp kính'], ['3', 'Thớt', 'gỗ tròn'], ['4', 'Ấm nước', 'men xanh']]);
/** The first picture of an item. */
const first = (name) => w.item(slug, name).variants[0];
/** What a page shows of the board. */
const seen = async (one) => (await one.tiles()).map(({ id, state, at }) => [id, state, at]).sort();

const server = await w.serve();
const page = await w.open(server);
let second;
let later;
let looker;

await w.step('a board with four items and their pictures', async () => {
  await page.tap('#first-board');
  await page.type('Nhà bếp');
  await page.key('Enter');
  await page.press('Dán danh sách món', '.canvas-hint');
  await page.type(LIST);
  await page.press('Thêm 4 món', 'dialog');
  await page.shown('.prompt[data-open] .many tr[data-id]');
  await page.press('Chép yêu cầu', '.prompt');
  await w.until(() => w.request(slug, 1), 'the request on the disk');
  await answer(w.project);
  await w.becomes(page.loaded, 8, 'pictures on the canvas');
});

await w.step('a second board, renamed and removed', async () => {
  /** The list of boards, from the list of items. */
  const boards = async () => { if (await page.isShown('.boards-card')) return; await page.key('p'); await page.press('Board', '.items-card'); };
  const listed = async () => (await page.texts('.boards-card .board-row')).map((text) => text.replace(/\s*(mới|\d+ món)$/, ''));
  await boards();
  await page.press('Board mới', '.boards-card');
  await page.type('Phòng tắm');
  await page.key('Enter');
  await w.until(() => existsSync(w.board('phong-tam', 'phong-tam.assetboard')), 'the second board on the disk');
  await page.shown('.canvas-hint');
  await boards();
  await w.becomes(listed, ['Nhà bếp', 'Phòng tắm'], 'the boards in the list');
  await page.press('Đổi tên hoặc bỏ board này', '.boards-card');
  await page.press('Đổi tên', '.menu');
  await page.selectAll();
  await page.type('Nhà tắm');
  await page.key('Enter');
  await w.becomes(() => json(w.board('phong-tam', 'phong-tam.assetboard')).name, 'Nhà tắm', 'the new name on the disk');
  await w.becomes(listed, ['Nhà bếp', 'Nhà tắm'], 'the boards in the list');
  await page.press('Đổi tên hoặc bỏ board này', '.boards-card');
  await page.press('Bỏ board', '.menu');
  await page.press('Bỏ board', 'dialog');
  await w.until(() => !existsSync(w.board('phong-tam')) && files(w.home('trash')).some((name) => name.endsWith('phong-tam')), 'the board in the trash');
  await w.becomes(async () => (await page.tiles()).length, 8, 'the pictures of the first board');
});

await w.step('two pages move and settle at the same time: both see both, nothing is lost', async () => {
  second = await w.open(server, { theme: 'dark' }, { width: 900, height: 700 });
  await w.becomes(second.loaded, 8, 'pictures on the second canvas');
  const [cup, pot] = ['Cốc', 'Nồi'].map((name) => first(name).id);
  const before = w.places(slug);
  await Promise.all([page.carry(cup, 50, 40), second.carry(pot, -30, 45)]);
  await Promise.all([page.key('k'), second.key('k')]);
  await w.becomes(() => ['Cốc', 'Nồi'].map((name) => first(name).state), ['picked', 'picked'], 'the settled pictures on the disk');
  await w.until(() => [cup, pot].every((id) => String(w.places(slug)[id]) !== String(before[id])), 'other places for both on the disk');
  for (const one of [page, second]) await w.lieAt(one, slug, w.places(slug), 'after both moved a picture');
  same(await seen(second), await seen(page), 'what the second page shows, beside the first one');
});

await w.step('another program on the same project may only look, until the first one ends', async () => {
  later = await w.serve({ port: 0 });
  looker = await w.open(later);
  await looker.shown('.strip');
  check((await looker.texts('.strip')).join().includes('Chỉ xem'), 'nothing says that it may only look');
  await w.becomes(looker.loaded, 8, 'pictures on its canvas');
  const board = first('Thớt').id;
  const before = await seen(looker);
  const disk = () => [w.items(slug), w.places(slug)];
  const was = disk();
  await looker.choose(board);
  await looker.key('k');
  await looker.carry(board, 40, 40);
  await looker.sleep(900);
  same(disk(), was, 'the files');
  same(await seen(looker), before, 'its canvas');

  for (const one of [page, second]) await w.close(one);
  await server.stop();
  await looker.gone('.strip', 12_000);
  await looker.choose(board);
  await looker.key('k');
  await w.becomes(() => first('Thớt').state, 'picked', 'the board after the first program has ended');
});

await w.step('a window 560 px wide', async () => {
  const [width, height] = [560, 800];
  await looker.size(width, height);
  const isIn = ({ x, y, w: wide, h: high }) => x >= 0 && y >= 0 && x + wide <= width && y + high <= height;
  const fits = async (selector) => {
    const boxes = await looker.boxes(selector);
    check(boxes.length, `"${selector}" is not there`);
    check(boxes.every(isIn), `"${selector}" reaches out of the window: ${JSON.stringify(boxes)}`);
    return boxes;
  };
  const [left, right] = await fits('.bar');
  check(left.x + left.w <= right.x, 'the bars lie over each other');
  await fits('.prompt');

  // One card at a time.
  await looker.tap('.canvas');
  await looker.key('p');
  await looker.shown('.items-card');
  await fits('.items-card');
  await looker.key('e', { mods: COMMAND });
  await looker.shown('.export-card');
  await fits('.export-card');
  await looker.gone('.items-card');
  for (let n = 0; n < 3; n++) await looker.key('Escape');
  await looker.gone('.card');

  const kettle = first('Ấm nước').id;
  await looker.key('f');
  await looker.choose(kettle);
  await looker.key('r');
  await looker.shown('.prompt[data-open]');
  await looker.type('thêm hoa văn lá');
  await fits('.prompt');
  await looker.press('Chép yêu cầu', '.prompt');
  const { shots } = await w.until(() => w.request(slug, 2), 'the request on the disk');
  same(shots.map(({ from }) => from), [kettle, kettle], 'what the new pictures come from');
  await fits('.notice');
});

await w.end();
