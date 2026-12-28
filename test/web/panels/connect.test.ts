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
  assert.match(await text(), /Tài khoản lan@example\.test, gói Plus\. Đã dùng 21% lượt.*Tên món, mô tả, quy tắc và ảnh mẫu của bộ phong cách, ảnh cần vẽ lại, ảnh nhắc bằng @, vài ảnh trong kho kèm tên file và khuôn chung được gửi tới ChatGPT.*huấn luyện AI/);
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
  await be({ account: 'moi@example.test', who: 'moi@example.test plus -' });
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
  await be({ pays: 'api', account: null, plan: null, who: 'apiKey x', used: null });
  await asks();
  await see(`document.querySelector('dialog.connect')?.innerText.includes('tính tiền theo giá API')`, 'the window for a key');
  await press('Vẽ, trả tiền theo ảnh', 'dialog');
  await js('await asking');
  assert.deepEqual(await drawn(), ['plan', 'plan', 'credits', 'api']);
});

act('the same address with another plan or another company is asked for anew, and named', async () => {
  await begin('ready', { plan: 'business', company: 'Tidy', who: 'lan@example.test business Tidy' });
  assert.match(await text(), /Tài khoản lan@example\.test, gói Business của Tidy\./);
  assert.doesNotMatch(await text(), /huấn luyện/);
  await press('Vẽ bằng tài khoản này', 'dialog');
  await js('await asking');
  await be({ plan: 'plus', company: null, who: 'lan@example.test plus -' });
  await asks();
  await see(`document.querySelector('dialog.connect')?.innerText.includes('gói Plus')`, 'the window for the account of their own');
  assert.match(await text(), /huấn luyện AI/);
  await be({ plan: 'unknown' });
  assert.match(await text(), /Tài khoản lan@example\.test\..*Với gói cá nhân, OpenAI có thể dùng chúng để huấn luyện AI/, 'a plan that is newer than this program may be one of their own');
  await be({ plan: 'plus', pays: 'unknown', used: null });
  assert.match(await text(), /chưa nói còn bao nhiêu lượt.*hỏi bạn trước khi dùng tới credit/);
  await press('Vẽ bằng tài khoản này', 'dialog');
  await js('await asking');
  assert.deepEqual(await drawn(), ['plan', 'unknown']);
});

act('what somebody types when the window comes agrees to nothing', async () => {
  await begin('ready');
  await press('Vẽ bằng tài khoản này', 'dialog');
  await js('await asking');
  await be({ pays: 'credits', used: 100 });
  await js(`desk.prompt.open(''); disk.before = (call) => (call === 'painter' ? new Promise((done) => setTimeout(done, 200)) : undefined); store.lookAtPainter()`);
  await page.click('#prompt-text');
  await page.type('gấu bông');
  await page.key('Enter');
  // They go on with the next one, and the window comes in the middle of it.
  for (const sign of 'voi con đi học về nhà') { await page.type(sign); await js('await new Promise((done) => setTimeout(done, 30))'); }
  await see(`document.querySelector('dialog.connect')?.open`, 'the window');
  for (let n = 0; n < 4; n++) { await page.key(' '); await page.key('Enter'); }
  assert.deepEqual([await isOpen(), await title(), await drawn()], [true, 'Đã hết lượt trong gói', ['plan']]);
  assert.equal(await js('document.activeElement.id'), 'connect-title');
  await press('Vẽ bằng credit', 'dialog');
  await see(`disk.log.some((call) => call.endsWith('credits'))`, 'and a press that is meant does');
});

act('whoever went to iVisual comes back to ChatGPT with one press', async () => {
  await begin('ready');
  await press('Vẽ bằng tài khoản này', 'dialog');
  await js('await asking');
  await js(`desk.prompt.open('')`);
  for (const [from, line, to] of [['ChatGPT', 'iVisual, chép rồi dán vào chat', 'chat'], ['iVisual', 'ChatGPT trên máy này', 'chatgpt']] as const) {
    await press(`Người vẽ: ${from}`, '.prompt');
    await press(line, '.menu');
    await see(`store.get().view.artist === '${to}'`, `${to} draws`);
  }
  assert.equal(await isOpen(), false);
});

act('two presses open one window, and the second half of a double click does not shut it', async () => {
  await open('board=empty&painter=out');
  await js(`{ window.one = desk.act.ask({ kind: 'new', text: 'gấu' }); window.two = desk.act.askAgain(['R001']); 0 }`);
  await see(`document.querySelector('dialog.connect')?.open`, 'the window');
  await page.click(5, 5);
  assert.deepEqual([await js(`document.querySelectorAll('dialog.connect').length`), await isOpen()], [1, true]);
  await js('await new Promise((done) => setTimeout(done, 700))');
  await page.click(5, 5);
  await see(`!document.querySelector('dialog.connect')`, 'a click beside it puts it away');
  assert.equal(await js('await one'), false);
  await js('await two');
  assert.equal(await isOpen(), false, 'one answer for both');
});

