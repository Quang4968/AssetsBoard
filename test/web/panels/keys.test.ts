/** The window for a key of Gemini or Claude, in a real browser: what it says before anybody gives one, and that a key is only kept when it works. */
import assert from 'node:assert/strict';
import { KEY_PAGES } from '../../../src/server/writers.ts';
import { act, js, open, page, press, see, words } from './page.ts';

const KEY = 'AQ.made-up-key_0123456789abcdWxYz';
const REFUSED = 'Google không nhận khoá Gemini này. Chép lại khoá trong Google AI Studio, hoặc tạo khoá mới.';
const text = async () => (await words('dialog.key')).join();
const title = async () => (await words('dialog.key .title')).join();
const isOpen = () => js<boolean>(`document.querySelector('dialog.key') !== null`);
const keyOf = (id: string) => js<string | null>(`disk.writers.find((one) => one.id === '${id}').key`);
const tried = () => js<number>(`disk.log.filter((call) => call.startsWith('keepKey')).length`);
const typed = () => js<string>(`document.getElementById('key-text').value`);
const ask = async (id: string) => {
  await js(`{ const { askForKey } = await import('/web/panels/keys.js'); window.asking = askForKey(desk, '${id}'); 0 }`);
  await see(`document.querySelector('dialog.key')?.open`, 'the window');
};
/** The buttons hear nothing at first. */
const ripe = () => see(`[...document.querySelectorAll('dialog.key .btn')].every((one) => !one.disabled)`, 'the buttons');
const give = async (key: string) => { await ripe(); await page.click('#key-text'); await page.type(key); };

act('before they give a key, people read what it costs, who reads along and where the key stays', async () => {
  await open('keys=');
  await ask('gemini');
  assert.equal(await title(), 'Thêm khoá Gemini');
  assert.match(await text(), /không mất tiền.*Khoá trả tiền thì Google tính tiền.*Với khoá miễn phí, Google dùng chúng để cải thiện sản phẩm và có thể có người đọc.*Chỉ trên máy này.*không lên Git/);
  await page.key('Escape');
  await ask('claude');
  assert.match(await text(), /Mỗi lần viết khoảng 400 đến 3\.200 đồng.*gói Claude Pro không gồm khoản này\. Gói Max, Ultra và Team có sẵn một khoản mỗi tháng, nhận ở mục Billing trên claude\.ai.*gửi tới Anthropic/);
});

act('a button opens the page of the maker, the address stands there to be typed, and the field waits for the key', async () => {
  for (const id of ['gemini', 'claude'] as const) {
    await open('keys=');
    await ask(id);
    assert.ok((await text()).includes(KEY_PAGES[id].replace('https://', '')), 'the address the button opens');
    await press(id === 'gemini' ? 'Mở Google AI Studio' : 'Mở Claude Console', 'dialog.key');
    assert.deepEqual(await js(`[disk.log.at(-1), document.activeElement.id]`), [`openKeyPage ${id}`, 'key-text']);
  }
});

act('nobody can read the key over the shoulder, and no browser offers to keep it', async () => {
  await open('keys=');
  await ask('gemini');
  assert.deepEqual(await js(`{ const field = document.getElementById('key-text'); [getComputedStyle(field).webkitTextSecurity, field.type, field.autocomplete, field.spellcheck, field.closest('form')] }`), ['disc', 'text', 'off', false, null]);
});

act('a key with spaces and lines around it is tried and kept, and the window makes way', async () => {
  await open('keys=');
  await ask('gemini');
  await ripe();
  await js(`document.getElementById('key-text').focus()`);
  await page.type(`\n  ${KEY} \n`);
  await page.key('Enter');
  assert.equal(await js('await asking'), true);
  assert.deepEqual([await isOpen(), await keyOf('gemini'), await js(`store.get().writers.find((one) => one.id === 'gemini').key`)], [false, 'WxYz', 'WxYz']);
  assert.match(await js<string>('store.get().notices.at(-1).text'), /Khoá Gemini dùng được/);
});

act('while a key is tried the window says so, and a second press asks nobody again', async () => {
  await open('keys=');
  await js(`disk.before = (call) => (call.startsWith('keepKey') ? new Promise((done) => { window.answer = done; }) : undefined)`);
  await ask('gemini');
  await give(KEY);
  await press('Thử và lưu khoá', 'dialog.key');
  await see(`document.querySelector('dialog.key [role=status]').textContent.startsWith('Đang hỏi Google')`, 'what is going on');
  await page.key('Enter');
  await js('answer()');
  assert.equal(await js('await asking'), true);
  assert.equal(await tried(), 1);
});

