/** The box at the bottom, with real keys and clicks. */
import assert from 'node:assert/strict';
import { act, asked, caret, choose, isOpen, isWriting, js, page, paste, press, requests, rows, see, text, ticked, words } from './promptpage.ts';

const LINE = '.prompt-line';
const SUM = '.prompt-sum';
/** A little inside the left top corner of something, also of a button that is off. */
const corner = (at: string) => js<[number, number]>(`(({ x, y }) => [x + 20, y + 15])(document.querySelector(${JSON.stringify(at)}).getBoundingClientRect())`);

act('folded it says what can be done: a new item, or something about the pictures that are chosen', async () => {
  assert.deepEqual(await words(LINE), ['Gõ mô tả, @ để nhắc ảnh, <tên> để tạo nhiều món']);
  await choose('v0x0');
  assert.deepEqual(await words(LINE), ['Muốn đổi gì ở ảnh này? Nhấn R. Món mới cùng kiểu: M']);
  const waiting = await js<string[]>(`[...document.querySelectorAll('.tile.waiting')].map((tile) => tile.dataset.id)`);
  await choose('v0x0', 'v1x0', 'v2x0', 'v3x0', 'v4x0', 'v5x0', 'v6x0', waiting[0]!);
  assert.deepEqual(await words(LINE), ['+3 Muốn đổi gì ở các ảnh này? Nhấn R. Món mới cùng kiểu: M'], 'one that is still to come does not count');
  assert.equal(await js(`document.querySelectorAll('${LINE} img').length`), 4);
  assert.equal(await isOpen(), false);
});

act('a few words are a new item: sent once with Enter, then the box is folded and empty', async () => {
  await page.click(LINE);
  assert.deepEqual([await isOpen(), await isWriting()], [true, true]);
  await page.click(...await corner('.prompt-go:disabled'));
  assert.equal(await isWriting(), true, 'a button that is off takes nothing');
  await page.type('gấu trúc bông, đen trắng');
  assert.deepEqual([await words(SUM), await words('.prompt-go')], [['2 ảnh, khoảng 2 phút'], ['Chép yêu cầu']]);
  const before = await requests();
  await js(`disk.before = (call) => (call.startsWith('saveRequest') ? new Promise((done) => { window.release = done; }) : undefined)`);
  await page.key('Enter');
  await see('window.release', 'the request on its way');
  assert.deepEqual(await words('.prompt-go'), ['Đang soạn']);
  await page.key('Enter');
  await page.click('.prompt-go');
  await js('disk.before = () => undefined; release()');
  await see(`copied.length === 1 && !desk.prompt.isOpen()`, 'the line for the chat');
  assert.deepEqual([await requests(), await text(), await words(LINE)], [before + 1, '', ['Gõ mô tả, @ để nhắc ảnh, <tên> để tạo nhiều món']]);
  assert.deepEqual(await js(`(({ name, note }) => [name, note])(store.get().open.items.at(-1))`), ['Gấu trúc bông', 'đen trắng']);
});

act('Shift+Enter breaks the line, and half a word of an input method is never sent', async () => {
  await page.click(LINE);
  await page.type('ghế');
  await page.key('Enter', { mods: 'shift' });
  // As on a Vietnamese keyboard: the word is underlined until it is whole.
  await page.send('Input.imeSetComposition', { text: 'gỗ', selectionStart: 2, selectionEnd: 2 });
  const before = await requests();
  await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Process', code: 'Enter', windowsVirtualKeyCode: 229 });
  await page.sleep(100);
  assert.deepEqual([await requests(), await isOpen(), await text()], [before, true, 'ghế\ngỗ']);
  await page.send('Input.insertText', { text: 'gỗ' });
  await page.key('Enter');
  await see('copied.length === 1', 'the whole word goes');
  assert.equal((await asked())[0]!.wish, 'ghế\ngỗ');
});

