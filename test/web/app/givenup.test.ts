/** Asking again and thinking better of it meanwhile: whoever gave up has read what came of it, and hears nothing more. */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import type { Report, Shot } from '../../../src/shared/types.ts';
import { ApiError } from '../../../src/web/app/api.ts';
import { remember } from '../../../src/web/app/prefs.ts';
import { listening } from '../../../src/web/app/telling.ts';
import { deskOn } from './desk.ts';
import { bring, item, page, painter, request, settle, shot, world } from './fake.ts';

beforeEach(() => { mock.timers.enable({ apis: ['setTimeout'] }); });
afterEach(() => { mock.timers.reset(); });

const FAILED: Partial<Shot> = { state: 'failed', reason: 'Hết lượt' };
const STOPPED = 'Đã bỏ chờ 1 ảnh.';
/** A board with a picture that failed, drawn by ChatGPT, to whose account the person has agreed. */
async function board(shots: Shot[] = [shot('R001-s01', ['i1'], FAILED)], more: ReturnType<typeof request>[] = []) {
  const disk = world([{ slug: 'a', items: [item('i1'), item('i2')], requests: [request('R001', shots, { by: 'chatgpt', format: 3 }), ...more], board: { variants: 1 } }]);
  disk.painter = painter();
  const at = await deskOn(disk);
  remember('agreed', `${disk.painter.pays} ${disk.painter.who}`);
  /** The first call that begins like this waits, until it is let go. */
  const hold = (what: string) => {
    let [go, isHeld] = [(_error?: Error) => {}, false];
    disk.before = (call) => (!isHeld && call.startsWith(what) ? new Promise<void>((done, fail) => { isHeld = true; go = (error) => (error ? fail(error) : done()); }) : undefined);
    return { isHeld: () => isHeld, go: (error?: Error) => go(error) };
  };
  const drew = () => disk.log.filter((call) => call.startsWith('draw')).map((call) => call.split(' ')[2]);
  const red = () => at.store.get().notices.filter(({ kind }) => kind === 'error').map(({ text }) => text);
  return { ...at, disk, hold, drew, red };
}

test('given up at any moment while it is asked for again: nothing red, nothing is handed over', async () => {
  const over = new ApiError(500, 'Ổ đĩa đã đầy.');
  for (const [what, error, says] of [
    ['painter', undefined, 'while the account is looked at'], ['painter', over, 'and that fails'], ['inbox', undefined, 'while the inbox is looked at'],
    ['project', undefined, 'while the project is read'], ['saveRequest', undefined, 'while the request is written'], ['draw', over, 'while it is handed over, which fails'],
  ] as const) {
    const at = await board();
    const held = at.hold(what);
    const asking = at.act.askAgain(['R001']);
    await settle();
    assert.ok(held.isHeld(), `${says}: ${at.disk.log.join()}`);
    at.store.stopRequest('R001');
    held.go(error);
    await asking;
    await settle();
    await at.store.flush();
    assert.deepEqual(at.red(), [], says);
    assert.deepEqual([at.said(), at.shots().map((one) => one.split(':')[0])], [[`${STOPPED} [undo]`], ['cancelled']], says);
    assert.deepEqual(at.drew(), what === 'draw' ? ['R001'] : [], says);
  }
});

test('whoever makes this app hears that it was given up, and of no error', async () => {
  const { disk, hold } = await board();
  disk.reports = { machine: 'KQZTB', isOn: true };
  const rows: Report[] = [];
  const { store } = page(disk);
  const heard = listening(store, async (list) => { rows.push(...list); }, { onBug() {} }, undefined, { soon: 0, typed: 0, sentence: 0 });
  await heard.start();
  const held = hold('inbox');
  const asking = heard.resumeRequests(['R001']);
  await settle();
  assert.ok(held.isHeld());
  heard.stopRequest('R001');
  held.go();
  assert.equal(await asking, '');
  for (let n = 0; n < 5; n++) { mock.timers.tick(10); await settle(); }
  assert.deepEqual(rows.filter(({ what }) => !['Mở app', 'Nối với ChatGPT'].includes(what)).map(({ kind, what }) => [kind, what]), [['decision', 'Bỏ chờ ảnh']]);
});

test('the same for a request that was just made, with its undo', async () => {
  const at = await board([shot('R001-s01', ['i1'], { state: 'done' })]);
  const held = at.hold('draw');
  const asking = at.act.ask({ kind: 'items', items: ['i2'] });
  await settle();
  assert.ok(held.isHeld());
  at.store.undo();
  held.go(new ApiError(500, 'Asset Board gặp lỗi.'));
  await asking;
  assert.deepEqual(at.said(), ['Đã bỏ các ảnh vừa nhờ ChatGPT vẽ.']);
  // Nobody has given up on this one.
  at.disk.before = (call) => { if (call.startsWith('draw')) throw new ApiError(500, 'Asset Board gặp lỗi.'); };
  await at.act.ask({ kind: 'items', items: ['i2'] });
  assert.deepEqual(at.red(), ['Asset Board gặp lỗi.']);
});

test('one of several is given up: the others go on. One comes and the rest is given up: quiet', async () => {
  const at = await board(undefined, [request('R002', [shot('R002-s01', ['i2'], FAILED)], { by: 'chatgpt', format: 3 })]);
  let held = at.hold('inbox');
  let asking = at.act.askAgain(['R001', 'R002']);
  await settle();
  at.store.stopRequest('R001');
  held.go();
  await asking;
  assert.deepEqual([at.red(), at.drew(), at.shots().map((one) => one.split(':')[0])], [[], ['R002'], ['cancelled', 'waiting']]);

  const two = await board([shot('R001-s01', ['i1'], FAILED), shot('R001-s02', ['i2'], FAILED)]);
  held = two.hold('saveRequest');
  asking = two.act.askAgain(['R001']);
  await settle();
  held.go();
  two.disk.before = (call) => (call.startsWith('draw') ? new Promise((_, fail) => { setImmediate(() => { two.store.stopRequest('R001'); fail(new ApiError(500, 'Asset Board gặp lỗi.')); }); }) : undefined);
  await bring(two.disk, 'R001-s01.png', 'x');
  await asking;
  assert.deepEqual([two.red(), two.shots()], [[], ['done', 'cancelled']]);
});

test('a button that was over long before still says so, and pictures that all came just then are no giving up', async () => {
  const old = await board();
  old.store.stopRequest('R001');
  await old.act.askAgain(['R001']);
  assert.deepEqual(old.red(), ['Yêu cầu này không còn chờ ảnh nào. Hãy tạo yêu cầu mới.']);
  const at = await board();
  const held = at.hold('inbox');
  const asking = at.act.askAgain(['R001']);
  await settle();
  at.disk.drop('a', 'R001-s01.png', 'x');
  held.go();
  await asking;
  assert.deepEqual([at.shots(), at.red(), at.drew()], [['done'], ['Yêu cầu này không còn chờ ảnh nào. Hãy tạo yêu cầu mới.'], []]);
});

test('what the disk does not take is still told as long as somebody waits for it', async () => {
  const at = await board();
  at.disk.before = (call) => { if (call.startsWith('draw')) throw new ApiError(500, 'Asset Board gặp lỗi.'); };
  await at.act.askAgain(['R001']);
  assert.deepEqual([at.red(), at.shots()], [['Asset Board gặp lỗi.'], ['waiting']]);
});