act('a key that is refused stays in the field, with the reason', async () => {
  await open('keys=');
  await js(`disk.before = (call) => { if (call.startsWith('keepKey')) throw new Error('${REFUSED}'); }`);
  await ask('gemini');
  await give(KEY);
  await press('Thử và lưu khoá', 'dialog.key');
  await see(`document.querySelector('dialog.key .bad-text').hidden === false`, 'the reason');
  assert.ok((await text()).includes(REFUSED));
  assert.deepEqual([await typed(), await js('document.activeElement.id'), await keyOf('gemini')], [KEY, 'key-text', null]);
  await js('disk.before = () => undefined');
  await page.key('Enter');
  assert.equal(await js('await asking'), true, 'and can be tried again');
});

act('after a key that was refused the next one takes its place, and is not put behind it', async () => {
  await open('keys=');
  await js(`disk.before = (call) => { if (call.startsWith('keepKey')) throw new Error('${REFUSED}'); }`);
  await ask('gemini');
  await give(KEY);
  await press('Thử và lưu khoá', 'dialog.key');
  await see(`document.querySelector('dialog.key .bad-text').hidden === false && !document.getElementById('key-text').readOnly`, 'the reason');
  await page.type('AQ.the-right-one');
  assert.equal(await typed(), 'AQ.the-right-one');
});

act('an empty field is not sent to anybody', async () => {
  await open('keys=');
  await ask('claude');
  await press('Thử và lưu khoá', 'dialog.key');
  assert.match(await text(), /Dán khoá vào ô ở trên rồi bấm lại/);
  assert.equal(await tried(), 0);
});

act('the key that is there is known by its end, and stays until another one works', async () => {
  await open('keys=claude');
  await ask('claude');
  assert.equal(await title(), 'Khoá Claude');
  assert.match(await text(), /Đang dùng khoá có đuôi cKz7/);
  await press('Đổi khoá', 'dialog.key');
  assert.match(await text(), /cKz7, giữ nguyên cho tới khi khoá mới dùng được/);
  await give('quá ngắn');
  await press('Thử và lưu khoá', 'dialog.key');
  await see(`document.querySelector('dialog.key .bad-text').hidden === false`, 'the reason');
  assert.equal(await keyOf('claude'), 'cKz7');
  await js(`document.getElementById('key-text').select()`);
  await page.type(KEY);
  await page.key('Enter');
  assert.equal(await js('await asking'), true);
  assert.equal(await keyOf('claude'), 'WxYz');
});

act('a key that is forgotten is gone from this machine, and the window says where it lives on', async () => {
  await open('keys=gemini');
  await ask('gemini');
  assert.match(await text(), /xoá nó khỏi máy này\. Khoá vẫn còn ở Google AI Studio/);
  await press('Quên khoá này', 'dialog.key');
  assert.equal(await js('await asking'), false);
  assert.deepEqual([await isOpen(), await keyOf('gemini')], [false, null]);
});

act('a key that lies there unused is taken up again with one press, and nobody asks its maker anew', async () => {
  await open('keys=gemini&here=gemini');
  await ask('gemini');
  assert.match(await text(), /Khoá có đuôi gKz7 vẫn còn trên máy này, hiện Gemini không dùng tới/);
  assert.deepEqual(await js(`[...document.querySelectorAll('dialog.key .connect-ways button')].filter((one) => one.checkVisibility()).map((one) => one.textContent)`), ['Dùng khoá này', 'Đổi khoá', 'Quên khoá này']);
  await press('Dùng khoá này', 'dialog.key');
  assert.equal(await js('await asking'), true);
  assert.deepEqual([await js(`disk.writers.find(({ id }) => id === 'gemini').way`), await tried()], ['key', 0]);
  await js(`disk.writers = disk.writers.map((one) => (one.id === 'gemini' ? { ...one, way: 'here' } : one)); store.lookAtWriters()`);
  await see(`store.get().writers.find(({ id }) => id === 'gemini').way === 'here'`, 'the way without a key');
  await ask('gemini');
  await press('Quên khoá này', 'dialog.key');
  assert.equal(await js('await asking'), false);
  assert.deepEqual(await js(`disk.writers.find(({ id }) => id === 'gemini')`), { id: 'gemini', way: 'here', key: null }, 'it writes on without one');
});

