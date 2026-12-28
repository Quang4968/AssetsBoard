/** The window that connects Gemini and Claude, in a real browser: one step at a time, without a key first, and what goes to whom before anybody agrees to it. */
import assert from 'node:assert/strict';
import { click } from '../page.ts';
import { act, js, open, page, press, see, words } from './page.ts';

type Id = 'gemini' | 'claude';
const text = async () => (await words('dialog.linking')).join();
const step = async () => (await words('dialog.linking h3')).join();
const isOpen = () => js<boolean>(`document.querySelector('dialog.linking') !== null`);
const buttons = () => js<string[]>(`[...document.querySelectorAll('dialog.linking .connect-ways button')].filter((one) => one.checkVisibility()).map((one) => one.textContent)`);
/** The buttons hear nothing at first. */
const ripe = () => see(`[...document.querySelectorAll('dialog.linking .btn')].every((one) => !one.disabled)`, 'the buttons');
const writer = (id: Id) => js<[way: string | null, key: string | null, chosen: string | null]>(`{ const { way, key } = disk.writers.find((one) => one.id === '${id}'); [way, key, store.get().view.writer]; }`);
const looksAt = (id: Id) => `disk.log.filter((call) => call === 'local ${id}').length`;
const looks = (id: Id) => js<number>(looksAt(id));
/** ms. What comes with the next look by itself takes two seconds or three, and longer on a machine that has much to do. */
const BY_ITSELF = 15_000;
const shows = (what: string) => see(`document.querySelector('dialog.linking h3')?.textContent === ${JSON.stringify(what)}`, what, BY_ITSELF);
const steps = () => js<string[]>(`disk.log.filter((call) => /^(stepTo|useWay|keepKey)/.test(call))`);
const wait = (ms: number) => js(`await new Promise((done) => setTimeout(done, ${ms}))`);

const link = (id: Id) => js(`{ const { linkTo } = await import('/web/panels/link.js'); window.linking = linkTo(desk, '${id}'); 0 }`);
const begin = async (id: Id, query: string, size?: [number, number]) => {
  await open(query, ...(size ?? []));
  await link(id);
  await see(`document.querySelector('dialog.linking')?.open && store.get().locals.${id}`, 'the window, and how it looks for this AI');
};
/** The one on this machine is like this now, and nobody tells the page: it has to look. */
const turn = (id: Id, patch: object) => js(`disk.locals.${id} = { ...disk.locals.${id}, ...${JSON.stringify(patch)} }`);
/** The person comes back to the window, more than once when it has looked just before: so soon it does not look again. */
const comeBack = async (id: Id) => { const before = await looks(id); await see(`(dispatchEvent(new Event('focus')), ${looksAt(id)} > ${before})`, 'a look'); };
/** It is so, and the page has looked. */
const be = async (id: Id, patch: object) => { await turn(id, patch); await js(`await store.lookAtLocal('${id}')`); };