act('new versions: the box stays with its words, and the same can be asked once more', async () => {
  await choose('v1x0', 'v2x0');
  await page.click(LINE);
  await page.type('đổi sang màu xanh');
  assert.deepEqual([await words('.prompt-from > .muted'), await words(SUM)], [['và vẽ lại từ:'], ['4 ảnh, khoảng 4 phút']]);
  await press('Gộp thành một');
  assert.deepEqual([await words(SUM), await isWriting()], [['2 ảnh, khoảng 2 phút'], true], 'the switch leaves the keyboard in the text');
  const before = await requests();
  const enter = (autoRepeat: boolean) => page.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Enter', code: 'Enter', text: '\r', windowsVirtualKeyCode: 13, autoRepeat });
  await enter(false);
  await see('copied.length === 1', 'the first request');
  await enter(true);
  await enter(true);
  const both = { items: ['i1'], from: 'v1x0', also: ['v2x0'], wish: 'đổi sang màu xanh', state: 'waiting' };
  assert.deepEqual(await asked(), [both, both]);
  assert.deepEqual([await isOpen(), await text(), await isWriting()], [true, 'đổi sang màu xanh', true]);
  for (const count of [1, 2]) await page.click('.prompt-go', { count, wait: 200 });
  await see('copied.length === 2', 'the same once more');
  assert.equal(await requests(), before + 2, 'a key that is held down counts once, and so does a double click');
  await choose('v3x0');
  assert.deepEqual([await isOpen(), await text()], [false, ''], 'for another picture the words that were sent are gone');
});

act('a request that is taken back was never asked for: the box offers to send its words, and undo in it means the request', async () => {
  const states = () => js<string[]>(`store.get().open.requests.at(-1).shots.map(({ state }) => state)`);
  await choose('v1x0');
  await page.click(LINE);
  await page.type('gọng dày hơn');
  await page.key('Enter');
  await see('copied.length === 1', 'the first request');
  await see(`document.querySelector('.prompt-go').innerText === 'Tạo thêm lần nữa'`, 'the button for once more');
  await page.key('z', { mods: 'meta' });
  assert.deepEqual([await states(), await text(), await isOpen()], [['cancelled', 'cancelled'], 'gọng dày hơn', true]);
  await see(`document.querySelector('.prompt-go').innerText === 'Chép yêu cầu'`, 'the button for the first time');
  assert.deepEqual(await words(SUM), ['2 ảnh, khoảng 2 phút']);
  const before = await requests();
  await page.key('Enter');
  await see('copied.length === 2', 'the same words again');
  assert.deepEqual([await requests(), await states()], [before + 1, ['waiting', 'waiting']]);
});

act('words that were not sent stay, whatever is chosen, and can be read on the folded box', async () => {
  await choose('v1x0');
  await page.click(LINE);
  await choose('v2x0');
  assert.equal(await isOpen(), false, 'an empty box folds');
  await page.click(LINE);
  await page.type('nhỏ hơn một chút');
  await choose('v3x0');
  assert.deepEqual([await isOpen(), await text()], [true, 'nhỏ hơn một chút']);
  await page.key('Escape');
  assert.deepEqual([await isOpen(), await words(LINE)], [false, ['nhỏ hơn một chút']]);
  assert.equal(await js(`document.activeElement.matches('.canvas')`), true, 'the keyboard goes back to the canvas');
  await js(`desk.act.again(['v3x0'])`);
  assert.deepEqual([await isOpen(), await text(), await isWriting()], [true, 'nhỏ hơn một chút', true]);
  await js(`desk.act.words('v0x0')`);
  assert.deepEqual([await text(), await caret()], ['Gấu bông, nâu, đeo nơ xanh, ngồi', [32, 32]], 'the words a picture was asked for with');
});

