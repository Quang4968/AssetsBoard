/** The window that ties the board to ChatGPT, in a real browser: one step at a time, and nothing is made before the person has agreed. */
import assert from 'node:assert/strict';
import { act, js, open, page, press, see, words } from './page.ts';

const title = async () => (await words('dialog.connect .title')).join();
const text = async () => (await words('dialog.connect')).join();
const isOpen = () => js<boolean>(`document.querySelector('dialog.connect') !== null`);
/** Something about ChatGPT is another now, and the page is told. */
const be = (patch: object) => js(`{ disk.painter = { ...disk.painter, ...${JSON.stringify(patch)} }; disk.emit({ type: 'painter', painter: disk.painter }); }`);
const asks = () => js(`{ window.asking = desk.act.ask({ kind: 'new', text: 'gấu bông' }); 0 }`);
const requests = () => js<number>(`disk.boards.get('do-choi').requests.size`);
const drawn = () => js<string[]>(`disk.log.filter((call) => call.startsWith('draw')).map((call) => call.split(' ').at(-1))`);
const begin = async (state: string, patch = {}) => {
  await open(`board=empty&painter=${state}`);
  await js(`disk.painter = { ...disk.painter, ...${JSON.stringify(patch)} }`);
  await asks();
  await see(`document.querySelector('dialog.connect')?.open`, 'the window');
};

act('each state asks for one thing, and what is opened for it is up to the server', async () => {
  await begin('missing', { account: null, plan: null });
  assert.equal(await title(), 'Cần app ChatGPT để vẽ');
  assert.doesNotMatch(await text(), /huấn luyện/, 'nobody knows yet what kind of account it will be');
  await press('Tải app ChatGPT', 'dialog');
  await be({ state: 'out' });
  assert.equal(await title(), 'ChatGPT chưa đăng nhập');
  await press('Đăng nhập ChatGPT', 'dialog');
  await see(`document.querySelector('dialog.connect .title').textContent === 'Đang chờ bạn đăng nhập'`, 'the next step');
  assert.deepEqual(await js(`disk.log.filter((call) => ['getApp', 'signIn'].includes(call))`), ['getApp', 'signIn']);
  for (const [state, says] of [['old', 'chưa vẽ giúp được'], ['offline', 'Chưa nối được'], ['free', 'Gói miễn phí'], ['spent', 'đã hết lượt'], ['capped', 'Tài khoản công ty']] as const) {
    await be({ state });
    assert.match(await title(), new RegExp(says));
  }
  assert.deepEqual([await requests(), await drawn()], [0, []]);
});

act('signed in it does not go on by itself: the person sees whose account that is and what it costs', async () => {
  await begin('signing', { account: null, plan: null });
  await be({ state: 'ready', account: 'lan@example.test', plan: 'plus' });
  assert.equal(await title(), 'Đã nối với ChatGPT');
  assert.match(await text(), /Tài khoản lan@example\.test, gói Plus\. Đã dùng 21% lượt.*huấn luyện AI/);
  assert.equal(await requests(), 0);
  await press('Vẽ bằng tài khoản này', 'dialog');
  assert.equal(await js('await asking'), true);
  assert.deepEqual([await isOpen(), await requests(), await drawn()], [false, 1, ['plan']]);
  await js(`desk.act.ask({ kind: 'new', text: 'voi' })`);
  await see(`disk.log.filter((call) => call.startsWith('draw')).length === 2`, 'the next one, without a question');
});