act('each state asks for one thing, without a key first, and what is done about it is up to the server', async () => {
  const states: [Id, string, says: RegExp, button: string | null, does?: string][] = [
    ['gemini', 'missing', /^Cần tải Gemini.*110 MB trên Mac, 330 MB trên Windows.*không phải gõ lệnh/, 'Tải về từ Google', 'get'], ['gemini', 'getting', /^Đang tải Gemini.*vẫn tiếp tục.*45%/, null], ['gemini', 'old', /^Cần tải bản Gemini mới.*đã cũ hoặc không chạy được/, 'Tải bản mới', 'get'],
    ['gemini', 'out', /^Gemini chưa đăng nhập/, 'Đăng nhập Google', 'signIn'], ['gemini', 'signing', /^Đang chờ bạn đăng nhập/, 'Mở lại trang đăng nhập', 'signIn'], ['gemini', 'offline', /^Chưa nối được với Google/, 'Thử lại'],
    ['gemini', 'spent', /^Gemini đã hết lượt Có lại lúc 23\/12 15:04\..*dùng khoá.*AI khác/, null],
    ['claude', 'missing', /^Cần app Claude.*gói miễn phí cũng được/, 'Tải app Claude', 'get'], ['claude', 'apart', /chưa nối với Asset Board.*Bấm “Install” ở đó, rồi bấm “Install” lần nữa.*Khung đỏ/, 'Thêm vào app Claude', 'join'],
    ['claude', 'old', /^Phần nối trong app Claude đã cũ.*“Update”/, 'Cập nhật phần nối', 'join'], ['claude', 'asleep', /^App Claude đang đóng/, 'Mở app Claude', 'open'],
  ];
  for (const id of ['gemini', 'claude'] as const) {
    await begin(id, 'keys=');
    // The next step comes when this test says so.
    await js('disk.step = (id, step, now) => now');
    for (const [, state, says, button, does] of states.filter(([whose]) => whose === id)) {
      await be(id, { state, done: state === 'getting' ? 45 : null, back: state === 'spent' ? '2026-12-23T15:04:00' : null });
      const [, rest] = (await text()).split(' không cần khoá. ');
      assert.match(rest!, says, `${id} ${state}`);
      assert.match(rest!, new RegExp(`sẽ được gửi tới ${id === 'gemini' ? 'Google' : 'Anthropic'} bằng tài khoản của bạn\\.$`));
      assert.deepEqual(await buttons(), [...(button ? [button] : []), 'Dùng khoá']);
      if (!button) continue;
      await js('disk.log.length = 0');
      await press(button, 'dialog.linking');
      assert.deepEqual(await steps(), does ? [`stepTo ${id} ${does}`] : []);
    }
    assert.deepEqual(await writer(id), [null, null, null], 'nothing is decided yet');
  }
});

act('from nothing to a Gemini that writes, one press after the other, and nobody has to agree to anything before they read it', async () => {
  await begin('gemini', 'keys=');
  await press('Tải về từ Google', 'dialog.linking');
  await shows('Đang tải Gemini về');
  await turn('gemini', { state: 'getting', done: 12 });
  await see(`document.querySelector('dialog.linking progress').value === 12`, 'how far it is', BY_ITSELF);
  await turn('gemini', { state: 'out', done: null });
  await shows('Gemini chưa đăng nhập');
  assert.doesNotMatch(await text(), /cải thiện sản phẩm/);
  await press('Đăng nhập Google', 'dialog.linking');
  await shows('Đang chờ bạn đăng nhập');
  await be('gemini', { state: 'ready' });
  assert.equal(await step(), 'Gemini đã sẵn sàng');
  assert.match(await text(), /gói miễn phí cũng được.*Mô tả, tên board và món, .*skill và ghi nhớ bạn chọn dùng kèm được gửi tới Google\. Với tài khoản cá nhân, Google có thể dùng chúng để cải thiện sản phẩm và có thể có người đọc, trừ khi bạn đã tắt.*Điều cần giữ kín thì đừng gửi.*bị Google chặn Antigravity/);
  assert.deepEqual(await writer('gemini'), [null, null, null]);
  await press('Dùng Gemini này', 'dialog.linking');
  assert.equal(await js('await linking'), true);
  assert.deepEqual([await writer('gemini'), await isOpen(), await steps()], [['here', null, 'gemini'], false, ['stepTo gemini get', 'stepTo gemini signIn', 'useWay gemini here']]);
});

act('why somebody may rather not use Gemini this way is told before anything is fetched and before they sign in, each time in the same words', async () => {
  await begin('gemini', 'keys=');
  const facts = () => words('dialog.linking .key-facts > div');
  const risk = await facts();
  assert.equal(risk.length, 1);
  assert.match(risk[0]!, /^Nên biết .*bị Google chặn Antigravity mà không rõ lý do\. Muốn chắc thì dùng khoá\.$/);
  // It stands above the button that it is about.
  assert.equal(await js(`document.querySelector('dialog.linking .key-facts').getBoundingClientRect().bottom < document.querySelector('dialog.linking .btn.main').getBoundingClientRect().top`), true);
  await be('gemini', { state: 'out' });
  assert.deepEqual(await facts(), risk);
  // Whoever is there has read it already.
  for (const state of ['getting', 'old', 'signing']) { await be('gemini', { state }); assert.deepEqual(await facts(), [], state); }
  await be('gemini', { state: 'ready' });
  assert.deepEqual([(await facts()).length, (await facts()).at(-1)], [3, risk[0]]);
  await page.key('Escape');
  await begin('claude', 'keys=&claude=apart');
  assert.deepEqual(await facts(), []);
});