act('a mark in the words makes it a batch of the items that have no picture', async () => {
  await page.click(LINE);
  for (const key of 'mot <ten>') await page.key(key);
  assert.deepEqual([await rows(), await ticked()], [['i14', 'i15', 'i16', 'i17'], ['i14', 'i15', 'i16', 'i17']], 'those on their way have one soon');
  await page.type(', màu ấm');
  assert.equal(await js('store.get().open.board.template'), 'mot <ten>, màu ấm');
  assert.deepEqual([await words('.many-which'), await words(SUM)], [['4 món chưa có ảnh'], ['4 món, 8 ảnh, khoảng 2 phút']]);
  await page.click('.many tr[data-id="i15"] input');
  await page.click('.many tr[data-id="i16"] td:nth-child(4)');
  assert.deepEqual([await ticked(), await words('.many-count'), await isWriting()], [['i14', 'i17'], ['đánh dấu 2'], true]);
  await page.key('Enter');
  await see('copied.length === 1 && !desk.prompt.isOpen()', 'the request');
  assert.deepEqual((await asked()).map(({ items }) => items), [['i14', 'i17'], ['i14', 'i17']]);
  await press('Tạo cả loạt');
  assert.deepEqual([await text(), await ticked()], ['mot <ten>, màu ấm', ['i15', 'i16']], 'the rest, all ticked again');
});

act('another list, one tick for all, and a sentence where nothing can be asked for', async () => {
  await press('Tạo cả loạt');
  await press('4 món chưa có ảnh');
  assert.deepEqual(await words('.menu button'), ['4 món chưa có ảnh', '11 món chưa chốt đủ', '18 món của board']);
  await press('18 món của board');
  assert.deepEqual([(await ticked()).length, await isWriting()], [18, true]);
  await page.click('.many th input');
  assert.deepEqual([await ticked(), await words(SUM)], [[], ['Chưa chọn món nào. Đánh dấu món cần tạo ảnh.']]);
  assert.equal(await js(`document.querySelector('.prompt-go').disabled`), true);
  await page.click('.many th input');
  assert.equal((await ticked()).length, 18);
});

act('nothing that was typed, no tick and no place is lost while pictures arrive', async () => {
  await js(`desk.prompt.many(['i2', 'i14', 'i15'])`);
  await page.wheel(...await corner('.many-list'), 0, 120);
  const place = await js<number>(`document.querySelector('.many-list').scrollTop`);
  assert.ok(place > 0);
  await js(`document.querySelector('#prompt-text').setSelectionRange(0, 0)`);
  const pictures = await js<number>(`document.querySelectorAll('.tile.waiting').length`);
  assert.ok(pictures > 0);
  const work = js('agent({ pause: 60 })');
  for (const key of 'mot vat ') { await page.key(key); await page.sleep(40); }
  await work;
  await see(`!document.querySelector('.tile.waiting')`, 'the pictures');
  assert.deepEqual([await text(), await caret(), await isWriting()], ['mot vat <tên>, <mô tả>', [8, 8], true]);
  assert.deepEqual([await ticked(), await js(`document.querySelector('.many-list').scrollTop`)], [['i2', 'i14', 'i15'], place]);
});

act('cells that are pasted become items, and just these are ticked', async () => {
  await page.click(LINE);
  await paste('70\tGối ôm\tkẻ sọc\n71\tĐồng hồ cát\tkhung gỗ');
  await see(`document.querySelector('dialog.paste[open]')`, 'the window');
  await press('Thêm 2 món');
  await see(`desk.prompt.isOpen() && document.querySelectorAll('.many tr[data-id]').length === 6`, 'the table');
  const added = await js<string[]>(`store.get().open.items.slice(-2).map(({ id }) => id)`);
  assert.deepEqual([await ticked(), await words(SUM)], [added, ['2 món, 4 ảnh, khoảng 2 phút']]);
  await press('Dán từ Google Sheets');
  await see(`document.querySelector('dialog.paste[open]')`, 'the window once more');
  await page.key('Escape');
  await page.key('Escape');
  await choose('v1x0');
  await js('desk.prompt.open()');
  assert.equal(await text(), '', 'whoever wants something of a picture does not want the list');
  await page.type('to hơn');
  assert.equal(await paste('hai\ndòng'), true, 'words with line breaks are words while something else is asked for');
});