act('when the person comes back from the app the window looks at once, also while the page to sign in is open', async () => {
  await begin('ready');
  const looks = () => js<number>(`disk.log.filter((call) => call === 'painter').length`);
  for (const state of ['ready', 'signing']) {
    await be({ state });
    const before = await looks();
    await js(`dispatchEvent(new Event('focus'))`);
    await see(`disk.log.filter((call) => call === 'painter').length > ${before}`, `a look while it is ${state}`);
  }
});

act('whoever has just got the app has to press nothing: the window finds out by itself', async () => {
  await begin('missing', { account: null, plan: null, who: null });
  // The server tells nobody: it does not know before it is asked.
  await js(`disk.painter = { ...disk.painter, state: 'ready', account: 'lan@example.test', plan: 'plus', who: 'lan@example.test plus -' }`);
  await see(`document.querySelector('dialog.connect .title').textContent === 'Đã nối với ChatGPT'`, 'the account', 8000);
});

act('why the page to sign in did not open stays to be read', async () => {
  await begin('out');
  await js(`disk.before = (call) => { if (call === 'signIn') throw new Error('Chưa mở được trang đăng nhập.'); }`);
  await press('Đăng nhập ChatGPT', 'dialog');
  await see(`document.querySelector('dialog.connect .bad-text').hidden === false`, 'the reason');
  await js(`dispatchEvent(new Event('focus')); await new Promise((done) => setTimeout(done, 200))`);
  assert.match(await text(), /Chưa mở được trang đăng nhập/);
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

/** Asks for the account to write with, as the box does. */
const write = () => js(`{ const { connect } = await import(performance.getEntriesByType('resource').find(({ name }) => name.endsWith('/panels/connect.js')).name); window.asking = connect(desk, 'write'); 0 }`);

act('asked for writing the window speaks of that, offers nobody else, and the yes holds for the drawing too', async () => {
  await open('board=empty&keys=&painter=out');
  await write();
  await see(`document.querySelector('dialog.connect')?.open`, 'the window');
  const buttons = () => js(`[...document.querySelectorAll('dialog.connect .connect-ways button')].filter((one) => one.checkVisibility()).map((one) => one.textContent)`);
  for (const [patch, says, button] of [
    [{ state: 'missing' }, /Cần app ChatGPT để viết/, 'Tải app ChatGPT'], [{ state: 'old' }, /chưa viết giúp được/, 'Tải bản mới'], [{ state: 'free' }, /Gói miễn phí chưa viết ở đây được.*chọn AI khác/, null],
    [{ state: 'spent' }, /chọn AI khác/, null], [{ state: 'capped' }, /chọn AI khác/, null],
    [{ state: 'ready', pays: 'credits' }, /Viết tiếp sẽ trừ vào credit/, 'Viết bằng credit'], [{ pays: 'api' }, /mỗi lần viết tính tiền theo giá API/, 'Viết, trả tiền theo lần'],
    [{ pays: 'plan' }, /tên board và món, .*skill và ghi nhớ bạn chọn dùng kèm được gửi tới ChatGPT/, 'Viết bằng tài khoản này'],
  ] as const) {
    await be(patch);
    assert.match(await text(), says);
    assert.deepEqual(await buttons(), button ? [button] : []);
    assert.doesNotMatch(await text(), /[Vv]ẽ (tiếp|bằng|giúp|ảnh)|iVisual/);
  }
  await press('Viết bằng tài khoản này', 'dialog');
  assert.deepEqual([await js('(await asking).pays'), await js('store.get().view.artist')], ['plan', null]);
  await asks();
  await see(`disk.log.some((call) => call.startsWith('draw'))`, 'it is drawn, without a question');
  await write();
  assert.deepEqual([await js('(await asking).pays'), await isOpen()], ['plan', false]);
});

act('where each answer costs money a yes to a few words is none to a picture, and one to a picture counts for words', async () => {
  await open('board=empty&keys=&painter=ready');
  await be({ pays: 'api' });
  await write();
  await press('Viết, trả tiền theo lần', 'dialog');
  await write();
  assert.deepEqual([await js('(await asking).pays'), await isOpen()], ['api', false], 'not asked twice for the same');
  await asks();
  await press('Vẽ, trả tiền theo ảnh', 'dialog');
  await see(`disk.log.some((call) => call.startsWith('draw'))`, 'it is drawn');
  await write();
  assert.deepEqual([await js('(await asking).pays'), await isOpen()], ['api', false]);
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
  await see(`store.get().open.requests[0].by === 'chatgpt'`, 'the request of ChatGPT');
  await be({ drawing: ['R002kqvm-s01.png'] });
  await see(`document.querySelector('.tile.failed .btn')?.textContent === 'Thử lại 2 ảnh'`, 'only those that failed');
  await be({ drawing: [] });
  await see(`document.querySelector('.tile.failed .btn')?.textContent === 'Thử lại 4 ảnh'`, 'nobody draws the others either');
  await js(`store.setView({ chosen: [document.querySelector('.tile.failed').dataset.id] }); desk.canvas.focus()`);
  await page.key('l');
  await see('desk.prompt.isOpen()', 'the box');
  assert.equal(await js(`document.getElementById('prompt-text').value`), 'Đồng hồ quả quýt, đồng, dây xích');
});

act('the words of a part that was refused are about that part again, and those of a picture out of two are about both', async () => {
  await open('painter=ready');
  const refused = (more: string) => js(`{
    const { items, requests } = store.get().open;
    const [one, two] = items.flatMap(({ id, variants }) => variants.map((variant) => ({ item: id, id: variant.id })));
    const { shots: [shot], ...rest } = requests[0];
    const lost = { ...shot, file: 'R009abcd-s01.png', items: [one.item], columns: 1, rows: 1, from: one.id, also: [], wish: 'nơ màu đỏ', fill: {}, state: 'failed', reason: 'không vẽ được', ...(${more})(one, two) };
    const { pictures } = disk.boards.get('do-choi');
    for (const file of ['vung-x.png', 'vung-x-trong.png']) pictures.set('images/' + file, pictures.get('images/' + one.id + '.png'));
    disk.boards.get('do-choi').requests.set('R009abcd', { request: { ...rest, id: 'R009abcd', by: 'chatgpt', format: 3, shots: [lost] }, text: '' });
    disk.emit({ type: 'changed', slug: 'do-choi' });
  }`);
  const words = async () => {
    await see(`store.get().open.requests.some(({ id }) => id === 'R009abcd')`, 'the request');
    await see(`document.querySelector('.tile.failed[data-id^="R009abcd"]')`, 'its frame');
    await js(`desk.act.words(document.querySelector('.tile.failed[data-id^="R009abcd"]').dataset.id)`);
    await see(`desk.prompt.isOpen() && document.getElementById('prompt-text').value === 'nơ màu đỏ'`, 'the box');
  };
  await refused(`() => ({ area: 'vung-x.png' })`);
  await words();
  assert.equal(await js(`document.querySelector('.prompt-area').hidden`), false, 'only the outlined part');
  await js(`desk.prompt.fold(); disk.boards.get('do-choi').requests.delete('R009abcd'); disk.emit({ type: 'changed', slug: 'do-choi' })`);
  await see(`!store.get().open.requests.some(({ id }) => id === 'R009abcd')`, 'the first one to go');
  await refused(`(_one, two) => ({ also: [two.id] })`);
  await words();
  assert.equal(await js(`[...document.querySelectorAll('.prompt-from .seg button')].find((one) => one.getAttribute('aria-pressed') === 'true').textContent`), 'Gộp thành một');
});

act('whoever has pressed a button there goes on typing where they were', async () => {
  await open('painter=ready');
  await js(`store.setView({ chosen: ['v5x0'] }); desk.prompt.open('gấu bông')`);
  await page.key('Enter');
  await see(`document.querySelector('dialog.connect .btn.main')?.disabled === false`, 'the button');
  await press('Vẽ bằng tài khoản này', 'dialog');
  await see(`!document.querySelector('dialog.connect') && document.activeElement.id === 'prompt-text'`, 'the keyboard back in the box');
  await page.key('b');
  assert.equal(await js(`document.getElementById('prompt-text').value`), 'gấu bôngb');
});

act('once it is agreed to the box is away, and the next key is one for the canvas', async () => {
  await open('painter=ready');
  await js(`desk.prompt.open('thỏ bông')`);
  await page.key('Enter');
  await see(`document.querySelector('dialog.connect .btn.main')?.disabled === false`, 'the button');
  await press('Vẽ bằng tài khoản này', 'dialog');
  await see('!desk.prompt.isOpen()', 'the box to fold');
  await page.key('p');
  assert.equal(await js('store.get().view.left'), 'items');
  assert.doesNotMatch(await js(`store.get().notices.map(({ text }) => text).join()`), /cửa sổ khác/);
});