act('what costs money all the same is told before anybody agrees: credits that the person has switched on elsewhere', async () => {
  for (const [id, where] of [['gemini', 'AI credits trong Antigravity'], ['claude', 'usage credits trong Claude']] as const) {
    await begin(id, `keys=&${id}=ready`);
    assert.ok((await text()).includes(`Nếu bạn đã bật ${where} thì hết lượt là trừ vào credits.`), id);
  }
});

act('while the Claude app asks whether it wants the connector the window waits, and finds out by itself', async () => {
  await begin('claude', 'keys=&claude=apart');
  await js(`disk.step = (id, step, now) => now`);
  const spins = () => js<boolean>(`document.querySelector('dialog.linking .spin').checkVisibility()`);
  assert.deepEqual([await spins(), /Không thấy gì/.test(await text())], [false, false]);
  await press('Thêm vào app Claude', 'dialog.linking');
  await see(`document.querySelector('dialog.linking .spin').checkVisibility()`, 'something is going on');
  assert.deepEqual(await buttons(), ['Thêm vào app Claude', 'Dùng khoá'], 'it can be handed over once more');
  assert.match(await text(), /Bấm “Install” ở đó.*Không thấy gì thì bấm nút này lần nữa\. Nếu có thư mục với file “Asset.Board” hiện ra thì kéo file đó/);
  await turn('claude', { state: 'ready' });
  await shows('Claude đã sẵn sàng');
  assert.equal(await spins(), false);
  assert.match(await text(), /app Claude mở ra với một câu gõ sẵn\. Bạn bấm gửi.*“Always allow”.*gửi tới Anthropic.*trừ khi bạn đã tắt việc đó trong cài đặt của Claude\. Điều cần giữ kín thì đừng gửi/);
  await press('Dùng Claude này', 'dialog.linking');
  assert.equal(await js('await linking'), true);
  assert.deepEqual(await writer('claude'), ['here', null, 'claude']);
});

act('while the Claude app is opened the window says what else it may want', async () => {
  await begin('claude', 'keys=&claude=asleep');
  await js(`disk.step = (id, step, now) => now`);
  assert.doesNotMatch(await text(), /đăng nhập/);
  await press('Mở app Claude', 'dialog.linking');
  await see(`document.querySelector('dialog.linking .spin').checkVisibility()`, 'something is going on');
  assert.match(await text(), /Chờ app Claude mở xong\. Claude đòi đăng nhập thì đăng nhập\./);
  await turn('claude', { state: 'ready' });
  await shows('Claude đã sẵn sàng');
});

act('whoever comes back to the window sees at once how it stands, also where nothing was to be expected', async () => {
  await begin('gemini', 'keys=&gemini=out');
  const before = await looks('gemini');
  await turn('gemini', { state: 'ready' });
  await wait(2600);
  assert.deepEqual([await looks('gemini'), await step()], [before, 'Gemini chưa đăng nhập'], 'nothing happens there by itself');
  await comeBack('gemini');
  await shows('Gemini đã sẵn sàng');
});