act('how it is drawn stands in menus, and after them the keyboard is back in the text', async () => {
  await js(`desk.prompt.many(['i14', 'i15', 'i16'])`);
  await js(`document.querySelector('#prompt-text').setSelectionRange(3, 5)`);
  await press('Gộp nhiều món một tờ');
  assert.deepEqual(await words('.menu button'), ['Gộp nhiều món một tờ, board tự cắt', 'Từng món, chậm hơn']);
  await press('Từng món, chậm hơn');
  assert.deepEqual([await words(SUM), await isWriting(), await caret()], [['3 món, 6 ảnh, khoảng 6 phút'], true, [3, 5]]);
  await press('2 bản');
  await press('4 bản');
  assert.deepEqual([await words(SUM), await js('store.get().open.board.variants')], [['3 món, 12 ảnh, khoảng 12 phút'], 4]);
  await js('store.setBoard({ variants: 6 })');
  await press('6 bản');
  assert.deepEqual(await words('.menu button'), ['1 bản', '2 bản', '3 bản', '4 bản', '6 bản']);
  await page.key('Escape');
  assert.deepEqual([await isOpen(), await isWriting()], [true, true], 'Escape closes the menu first');
  await press('TidySort');
  await press('Phẳng, viền mảnh');
  assert.deepEqual([await words('.prompt-style'), await js(`document.querySelectorAll('.prompt-style img').length`)], [['Phẳng, viền mảnh'], 0]);
});

act('a press on the canvas gives the keyboard back to where it was in the text, a finger does not', async () => {
  await page.click(LINE);
  await page.type('một chiếc ô');
  await js(`document.querySelector('#prompt-text').setSelectionRange(4, 9)`);
  await page.click(40, 700);
  assert.deepEqual([await isOpen(), await isWriting(), await caret()], [true, true, [4, 9]]);
  await js(`{ const field = document.querySelector('#prompt-text'); field.blur(); window.keyboards = 0; field.addEventListener('focus', () => { keyboards++; }); }`);
  await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 40, y: 700 }] });
  await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await see(`document.activeElement.matches('.canvas')`, 'the finger is on the canvas');
  assert.deepEqual([await isOpen(), await js('keyboards')], [true, 0]);
  await js(`desk.menus.open({ x: 300, y: 300 }, [{ text: 'Chốt', act() {} }])`);
  await js(`document.querySelector('.canvas').dispatchEvent(new PointerEvent('pointerup', { bubbles: true, pointerType: 'mouse' }))`);
  assert.equal(await isWriting(), false, 'an open menu keeps the keyboard');
  await page.send('Emulation.setTouchEmulationEnabled', { enabled: true });
  await js('desk.prompt.many()');
  assert.deepEqual([await isOpen(), (await ticked()).length, await js('keyboards')], [true, 4, 0], 'on a touch screen the table comes without the keys');
});

act('what the box is about is never under it, and what was asked for comes into sight', async () => {
  const isClear = (ids: string) => see(`(() => { const [from, to] = [document.querySelector('.top').getBoundingClientRect().bottom, document.querySelector('.prompt').getBoundingClientRect().top];
    return ${ids}.every((id) => { const at = document.querySelector('.tile[data-id="' + id + '"]')?.getBoundingClientRect(); return at && at.top >= from && at.bottom <= to; }); })()`, 'in the free space');
  await page.wheel(700, 300, 0, -260);
  await choose('v10x0', 'v11x0');
  await page.click(LINE);
  await isClear(`['v10x0', 'v11x0']`);
  await page.key('Escape');
  await page.wheel(700, 300, 0, -200);
  await js(`desk.act.again(['v9x0'])`);
  await isClear(`['v9x0']`);
  await js(`desk.prompt.many(['i14'])`);
  await page.key('Enter');
  await see('copied.length === 1', 'the request');
  await isClear(`store.get().open.requests.at(-1).shots.map((shot) => shot.file.replace('.png', '-1-' + Date.parse(store.get().open.requests.at(-1).createdAt).toString(36)))`);
});

