// Several boards, and several windows on one project: two pages that change a board at the same time, a second program that may
// only look, a window as narrow as a panel at the side, and two people who share their work through Git.
//   npm run flow, or: node build.mjs --dev && node dev/flow-windows.mjs [--dist <folder>] [--shots <folder>] [--keep] [--go-on]
import { execFileSync } from 'node:child_process';
import { cpSync, existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { answer } from './fake-agent.mjs';
import { COMMAND } from './hands.mjs';
import { begin, check, files, json, LOCK, same, table } from './walk.mjs';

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

await w.step('one page asks and everything is put in order: the other one sees it, each takes back only what it asked for itself', async () => {
  const [cup, kettle] = ['Cốc', 'Ấm nước'].map((name) => first(name).id);
  /** The files come to rest, so the pages do not save against each other, and both show what is in them. */
  const places = async (when) => {
    const rests = async () => { const was = JSON.stringify(w.places(slug)); await page.sleep(900); return JSON.stringify(w.places(slug)) === was; };
    await w.until(rests, `files that come to rest ${when}`);
    // One that was given up keeps its place in the file.
    const shown = (await page.tiles()).map(({ id }) => id);
    for (const one of [page, second]) await w.lieAt(one, slug, Object.fromEntries(Object.entries(w.places(slug)).filter(([id]) => shown.includes(id))), when);
  };
  const before = w.places(slug);
  const ask = async (one, id, wish) => {
    await one.choose(id);
    await one.key('r');
    await one.shown('.prompt[data-open]');
    await one.type(wish);
    await one.key('Enter');
    await one.shown('.tile.waiting');
  };
  await ask(page, cup, 'thêm quai');
  await w.becomes(async () => (await second.inState('waiting')).length, 2, 'waiting frames on the second page');
  await places('after the first page asked');
  check(!(await second.texts('.notice')).join().includes('tự xếp'), 'the second page offers to put back what it has not moved');
  await ask(second, kettle, 'thêm nắp');
  await w.becomes(async () => (await page.inState('waiting')).length, 4, 'waiting frames on the first page');
  await places('after the second page asked');

  const alone = async (one) => { await one.click(...await one.bare()); await one.key('z', { mods: COMMAND }); };
  await alone(page);
  await w.becomes(async () => (await second.inState('waiting')).length, 2, 'waiting frames after the first page has taken back its request');
  await alone(second);
  await w.becomes(async () => (await page.inState('waiting')).length, 0, 'waiting frames after the second page has done so as well');
  await places('after both');
  same(Object.keys(before).filter((id) => !w.places(slug)[id]), [], 'pictures without a place');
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
  const { shots } = await w.until(() => w.request(slug, 4), 'the request on the disk');
  same(shots.map(({ from }) => from), [kettle, kettle], 'what the new pictures come from');
  await fits('.notice');
});

await w.step('two people with a copy each ask at the same time, and Git joins their work: both see the same order', async () => {
  const [ours, theirs] = ['an', 'binh'].map((name) => join(w.work, name));
  const env = { ...process.env, GIT_CONFIG_GLOBAL: join(w.work, 'no-settings'), GIT_CONFIG_NOSYSTEM: '1' };
  const git = (folder, ...words) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.test', ...words], { cwd: folder, encoding: 'utf8', env, stdio: 'pipe' });
  const commit = (folder) => { git(folder, 'add', '-A', 'asset-board'); git(folder, 'commit', '-q', '-m', 'board'); };
  git(w.work, 'init', '-q', '--bare', '-b', 'main', 'chung.git');
  git(w.work, 'clone', '-q', 'chung.git', 'an');
  // Without the lock of the server that has the folder open.
  cpSync(w.home(), join(ours, 'asset-board'), { recursive: true, filter: (path) => !path.endsWith(LOCK) });
  commit(ours);
  git(ours, 'push', '-q', 'origin', 'HEAD:main');
  git(w.work, 'clone', '-q', '-b', 'main', 'chung.git', 'binh');

  const layout = (folder) => readFileSync(join(folder, 'asset-board/boards', slug, 'layout.json'), 'utf8');
  const people = [];
  /** Frames that wait already, two for each of them, and whether something is covered. */
  const wanted = [(await looker.inState('waiting')).length + 4, false];
  for (const [folder, name] of [[ours, 'Cốc'], [theirs, 'Nồi']]) {
    const one = await w.open(await w.serve({ project: folder }));
    await w.becomes(one.loaded, 8, 'pictures on the canvas of a copy');
    await one.choose(first(name).id);
    await one.key('r');
    await one.shown('.prompt[data-open]');
    await one.type('viền vàng');
    await one.key('Enter');
    await one.shown('.tile.waiting');
    await one.sleep(900);
    commit(folder);
    people.push(one);
  }
  const [an, binh] = people;
  git(ours, 'push', '-q', 'origin', 'HEAD:main');
  let stopped = false;
  try { git(theirs, 'pull', '-q', '--no-rebase', '--no-edit', 'origin', 'main'); } catch { stopped = true; }
  check(stopped, 'Git has joined two orders by itself');
  const lies = async (one) => {
    const tiles = await one.tiles();
    const covers = tiles.some((a, n) => tiles.slice(n + 1).some((b) => a.box.x < b.box.x + b.box.w && b.box.x < a.box.x + a.box.w && a.box.y < b.box.y + b.box.h && b.box.y < a.box.y + a.box.h));
    return [tiles.filter(({ state }) => state === 'waiting').length, covers];
  };
  await binh.click(...await binh.bare());
  await binh.key('f');
  await w.becomes(() => lies(binh), wanted, 'frames of both on the canvas of the one who joined them, and whether something is covered');
  await w.until(() => !/<<<<<<<|isMixed/.test(layout(theirs)), 'a clean file');
  commit(theirs);
  git(theirs, 'push', '-q', 'origin', 'HEAD:main');
  git(ours, 'pull', '-q', '--no-rebase', '--no-edit', 'origin', 'main');
  await an.click(...await an.bare());
  await an.key('f');
  await w.becomes(() => lies(an), wanted, 'the same on the canvas of the other one');
  await an.sleep(900);
  same(layout(ours), layout(theirs), 'the places on both machines');
  same([ours, theirs].map((folder) => git(folder, 'status', '--porcelain')), ['', ''], 'what is still to commit');
});

await w.end();