act('the program of Google is started for a look by nobody but the person, never by the clock: they press, come back, or have a network again', async () => {
  await begin('gemini', 'keys=&gemini=offline');
  // The first click of all brings the person to the page, and that alone is a look.
  await click('dialog.linking .title');
  const before = await looks('gemini');
  await wait(2600);
  assert.equal(await looks('gemini'), before);
  await press('Thử lại', 'dialog.linking');
  await see(`${looksAt('gemini')} === ${before + 1} && !document.querySelector('dialog.linking .spin').checkVisibility()`, 'one look, and its end');
  // The browser tells only once that there is a network again, and that may be right behind a look that has begun without it, or in the middle of one.
  await js(`dispatchEvent(new Event('online'))`);
  await see(`${looksAt('gemini')} === ${before + 2}`, 'one more');
  await js(`disk.before = (call) => (call.startsWith('local') ? new Promise((done) => { window.answer = done; }) : undefined)`);
  await press('Thử lại', 'dialog.linking');
  await see('window.answer', 'a look that takes a while');
  await js(`dispatchEvent(new Event('online')); disk.before = () => undefined; answer()`);
  await see(`${looksAt('gemini')} === ${before + 4}`, 'the one after it');
  await turn('gemini', { state: 'ready' });
  await press('Thử lại', 'dialog.linking');
  await shows('Gemini đã sẵn sàng');
});

act('however long the window stays open, whatever Gemini waits for there, nobody starts it by the clock for a look', async () => {
  await begin('gemini', 'keys=');
  for (const state of ['missing', 'old', 'out', 'spent', 'ready', 'offline']) {
    await be('gemini', { state });
    const before = await looks('gemini');
    await js(`{ const now = performance.now.bind(performance); performance.now = () => now() + 700_000; }`);
    await wait(700);
    assert.equal(await looks('gemini'), before, state);
  }
});

act('why Gemini cannot write and what there is to do about it come together', async () => {
  await open('keys=&gemini=ready');
  await js(`store.lookAtLocal('gemini')`);
  // The server tells the reason in place of the state, once.
  await js(`{ const { ApiError } = await import('/web/app/api.js'); let isTold = false;
    disk.before = (call) => { if (call !== 'local gemini' || isTold) return; isTold = true; disk.locals.gemini = { ...disk.locals.gemini, state: 'out' }; throw new ApiError(424, 'Tài khoản Google này chưa dùng được Antigravity.'); }; }`);
  await link('gemini');
  await shows('Gemini chưa đăng nhập');
  assert.match(await text(), /Tài khoản Google này chưa dùng được Antigravity/);
  assert.ok((await buttons()).includes('Đăng nhập Google'));
});

act('what else keeps Gemini from beginning stands there alone, nobody is sent to their network for it, and it goes with the next try', async () => {
  await open('keys=&gemini=offline');
  await js(`{ const { ApiError } = await import('/web/app/api.js'); let isTold = false;
    disk.before = (call) => { if (call !== 'local gemini' || isTold) return; isTold = true; throw new ApiError(502, 'Ổ đĩa đã đầy nên Gemini chưa viết được. Xoá bớt file trên máy rồi thử lại.'); }; }`);
  await link('gemini');
  await see(`document.querySelector('dialog.linking .bad-text').checkVisibility() && !document.querySelector('dialog.linking .spin').checkVisibility()`, 'the reason');
  assert.match(await text(), /Ổ đĩa đã đầy/);
  assert.doesNotMatch(await text(), /Chưa nối được|mạng/);
  // While it is tried once more the reason stays, and nobody has to wait for that.
  await js(`disk.before = (call) => (call.startsWith('local') ? new Promise((done) => { window.answer = done; }) : undefined)`);
  await wait(600);
  await press('Thử lại', 'dialog.linking');
  await see(`document.querySelector('dialog.linking .spin').checkVisibility()`, 'something is going on');
  assert.match(await text(), /Ổ đĩa đã đầy/);
  await press('Dùng khoá', 'dialog.linking');
  await see(`document.querySelector('dialog.key')?.open`, 'the window for a key');
  await js('answer()');
  await page.key('Escape');
  await see(`!document.querySelector('dialog.linking .bad-text').checkVisibility()`, 'the end of that');
  assert.match(await text(), /Chưa nối được với Google Kiểm tra mạng và VPN rồi thử lại\./);
});