act('Escape, the cross and a click beside it put it away, and the keyboard goes back to where it was', async () => {
  await open('keys=');
  for (const leave of [() => page.key('Escape'), () => press('Đóng (Esc)', 'dialog.key'), () => page.click(5, 5)]) {
    await js(`document.querySelector('.help-button').focus()`);
    await ask('gemini');
    await ripe();
    await leave();
    assert.equal(await js('await asking'), false);
    assert.deepEqual([await isOpen(), await js(`document.activeElement.className.includes('help-button')`)], [false, true]);
  }
});

act('a press that was meant for something else hits nothing in a window that has just come', async () => {
  await open('keys=gemini');
  await ask('gemini');
  const [x, y] = await js<[number, number]>(`{ const r = [...document.querySelectorAll('dialog.key .btn')].find((one) => one.textContent === 'Quên khoá này').getBoundingClientRect(); [r.x + 9, r.y + 9] }`);
  await page.click(x, y);
  await page.click(5, 5);
  await page.key('Enter');
  assert.deepEqual([await isOpen(), await keyOf('gemini')], [true, 'gKz7']);
});

act('two calls open one window with one answer', async () => {
  await open('keys=');
  await ask('gemini');
  await js(`{ const { askForKey } = await import('/web/panels/keys.js'); window.other = askForKey(desk, 'gemini'); 0 }`);
  assert.equal(await js(`document.querySelectorAll('dialog.key').length`), 1);
  await page.key('Escape');
  assert.deepEqual(await js('await Promise.all([asking, other])'), [false, false]);
});

act('in a small window everything can be reached', async () => {
  await open('keys=', 560, 420);
  await ask('claude');
  await press('Thử và lưu khoá', 'dialog.key');
  await see(`document.querySelector('dialog.key .bad-text').checkVisibility()`, 'the button was reached');
  assert.equal(await js(`{ const { scrollWidth, clientWidth } = document.querySelector('dialog.key'); scrollWidth - clientWidth }`), 0);
});

act('where scroll bars take room, as on Windows, a press on the one of a low window scrolls it, and the key that was just put in stays', async () => {
  await open('keys=', 1280, 540);
  await js(`document.head.append(Object.assign(document.createElement('style'), { textContent: '.connect, .connect * { scrollbar-width: auto; scrollbar-color: auto; } .connect::-webkit-scrollbar, .connect ::-webkit-scrollbar { width: 14px; }' }))`);
  await ask('claude');
  await give(KEY);
  const scrolls = `[...document.querySelectorAll('dialog.key, dialog.key *')].find((one) => one.scrollHeight > one.clientHeight && getComputedStyle(one).overflowY === 'auto')`;
  await js(`${scrolls}.scrollTop = 0`);
  await page.click(...await js<[number, number]>(`{ const { right, bottom } = ${scrolls}.getBoundingClientRect(); [right - 6, bottom - 30] }`));
  assert.equal(await isOpen(), true);
  await see(`${scrolls}.scrollTop > 0`, 'what was below');
  assert.equal(await typed(), KEY);
  assert.equal(await js(`document.querySelector('dialog.key .icon-btn').checkVisibility() && document.querySelector('dialog.key .icon-btn').getBoundingClientRect().top > 0`), true, 'the cross stays where it was');
});

act('the window of the shortcuts tells of the AIs that write only where they do', async () => {
  for (const [query, says] of [['keys=', true], ['', false]] as const) {
    await open(query);
    await js(`document.querySelector('.help-button').click()`);
    assert.equal(/Nhờ AI viết mô tả/.test((await words('dialog.help')).join()), says);
  }
});

act('on the screen of a small laptop the window of the shortcuts shows every key at once', async () => {
  await open('keys=&reports=on', 1280, 720);
  await js(`document.querySelector('.help-button').click()`);
  assert.equal(await js(`{ const { bottom } = document.querySelector('.help-keys > :last-child').getBoundingClientRect(); const at = document.elementFromPoint(400, bottom - 4); at.closest('.help-keys') !== null }`), true);
  assert.equal(await js(`{ const { scrollHeight, clientHeight } = document.querySelector('.help-keys'); scrollHeight - clientHeight }`), 0);
});
