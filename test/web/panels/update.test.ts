/** A new version of the app, in a real browser: the button that says so and nothing more, the window for each state, and what a press asks the server for. */
import assert from 'node:assert/strict';
import type { Update } from '../../../src/shared/types.ts';
import { click } from '../page.ts';
import { act, js, open, page, press, see, words } from './page.ts';

const BUTTON = '.update-button';
const WINDOW = 'dialog.update';
const button = () => js<[words: string, title: string, label: string] | null>(`(() => { const one = document.querySelector('${BUTTON}'); return one.checkVisibility() ? [one.textContent, one.title, one.getAttribute('aria-label')] : null; })()`);
const isOpen = () => js<boolean>(`document.querySelector('${WINDOW}') !== null`);
const text = async () => (await words(WINDOW)).join();
const title = async () => (await words(`${WINDOW} .title`)).join();
const buttons = () => words(`${WINDOW} .connect-ways button`);
const steps = () => js<string[]>('disk.steps');
/** What the server says from now on. */
const be = (patch: Partial<Update>) => js(`disk.update = { ...disk.update, ...${JSON.stringify(patch)} }; disk.emit({ type: 'update', update: structuredClone(disk.update) }); await new Promise((done) => setTimeout(done)); 0`);
/** The buttons hear nothing at first. */
const ripe = () => see(`[...document.querySelectorAll('${WINDOW} .btn')].every((one) => !one.disabled)`, 'the buttons');
const enter = async () => { await click(BUTTON); await see(`document.querySelector('${WINDOW}')?.open`, 'the window'); };

act('there is no button without news, and in a browser no word about versions at all', async () => {
  for (const query of ['', 'update=none', 'update=looking']) {
    await open(query);
    assert.equal(await button(), null, query);
    await js(`document.querySelector('.help-button').click()`);
    assert.equal(await js(`document.querySelector('.help-update') !== null`), query !== '', query);
  }
  // Where the makers are told of what is decided the same part of the window is there, and still nothing about versions.
  await open('reports=on');
  await js(`document.querySelector('.help-button').click()`);
  assert.deepEqual(await words('.help-more button'), ['Dữ liệu gửi về nhóm làm app…']);
});

act('the button says how it is, and the window never opens by itself', async () => {
  await open('update=there');
  const why = 'Chưa nối được tới nơi phát hành. Kiểm tra mạng rồi thử lại.';
  const states: [Partial<Update>, string, string][] = [
    [{ state: 'there' }, 'Có bản mới', 'Có bản Asset Board 0.6.0, bấm để xem'], [{ state: 'getting', done: 45 }, 'Đang tải 45%', 'Đang tải bản 0.6.0, 45%'],
    [{ state: 'ready', done: null }, 'Cài bản mới', 'Đã tải xong bản 0.6.0, bấm để cài'], [{ state: 'installing' }, 'Đang cài', 'Đang cài bản 0.6.0'],
    [{ state: 'none', next: null, trouble: why }, 'Chưa cập nhật được', why], [{ state: 'looking' }, 'Chưa cập nhật được', why],
  ];
  for (const [patch, short, long] of states) { await be(patch); assert.deepEqual(await button(), [short, long, long]); }
  await be({ state: 'none', trouble: null });
  assert.equal(await button(), null);
  assert.deepEqual([await isOpen(), await steps()], [false, []]);
});