act('looking again and again draws nothing anew as long as nothing is another now, and ends with the window', async () => {
  await begin('gemini', 'keys=&gemini=getting');
  await js(`{ const { locals } = store.get(); window.told = 0; store.subscribe((state) => { if (state.locals !== locals) told++; }); }`);
  const before = await looks('gemini');
  await see(`${looksAt('gemini')} >= ${before + 2}`, 'two more looks', BY_ITSELF);
  assert.equal(await js('told'), 0);
  await page.key('Escape');
  assert.equal(await js('await linking'), false);
  const last = await looks('gemini');
  await wait(1600);
  assert.equal(await looks('gemini'), last);
});

act('what is being fetched goes on when the window is put away, and is there the next time', async () => {
  await begin('gemini', 'keys=&gemini=getting');
  assert.equal(await js(`document.querySelector('dialog.linking progress').value`), 45);
  assert.equal(await js(`document.querySelector('dialog.linking progress').closest('[aria-live]')`), null, 'nobody hears each percent');
  await page.key('Escape');
  assert.equal(await js('await linking'), false);
  await turn('gemini', { state: 'getting', done: 80 });
  await link('gemini');
  await see(`document.querySelector('dialog.linking progress')?.value === 80`, 'how far it is by now', BY_ITSELF);
  await be('gemini', { state: 'getting', done: null });
  assert.equal(await js(`document.querySelector('dialog.linking progress').checkVisibility()`), false, 'nobody knows how far it is');
});

act('from the press on something is going on, and a second press begins nothing twice', async () => {
  await begin('gemini', 'keys=');
  await js(`disk.before = (call) => (call.startsWith('stepTo') ? new Promise((done) => { window.answer = done; }) : undefined)`);
  await press('Tải về từ Google', 'dialog.linking');
  assert.deepEqual(await js(`[document.querySelector('dialog.linking .spin').checkVisibility(), document.querySelector('dialog.linking .btn.main').disabled]`), [true, true]);
  await js(`document.querySelector('dialog.linking .btn.main').click(); answer()`);
  await shows('Đang tải Gemini về');
  assert.deepEqual(await steps(), ['stepTo gemini get']);
});

act('a step that fails says why in the words of the server, and can be tried again', async () => {
  await begin('gemini', 'keys=');
  await js(`disk.before = (call) => { if (call.startsWith('stepTo')) throw new Error('Ổ đĩa đã đầy nên chưa tải được.'); }`);
  await press('Tải về từ Google', 'dialog.linking');
  await see(`document.querySelector('dialog.linking .bad-text').checkVisibility()`, 'the reason');
  assert.match(await text(), /Ổ đĩa đã đầy nên chưa tải được\./);
  await comeBack('gemini');
  assert.match(await text(), /Ổ đĩa đã đầy/, 'that takes nothing away of it');
  await js('disk.before = () => undefined');
  await press('Tải về từ Google', 'dialog.linking');
  await shows('Đang tải Gemini về');
  assert.equal(await js(`document.querySelector('dialog.linking .bad-text').checkVisibility()`), false);
});

act('a look that fails says why, until the next one goes well', async () => {
  await open('keys=&claude=apart');
  await js(`disk.before = (call) => { if (call.startsWith('local')) throw new Error('Asset Board đang đóng.'); }`);
  await link('claude');
  await see(`document.querySelector('dialog.linking .bad-text').checkVisibility()`, 'the reason');
  assert.equal(await step(), 'Đang tìm app Claude trên máy này');
  await js('disk.before = () => undefined');
  await shows('App Claude chưa nối với Asset Board');
  assert.equal(await js(`document.querySelector('dialog.linking .bad-text').checkVisibility()`), false);
});