act('another account, or another price, is agreed to anew', async () => {
  await begin('ready');
  await press('Vẽ bằng tài khoản này', 'dialog');
  await js('await asking');
  await be({ account: 'moi@example.test' });
  await asks();
  await see(`document.querySelector('dialog.connect')?.open`, 'the window for the other account');
  assert.match(await text(), /moi@example\.test/);
  await press('Vẽ bằng tài khoản này', 'dialog');
  await js('await asking');
  await be({ pays: 'credits', used: 100 });
  await asks();
  await see(`document.querySelector('dialog.connect .title')?.textContent === 'Đã hết lượt trong gói'`, 'the window for the other price');
  assert.match(await text(), /Vẽ tiếp sẽ trừ vào credit đã mua của tài khoản moi@example\.test/);
  await press('Vẽ bằng credit', 'dialog');
  await js('await asking');
  await be({ pays: 'api', account: null, plan: null, used: null });
  await asks();
  await see(`document.querySelector('dialog.connect')?.innerText.includes('tính tiền theo giá API')`, 'the window for a key');
  await press('Vẽ, trả tiền theo ảnh', 'dialog');
  await js('await asking');
  assert.deepEqual(await drawn(), ['plan', 'plan', 'credits', 'api']);
});

act('put away nothing is made and the words stay; the other way out goes to iVisual', async () => {
  await open('board=empty&painter=out');
  await page.click('.prompt-line');
  await page.type('gấu bông');
  await press('Vẽ bằng ChatGPT', '.prompt');
  await see(`document.querySelector('dialog.connect')?.open`, 'the window');
  await page.key('Escape');
  await see(`!document.querySelector('dialog.connect')`, 'the window is gone');
  assert.deepEqual([await requests(), await js(`document.getElementById('prompt-text').value`), await js(`desk.prompt.isOpen()`)], [0, 'gấu bông', true]);
  await press('Vẽ bằng ChatGPT', '.prompt');
  await press('Dùng iVisual', 'dialog');
  await see('window.copied.length === 1', 'a line for the chat');
  assert.deepEqual([await requests(), await drawn(), await js('store.get().view.artist')], [1, [], 'chat']);
});

act('the account can be looked at without asking for anything', async () => {
  await open('board=empty&painter=ready');
  await page.click('.prompt-line');
  await press('Người vẽ: ChatGPT', '.prompt');
  await press('Tài khoản ChatGPT…', '.menu');
  await see(`document.querySelector('dialog.connect')?.open`, 'the window');
  assert.deepEqual(await js(`[...document.querySelectorAll('dialog.connect button')].filter((one) => one.checkVisibility()).map((one) => one.innerText || one.title)`), ['Đóng (Esc)']);
  await be({ state: 'out' });
  assert.equal(await title(), 'ChatGPT chưa đăng nhập', 'and signed in from there');
  await page.key('Escape');
  assert.equal(await requests(), 0);
});

act('where the server does not know ChatGPT nothing speaks of it', async () => {
  await open('');
  await js('desk.prompt.many()');
  assert.doesNotMatch(await js<string>('document.body.innerText'), /ChatGPT|Người vẽ/);
  assert.equal(await js(`document.querySelector('.prompt-go').textContent`), 'Chép yêu cầu');
});

act('a red frame counts what a press brings, and gives its words back', async () => {
  await open('painter=ready');
  await js(`{ const it = disk.boards.get('do-choi').requests.get('R002kqvm'); it.request = { ...it.request, by: 'chatgpt', format: 3 }; disk.emit({ type: 'changed', slug: 'do-choi' }); }`);
  const label = () => js<string>(`document.querySelector('.tile.failed .btn')?.textContent`);
  await see(`store.get().open.requests[0].by === 'chatgpt'`, 'the request of ChatGPT');
  await be({ drawing: ['R002kqvm-s01.png'] });
  await see(`document.querySelector('.tile.failed .btn')?.textContent === 'Thử lại 2 ảnh'`, 'only those that failed');
  await be({ drawing: [] });
  await see(`document.querySelector('.tile.failed .btn')?.textContent === 'Thử lại 4 ảnh'`, 'nobody draws the others either');
  assert.equal(await label(), 'Thử lại 4 ảnh');
  await js(`store.setView({ chosen: [document.querySelector('.tile.failed').dataset.id] }); desk.canvas.focus()`);
  await page.key('l');
  await see('desk.prompt.isOpen()', 'the box');
  assert.equal(await js(`document.getElementById('prompt-text').value`), 'Đồng hồ quả quýt, đồng, dây xích');
});