act('the way from the news to the restart, in one window that stays: what it says, what its buttons ask for', async () => {
  await open('update=there');
  await enter();
  assert.equal(await title(), 'Có Asset Board 0.6.0');
  assert.match(await text(), /^Có Asset Board 0\.6\.0 Bạn đang dùng bản 0\.5\.0\. Board và ảnh giữ nguyên khi lên bản mới\. Có gì mới Bản 0\.6\.0 Kéo một ảnh.*Bản 0\.5\.1 Sửa lỗi.* Tải xong bạn mới chọn lúc cài, nên cứ làm tiếp trong lúc đợi\. Tải bản mới \(91 MB\) Để sau$/);
  await ripe();
  await press('Tải bản mới (91 MB)', WINDOW);
  await be({ state: 'getting', done: 45 });
  assert.match(await text(), /^Đang tải Asset Board 0\.6\.0 45% của 91 MB Đóng cửa sổ này rồi làm tiếp cũng được, việc tải vẫn chạy\. Đóng$/);
  assert.equal(await js(`document.querySelector('${WINDOW} progress').value`), 45);
  await be({ state: 'ready', done: null });
  assert.match(await text(), /^Đã tải xong Asset Board 0\.6\.0 Asset Board sẽ lưu mọi thứ, đóng lại, thay bản mới rồi tự mở đúng thư mục này\. Mất chưa tới một phút\. macOS có thể hỏi lại quyền vào thư mục, khi đó bấm Cho phép \(Allow\)\. Cài và mở lại Để sau$/);
  await ripe();
  await press('Cài và mở lại', WINDOW);
  await be({ state: 'installing' });
  assert.match(await text(), /^Đang cài Asset Board 0\.6\.0 Asset Board sắp đóng rồi tự mở lại\. Đừng tắt máy\.$/);
  assert.deepEqual([await buttons(), await steps()], [[], ['get', 'install']]);
  assert.equal(await js(`document.querySelector('${WINDOW} .spin').checkVisibility()`), true);
  // The person went back when they were asked.
  await be({ state: 'ready' });
  assert.deepEqual(await buttons(), ['Cài và mở lại', 'Để sau']);
  await ripe();
  await press('Để sau', WINDOW);
  assert.deepEqual([await isOpen(), await button()], [false, ['Cài bản mới', 'Đã tải xong bản 0.6.0, bấm để cài', 'Đã tải xong bản 0.6.0, bấm để cài']]);
});

act('what went wrong stands above the buttons, which are to try again and the page with the files', async () => {
  await open('update=there');
  await enter();
  const why = 'Đang tải thì mất kết nối. Kiểm tra mạng rồi tải lại.';
  await be({ trouble: why });
  assert.deepEqual([await buttons(), await words(`${WINDOW} .bad-text`)], [['Tải lại', 'Mở trang tải về'], [why]]);
  await be({ state: 'ready', trouble: 'Chưa chuẩn bị được bản mới.' });
  assert.deepEqual([await buttons(), await words(`${WINDOW} .bad-text`)], [['Cài lại', 'Mở trang tải về'], ['Chưa chuẩn bị được bản mới.']]);
  await be({ state: 'none', next: null, trouble: 'Chưa nối được.' });
  assert.deepEqual([await title(), await buttons()], ['Chưa xem được có bản mới không', ['Thử lại', 'Mở trang tải về']]);
  await be({ trouble: 'Lần cài bản 0.6.0 vừa rồi chưa xong.', isUndone: true });
  assert.deepEqual([await title(), await buttons()], ['Chưa cài xong bản mới', ['Thử lại', 'Mở trang tải về']]);
  await ripe();
  await press('Mở trang tải về', WINDOW);
  await ripe();
  await press('Thử lại', WINDOW);
  assert.deepEqual(await steps(), ['page', 'look']);
  // A server that is gone.
  await js(`disk.before = (call) => { if (call.startsWith('update')) throw new Error('Không kết nối được với Asset Board.'); }`);
  await ripe();
  await press('Thử lại', WINDOW);
  await see(`document.querySelector('${WINDOW} [role=alert]').textContent.startsWith('Không kết nối được')`, 'why');
});

act('a copy that cannot be replaced has only the page with the files, and that is no error', async () => {
  await open('update=there');
  await enter();
  const why = 'Bản mới cần macOS 14 trở lên. Máy này vẫn dùng tiếp bản đang có được.';
  await be({ isByHand: true, trouble: why });
  assert.deepEqual([await buttons(), await words(`${WINDOW} .bad-text`)], [['Mở trang tải về', 'Để sau'], []]);
  assert.match(await text(), new RegExp(why.replaceAll('.', '\\.')));
  assert.doesNotMatch(await text(), /Tải xong bạn mới chọn/);
});

act('what the person has to know before the app closes: words that are not sent, another place, and the window of Windows', async () => {
  const typed = /Chữ đang gõ dở trong khung mô tả sẽ mất, hãy gửi hoặc chép lại trước\./;
  const moves = /Bản mới sẽ nằm trong thư mục Applications\. Từ lần sau hãy mở Asset Board ở đó\./;
  await open('update=ready');
  await enter();
  assert.doesNotMatch(await text(), typed);
  assert.doesNotMatch(await text(), moves);
  await be({ isMoving: true });
  assert.match(await text(), moves);
  await be({ system: 'windows', isMoving: false });
  assert.match(await text(), /rồi đóng lại\. Cửa sổ “Đang cài Asset Board” hiện ra khoảng một phút, xong thì Asset Board tự mở đúng thư mục này\. Cài và mở lại/);
  await page.key('Escape');
  await js(`desk.prompt.open('gấu bông đeo nơ')`);
  await js(`(await import('/web/panels/update.js')).openUpdate(desk); 0`);
  assert.match(await text(), typed);
});