act('why the fetching came to nothing is told once, and stays to be read until the next press, or until all is well', async () => {
  /** Nobody waited for it any more: the next look hears why, and the one after that only how things are now. */
  const breaks = () => js(`{ const { ApiError } = await import('/web/app/api.js'); let isTold = false;
    disk.before = (call) => { if (call !== 'local gemini' || isTold) return; isTold = true; disk.locals.gemini = { ...disk.locals.gemini, state: 'missing', done: null }; throw new ApiError(502, 'Mất mạng giữa chừng nên chưa tải xong.'); }; }`);
  const isTold = async () => { await shows('Cần tải Gemini về máy này'); return /Mất mạng giữa chừng/.test(await text()); };
  await begin('gemini', 'keys=&gemini=getting');
  await breaks();
  assert.equal(await isTold(), true);
  await be('gemini', {});
  assert.equal(await isTold(), true);
  await press('Tải về từ Google', 'dialog.linking');
  await shows('Đang tải Gemini về');
  assert.doesNotMatch(await text(), /Mất mạng/);
  await breaks();
  assert.equal(await isTold(), true);
  await be('gemini', { state: 'ready' });
  assert.doesNotMatch(await text(), /Mất mạng/);
});

act('a press that was meant for the button before hits nothing', async () => {
  await begin('gemini', 'keys=&gemini=signing');
  await ripe();
  // All in one go: no time passes in between, however busy the machine is.
  assert.deepEqual(await js(`{ disk.locals.gemini = { ...disk.locals.gemini, state: 'ready' }; await store.lookAtLocal('gemini');
    const button = document.querySelector('dialog.linking .btn.main'); button.click(); [button.textContent, button.disabled]; }`), ['Dùng Gemini này', true]);
  assert.deepEqual([await steps(), await isOpen()], [[], true]);
  await press('Dùng Gemini này', 'dialog.linking');
  assert.equal(await js('await linking'), true, 'and a press that is meant does');
});

act('the quiet second way leads to the window for a key; put away it leads back, and a key that works connects', async () => {
  await begin('gemini', 'keys=');
  await press('Dùng khoá', 'dialog.linking');
  await see(`document.querySelector('dialog.key')?.open`, 'the window for a key');
  const titles = async () => (await words('dialog .title')).filter(Boolean);
  assert.deepEqual(await titles(), ['Thêm khoá Gemini'], 'one window at a time');
  await page.key('Escape');
  await see(`!document.querySelector('dialog.key')`, 'it is gone');
  assert.deepEqual([await titles(), await js('document.activeElement.textContent')], [['Nối với Gemini'], 'Dùng khoá']);
  await press('Dùng khoá', 'dialog.linking');
  await see(`[...document.querySelectorAll('dialog.key .btn')].every((one) => !one.disabled)`, 'the buttons');
  await page.click('#key-text');
  await page.type('AQ.made-up-key_0123456789abcdWxYz');
  await page.key('Enter');
  assert.equal(await js('await linking'), true);
  assert.deepEqual([await writer('gemini'), await isOpen(), await js(`document.querySelector('dialog[open]')`)], [['key', 'WxYz', 'gemini'], false, null]);
});

act('whoever has a key keeps it until they press the last button, and finds it again afterwards', async () => {
  await begin('gemini', 'keys=gemini&gemini=ready');
  assert.match(await text(), /Đang dùng khoá có đuôi gKz7\. Làm bước dưới đây thì không cần khoá nữa/);
  assert.deepEqual([await buttons(), await writer('gemini')], [['Dùng Gemini này', 'Khoá đang dùng'], ['key', 'gKz7', null]]);
  await press('Dùng Gemini này', 'dialog.linking');
  assert.equal(await js('await linking'), true);
  assert.deepEqual(await writer('gemini'), ['here', 'gKz7', 'gemini']);
  await link('gemini');
  await shows('Đang dùng Gemini trên máy này');
  assert.deepEqual(await buttons(), ['Xong', 'Dùng khoá']);
  await press('Dùng khoá', 'dialog.linking');
  await press('Dùng khoá này', 'dialog.key');
  assert.equal(await js('await linking'), true);
  assert.deepEqual([await writer('gemini'), await isOpen()], [['key', 'gKz7', 'gemini'], false]);
});