act('words for another board wait there', async () => {
  await page.click(LINE);
  await page.type('đèn lồng giấy');
  await js(`store.openBoard('phong-ngu')`);
  await see(`store.get().open.slug === 'phong-ngu' && !desk.prompt.isOpen()`, 'the other board');
  assert.equal(await text(), '');
  await press('Tạo cả loạt');
  await page.type(' nhỏ');
  await js(`store.openBoard('do-choi')`);
  await see(`store.get().open.slug === 'do-choi'`, 'the first board');
  assert.deepEqual([await isOpen(), await words(LINE), await js('store.get().open.board.template')], [false, ['đèn lồng giấy'], '<tên>, <mô tả>']);
});

act('when the row with the keyboard goes, the text has it', async () => {
  await press('Tạo cả loạt');
  await js(`document.querySelector('.many tr[data-id="i15"] input').focus()`);
  await page.key(' ');
  assert.deepEqual([await ticked(), await isWriting()], [['i14', 'i16', 'i17'], false]);
  await js(`store.removeItems(['i15'])`);
  assert.deepEqual([await rows(), await isWriting()], [['i14', 'i16', 'i17'], true]);
});

act('the chat box takes the line where the host can; a request that was made is not made again when its line gets lost', async () => {
  await js('{ const s = store.get(); s.can = { askAgent: true, reveal: false }; store.setView({}); }');
  await press('Tạo cả loạt');
  await js(`store.sendToChat = async () => { throw new Error('Chưa tự chép được.'); }`);
  const before = await requests();
  await press('Gửi vào chat');
  await see(`store.get().notices.some(({ text }) => text === 'Chưa tự chép được.')`, 'the reason');
  assert.deepEqual([await requests(), await isOpen(), await text()], [before + 1, false, '']);
});

act('only to look at: everything is there, nothing can be sent or set', async () => {
  const before = await requests();
  await page.click(LINE);
  await page.key('a');
  await page.key('Enter');
  assert.deepEqual([await isOpen(), await text()], [true, '']);
  await js('desk.prompt.many()');
  assert.deepEqual([await words(SUM), (await ticked()).length], [['4 món, 8 ảnh, khoảng 2 phút'], 4]);
  assert.equal(await js(`document.querySelector('.prompt :is(.prompt-go, .prompt-pick button, .many input, .many .btn):enabled')`), null);
  await page.key('Enter');
  await page.click('.prompt-go');
  await page.sleep(100);
  assert.deepEqual([await requests(), await js('store.get().notices.length')], [before, 0]);
  await page.key('Escape');
  assert.equal(await isOpen(), false);
}, 'reading');

act('in a low window the table gives way, never the bars', async () => {
  await js('desk.prompt.many()');
  await page.click('.many-which');
  await press('60 món của board');
  const heights = () => js<[number, number, number]>(`(() => {
    const [top, box] = ['.top', '.prompt'].map((at) => document.querySelector(at).getBoundingClientRect());
    return [box.top - top.bottom, document.querySelector('.many-list').offsetHeight, innerHeight - box.bottom]; })()`);
  const [, whole] = await heights();
  await page.type(` ${'một vật duy nhất ở giữa, không có chữ, '.repeat(16)}`);
  const [gap, low, below] = await heights();
  assert.ok(gap >= 8 && below === 16 && low < whole && low > 50, `${gap} ${low} of ${whole} ${below}`);
  assert.equal(await js(`(() => { const e = document.querySelector('.prompt'); return e.scrollHeight - e.clientHeight; })()`), 0);
}, 'items=60', [560, 600]);