act('a button that has just come does not take a press, for it was meant for the one before it', async () => {
  await open('update=getting');
  await enter();
  await ripe();
  await be({ state: 'ready', done: null });
  const [x, y] = await js<[number, number]>(`(() => { const r = document.querySelector('${WINDOW} .main').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  await page.click(x, y);
  assert.deepEqual(await steps(), []);
  await ripe();
  await page.click(x, y);
  assert.deepEqual(await steps(), ['install']);
});

act('percents that come in do not take away where somebody has read to, nor the keyboard', async () => {
  await open('update=there');
  await enter();
  const has = () => js<string>('document.activeElement.id || document.activeElement.textContent');
  assert.equal(await has(), 'update-title');
  await ripe();
  await page.key('Tab');
  await page.key('Tab');
  await page.key('Tab');
  assert.match(await has(), /^Tải bản mới/);
  await page.key('Enter');
  await be({ state: 'getting', done: 1 });
  assert.equal(await has(), 'update-title');
  await ripe();
  await js(`document.querySelector('${WINDOW} .connect-ways button').focus()`);
  await be({ done: 2 });
  assert.deepEqual([await has(), await steps()], ['Đóng', ['get']]);
});

act('"Kiểm tra bản mới…" in the window with the keys looks anew, and shows at once what is known already', async () => {
  await open('update=none');
  const ask = async () => { await js(`document.querySelector('.help-button').click()`); await press('Kiểm tra bản mới…', 'dialog.help'); await see(`document.querySelector('${WINDOW}')?.open`, 'the window'); };
  await ask();
  assert.deepEqual([await title(), await steps()], ['Đang xem có bản mới không', ['look']], 'not that it is the newest, before anybody has answered');
  await be({ state: 'looking' });
  assert.equal(await title(), 'Đang xem có bản mới không');
  await be({ state: 'none' });
  assert.match(await text(), /^Bạn đang dùng bản mới nhất Asset Board 0\.5\.0\. Đóng$/);
  await page.key('Escape');
  await open('update=ready');
  await ask();
  assert.deepEqual([await title(), await steps()], ['Đã tải xong Asset Board 0.6.0', []]);
  // Without a board there is no bar, and the menu of the app goes the same way.
  await open('board=none&update=none');
  await js(`document.querySelector('.help-button').click(); document.querySelector('.help-update').click()`);
  assert.equal(await isOpen(), true);
});

act('the notes are words and never a part of the page, and long ones leave the buttons where they can be reached', async () => {
  await open('update=there', 560, 420);
  const lines = Array.from({ length: 12 }, (_, n) => `<b>${n}</b> <img src=x onerror="window.hacked = 1"> ${'chữ '.repeat(40)}`);
  await be({ next: { version: '0.6.0', size: 1, news: [{ version: '0.6.0', lines }] } });
  await enter();
  assert.deepEqual(await js(`[document.querySelectorAll('${WINDOW} :is(b, img)').length, window.hacked ?? null, document.querySelectorAll('${WINDOW} li').length]`), [0, null, 12]);
  assert.ok((await text()).includes('<b>0</b>'));
  assert.doesNotMatch(await text(), /Bản 0\.6\.0 </, 'one version needs no number of its own');
  assert.ok(await js(`(() => { const r = document.querySelector('${WINDOW} .main').getBoundingClientRect(); return r.top > 0 && r.bottom <= innerHeight && document.elementFromPoint(r.x + 5, r.y + 5)?.matches('.main'); })()`), 'the button is on the screen');
});

act('in a small window the button is an icon, and it pushes nothing out', async () => {
  for (const [width, dark] of [[560, ''], [560, '&theme=dark'], [470, ''], [400, '']] as const) {
    await open(`update=getting${dark}`, width, 420);
    assert.deepEqual([(await words('.update-words')).length, (await button())![1]], [0, 'Đang tải bản 0.6.0, 45%'], String(width));
    const inside = await js<boolean[]>(`[...document.querySelectorAll('.top .icon-btn')].filter((one) => one.checkVisibility()).map((one) => { const r = one.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && one.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); })`);
    assert.ok(inside.every(Boolean), `${width}: ${inside}`);
    assert.equal(await js(`document.querySelector('.top .badge').checkVisibility()`), true);
  }
});