act('whoever writes with a key is told of a step only where there is one, and that the key goes on when nothing is left of the plan', async () => {
  await begin('gemini', 'keys=gemini');
  for (const [state, hasStep] of [['missing', true], ['signing', true], ['ready', true], ['looking', false], ['getting', false], ['offline', false], ['spent', false]] as const) {
    await be('gemini', { state, back: state === 'spent' ? '2026-12-23T15:04:00' : null });
    assert.match(await text(), /Đang dùng khoá có đuôi gKz7\./);
    assert.equal(/Làm bước dưới đây thì không cần khoá nữa/.test(await text()), hasStep, state);
  }
  assert.match(await text(), /Gemini trên máy này đã hết lượt Có lại lúc 23\/12 15:04\. Bạn đang dùng khoá nên vẫn nhờ viết được\. Khoá đang dùng/);
});

act('a key that is forgotten leads back to the way without one', async () => {
  await begin('claude', 'keys=claude&claude=apart');
  await press('Khoá đang dùng', 'dialog.linking');
  await press('Quên khoá này', 'dialog.key');
  await see(`!document.querySelector('dialog.key')`, 'it is gone');
  assert.deepEqual([await writer('claude'), await buttons()], [[null, null, null], ['Thêm vào app Claude', 'Dùng khoá']]);
  assert.match(await text(), /Claude viết trong app Claude bằng tài khoản của bạn, không cần khoá/);
});

act('looked at when all is well there is one button, and it changes nothing', async () => {
  await begin('claude', 'keys=&here=claude');
  assert.equal(await step(), 'Đang dùng Claude trên máy này');
  await press('Xong', 'dialog.linking');
  assert.equal(await js('await linking'), true);
  assert.deepEqual([await steps(), await isOpen()], [[], false]);
});

act('Escape, the cross and a click beside it put it away, and the keyboard goes back to where it was', async () => {
  await open('keys=');
  for (const leave of [() => page.key('Escape'), () => press('Đóng (Esc)', 'dialog.linking'), () => page.click(5, 5)]) {
    await js(`document.querySelector('.help-button').focus()`);
    await link('gemini');
    await shows('Cần tải Gemini về máy này');
    await ripe();
    await leave();
    assert.equal(await js('await linking'), false);
    assert.deepEqual([await isOpen(), await js(`document.activeElement.className.includes('help-button')`), await writer('gemini')], [false, true, [null, null, null]]);
  }
});

act('with the keyboard alone each step is there again from the title on, and a key that is held down says nothing', async () => {
  await begin('gemini', 'keys=&gemini=missing');
  await ripe();
  for (const step of ['Tải về từ Google', 'Đăng nhập Google']) {
    for (let n = 0; n < 2; n++) await page.key('Tab');
    assert.equal(await js('document.activeElement.textContent'), step);
    await page.key('Enter', { hold: true });
    assert.equal(await js('document.activeElement.id'), 'link-title');
    if (step === 'Đăng nhập Google') break;
    await be('gemini', { state: 'out' });
    await ripe();
    await page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, text: '\r', autoRepeat: true });
  }
  assert.deepEqual(await steps(), ['stepTo gemini get', 'stepTo gemini signIn']);
});

act('two presses open one window, and the second half of a double click does not shut it', async () => {
  await open('keys=');
  // Here too no time passes before the press beside the window.
  await js(`{ const { linkTo } = await import('/web/panels/link.js'); await store.lookAtWriters(); [window.first, window.linking] = [linkTo(desk, 'gemini'), linkTo(desk, 'gemini')];
    document.querySelector('dialog.linking').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true })); 0 }`);
  assert.deepEqual([await js(`document.querySelectorAll('dialog.linking[open]').length`), await js('document.activeElement.id')], [1, 'link-title']);
  await page.key('Escape');
  assert.deepEqual(await js('await Promise.all([first, linking])'), [false, false]);
});

act('in a small window everything can be reached', async () => {
  await begin('gemini', 'keys=&gemini=ready', [560, 420]);
  await press('Dùng Gemini này', 'dialog.linking');
  assert.equal(await js('await linking'), true);
  await link('gemini');
  assert.equal(await js(`{ const { scrollWidth, clientWidth } = document.querySelector('dialog.linking'); scrollWidth - clientWidth }`), 0);
});
