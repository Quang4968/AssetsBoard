/** The box about chosen pictures after its request was made: what it says, and what asks for more. */
import assert from 'node:assert/strict';
import { act, ASKED, asked, begin, choose, compose, hold, into, isOpen, isWriting, js, last, letGo, page, press, requests, see, text, type, words } from './promptpage.ts';

const LINE = '.prompt-line';
const copied = (count: number) => see(`copied.length === ${count}`, `request ${count}`);
/** Chooses these pictures and asks for a change of them. */
const send = async (wish: string, ...ids: string[]) => {
  await choose(...ids);
  await begin();
  await page.type(wish);
  await page.key('Enter');
  await copied(1);
};

act('asked for, it says so: Enter does nothing more, only the button makes the same again', async () => {
  const before = await requests();
  await send('đổi nơ', 'v1x0');
  assert.deepEqual([await last(), await isOpen(), await text(), await isWriting()], [ASKED, true, 'đổi nơ', true]);
  for (let n = 0; n < 3; n++) await page.key('Enter');
  await page.sleep(150);
  assert.equal(await requests(), before + 1);
  await press('Tạo thêm lần nữa');
  await copied(2);
  await page.key('Enter');
  await page.sleep(150);
  assert.deepEqual([await requests(), await last(), await isWriting()], [before + 2, ASKED, true]);
});

act('a letter more and it is another request, half a word of an input method is none', async () => {
  const before = await requests();
  await send('đổi nơ', 'v1x0');
  await page.key('x');
  assert.deepEqual(await last(), ['2 ảnh, khoảng 2 phút', 'Chép yêu cầu']);
  await page.key('Enter');
  await copied(2);
  assert.deepEqual([(await asked()).map(({ wish }) => wish), await last()], [['đổi nơx', 'đổi nơx'], ASKED]);
  await page.send('Input.imeSetComposition', { text: ' đo', selectionStart: 3, selectionEnd: 3 });
  await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13 });
  await page.sleep(100);
  assert.equal(await requests(), before + 2);
  await compose(' đo', ' đỏ');
  await page.key('Enter');
  await copied(3);
  assert.equal((await asked())[0]!.wish, 'đổi nơx đỏ');
});

act('drawn in another way it can be asked for again, and a press on what holds already changes nothing', async () => {
  await send('đổi nơ', 'v1x0', 'v2x0');
  await press('Từng ảnh');
  assert.deepEqual(await last(), ASKED);
  await press('Gộp thành một');
  assert.deepEqual(await last(), ['2 ảnh, khoảng 2 phút', 'Chép yêu cầu']);
  await page.key('Enter');
  await copied(2);
  assert.deepEqual((await asked()).map(({ also }) => also), [['v2x0'], ['v2x0']]);
  await press('2 bản');
  await press('3 bản');
  assert.deepEqual(await last(), ['3 ảnh, khoảng 3 phút', 'Chép yêu cầu']);
  await page.key('Enter');
  await copied(3);
  assert.deepEqual([(await asked()).length, await last()], [3, ASKED]);
  await press('TidySort');
  await press('Phẳng, viền mảnh');
  assert.deepEqual(await last(), ['3 ảnh, khoảng 3 phút', 'Chép yêu cầu']);
  await page.key('Enter');
  await copied(4);
  assert.equal(await js('store.get().open.requests.at(-1).styleId'), 'phang-abcd');
});

act('taken back, the words can be sent again, and stay for another picture', async () => {
  const before = await requests();
  await send('đổi nơ', 'v1x0');
  await page.click('.top [aria-label^="Hoàn tác"]');
  await see(`store.get().open.requests.at(-1).shots.every(({ state }) => state === 'cancelled')`, 'it is given up');
  assert.deepEqual([await last(), await text()], [['2 ảnh, khoảng 2 phút', 'Chép yêu cầu'], 'đổi nơ']);
  await js(`document.querySelector('#prompt-text').focus()`);
  await page.key('Enter');
  await copied(2);
  assert.deepEqual([await requests(), await last()], [before + 2, ASKED]);
  // The same from the card of the open requests, or in another window.
  await js('store.stopRequest(store.get().open.requests.at(-1).id)');
  await choose('v3x0');
  assert.deepEqual([await isOpen(), await text()], [true, 'đổi nơ']);
});

act('another picture and back, or Escape: the words that were sent are gone, also when it took a while to write them', async () => {
  for (const isSlow of [false, true]) for (const leave of ['Escape', 'v2x0']) {
    await js('copied.length = 0');
    await choose('v1x0');
    await begin();
    await page.type('đổi nơ');
    if (isSlow) await hold();
    await page.key('Enter');
    await see(isSlow ? 'window.release' : 'copied.length === 1', 'the request');
    if (leave === 'Escape') await page.key('Escape'); else await choose(leave);
    if (isSlow) { await letGo(); await copied(1); await js('delete window.release'); }
    await choose('v1x0');
    assert.deepEqual([await text(), await words(LINE)], ['', ['Muốn đổi gì ở ảnh này? Nhấn R. Món mới cùng kiểu: M']], `${leave} ${isSlow}`);
  }
});

act('another value, number or name makes it another request, and what was asked for before is known again', async () => {
  const before = await requests();
  await choose('v1x0');
  await begin();
  await page.type('nơ <màu>');
  await into(0);
  await page.type('đỏ');
  await page.key('Enter');
  await page.key('Enter');
  await page.key('Enter');
  await copied(1);
  assert.deepEqual(await last(), ASKED);
  await into(1);
  await page.type('vàng');
  assert.deepEqual(await last(), ['2 ảnh, khoảng 2 phút', 'Chép yêu cầu'], 'one value more');
  for (let n = 0; n < 4; n++) await page.key('Backspace');
  assert.deepEqual(await last(), ASKED, 'an empty field is no value');
  await into(0);
  await js('document.activeElement.select()');
  await page.type('tím');
  assert.deepEqual(await last(), ['1 ảnh, khoảng 1 phút', 'Chép yêu cầu'], 'as many pictures, but of another colour');
  await press('Chép yêu cầu');
  await copied(2);
  assert.deepEqual([(await asked()).map(({ wish }) => wish), await last()], [['nơ tím'], ASKED]);
  await js('document.activeElement.select()');
  await page.type('đỏ');
  assert.deepEqual(await last(), ASKED, 'the first one is not forgotten');
  await press('1 bản');
  await press('2 bản');
  assert.deepEqual(await last(), ['2 ảnh, khoảng 2 phút', 'Chép yêu cầu']);
  assert.equal(await requests(), before + 2);
  await js(`desk.prompt.open('như @[v7x0]')`);
  await page.key('Enter');
  await copied(3);
  assert.deepEqual(await last(), ASKED);
  await page.key('Backspace');
  await type('@xe');
  await page.key('Enter');
  assert.deepEqual(await last(), ['2 ảnh, khoảng 2 phút', 'Chép yêu cầu'], 'another picture is named');
});

/** The first picture with a part outlined in this file. The part itself is a file of its own. */
const outlined = (file: string) => js(`(() => {
  const { pictures } = disk.boards.get('do-choi');
  pictures.set('images/${file}-trong.png', pictures.get('images/${file}.png'));
  desk.prompt.openFor({ picture: 'v0x0', file: '${file}.png' });
})()`);

act('the outlined part of a picture is one request, the whole picture another', async () => {
  await outlined('v0x1');
  await page.type('nơ đỏ');
  await page.key('Enter');
  await copied(1);
  assert.deepEqual([await last(), await js('store.get().open.requests.at(-1).shots.map(({ area }) => area)')], [ASKED, ['v0x1.png', 'v0x1.png']]);
  await outlined('v2x1');
  assert.equal(await text(), '', 'words that were sent have had their day');
  await page.type('nơ đỏ');
  assert.deepEqual(await last(), ['2 ảnh, khoảng 2 phút', 'Chép yêu cầu']);
  await page.key('Enter');
  await copied(2);
  await js(`document.querySelector('.prompt [aria-label="Bỏ vùng khoanh, vẽ lại cả ảnh"]').click()`);
  assert.deepEqual(await last(), ['2 ảnh, khoảng 2 phút', 'Chép yêu cầu']);
});

act('words that were not sent stay when a part of the picture was outlined for them', async () => {
  await choose('v0x0');
  await begin();
  await page.type('nơ đỏ');
  await outlined('v0x1');
  assert.deepEqual([await isOpen(), await text(), await isWriting()], [true, 'nơ đỏ', true]);
});

act('Enter, a letter, and Enter again while the first request is still being written: the second one waits and goes out', async () => {
  const before = await requests();
  await choose('v1x0');
  await begin();
  await page.type('đổi nơ');
  await hold();
  await page.key('Enter');
  await see('window.release', 'the first one on its way');
  await type('x');
  assert.deepEqual(await last(), ['2 ảnh, khoảng 2 phút', 'Chép yêu cầu'], 'this one was not asked for yet');
  await page.key('Enter');
  await page.key('Enter');
  assert.equal((await last())[1], 'Đang soạn', 'it says that it goes');
  assert.equal(await requests(), before);
  await letGo();
  await copied(2);
  assert.deepEqual(await js(`store.get().open.requests.slice(${before}).map(({ shots }) => shots[0].wish)`), ['đổi nơ', 'đổi nơx']);
  assert.deepEqual([await last(), await text(), await isOpen()], [ASKED, 'đổi nơx', true]);
});

act('the same with a list of items: each is written in the sentence it was sent with, and typing goes on', async () => {
  const before = await requests();
  await js(`desk.prompt.many(['i14'])`);
  await type(' a');
  // The sentence itself is saved first, and only then the request is put together.
  await js(`{ let first = true; disk.before = (call) => { if (!call.startsWith('saveBoard') || !first) return undefined; first = false; return new Promise((done) => { window.release = done; }); }; }`);
  await page.key('Enter');
  await see('window.release', 'the first one on its way');
  await type('b');
  await page.key('Enter');
  await type('c');
  assert.equal(await js('store.get().open.board.template'), '<tên>, <mô tả> a', 'the board keeps the sentence as long as it is needed');
  await js('release()');
  await copied(2);
  const prompts = await js<string[]>(`store.get().open.requests.slice(${before}).map(({ shots }) => shots[0].prompt.split('. ')[0])`);
  assert.deepEqual(prompts, ['Radio cũ, vỏ gỗ, núm đồng a', 'Radio cũ, vỏ gỗ, núm đồng ab']);
  await see(`store.get().open.board.template === '<tên>, <mô tả> abc'`, 'the board has what was typed last');
  assert.deepEqual([await isOpen(), await text()], [true, '<tên>, <mô tả> abc']);
});

act('when the first one cannot be written the person is told, and the second one goes out all the same', async () => {
  const before = await requests();
  await choose('v1x0');
  await begin();
  await page.type('đổi nơ');
  await js(`{ let first = true; disk.before = (call) => { if (!call.startsWith('saveRequest') || !first) return undefined; first = false; return new Promise((_, fail) => { window.release = () => fail(new Error('Ổ đĩa đầy.')); }); }; }`);
  await page.key('Enter');
  await see('window.release', 'the first one on its way');
  await type('x');
  await page.key('Enter');
  await js('release()');
  await copied(1);
  assert.deepEqual([await requests(), (await asked())[0]!.wish, await last()], [before + 1, 'đổi nơx', ASKED]);
  assert.equal(await js(`store.get().notices.some(({ text }) => text.includes('Ổ đĩa đầy.'))`), true);
  await page.key('Backspace');
  assert.deepEqual(await last(), ['2 ảnh, khoảng 2 phút', 'Chép yêu cầu'], 'the first one was never made');
});

act('undo in the text is for the request only as long as nobody has typed since', async () => {
  const states = () => js<string[]>('store.get().open.requests.at(-1).shots.map(({ state }) => state)');
  await send('đổi nơ', 'v1x0');
  await type('x');
  await page.key('Backspace');
  assert.deepEqual(await last(), ASKED, 'the same words as before');
  await page.key('z', { mods: 'meta' });
  assert.deepEqual(await states(), ['waiting', 'waiting'], 'typing was the last thing, not asking');
  await page.click('.top [aria-label^="Hoàn tác"]');
  assert.deepEqual(await states(), ['cancelled', 'cancelled']);
});

act('undo and redo in the text take the request back and bring it again, also when one of its pictures was there by then', async () => {
  const states = () => js<string[]>('store.get().open.requests.at(-1).shots.map(({ state }) => state)');
  const [undo, redo] = [() => page.key('z', { mods: 'meta' }), () => page.key('z', { mods: ['meta', 'shift'] })];
  await send('đổi nơ', 'v1x0');
  for (let twice = 0; twice < 2; twice++) {
    await undo();
    assert.deepEqual(await states(), ['cancelled', 'cancelled']);
    await redo();
    assert.deepEqual([await states(), await last()], [['waiting', 'waiting'], ASKED]);
  }
  await js(`{ const [{ file }] = store.get().open.requests.at(-1).shots; const [picture] = disk.boards.get('do-choi').pictures.values();
    disk.emit({ type: 'inbox', slug: 'do-choi', file: disk.drop('do-choi', file, picture) }); }`);
  await see(`store.get().open.requests.at(-1).shots[0].state === 'done'`, 'the first picture');
  await js(`document.querySelector('#prompt-text').focus()`);
  await undo();
  assert.deepEqual(await states(), ['done', 'cancelled']);
  await redo();
  assert.deepEqual(await states(), ['done', 'waiting']);
  assert.equal(await text(), 'đổi nơ');
});

act('a second list that waits when another board is opened is not sent there: the person is told', async () => {
  const before = await requests();
  await js(`desk.prompt.many(['i14'])`);
  await js(`{ const send = store.sendToChat; store.sendToChat = (line) => new Promise((done) => { window.release = () => done(send(line)); }); }`);
  await page.key('Enter');
  await see('window.release', 'the first line is on its way to the chat');
  await js(`desk.prompt.many(['i15'])`);
  await page.key('Enter');
  await js(`store.openBoard('phong-ngu')`);
  await see(`store.get().open.slug === 'phong-ngu'`, 'the other board');
  await js('release()');
  await see(`store.get().notices.some(({ text }) => text === 'Đã sang board khác nên yêu cầu sau cùng chưa được gửi. Mở lại board đó rồi gửi lại.')`, 'the notice');
  assert.equal(await requests(), 0);
  await js(`store.openBoard('do-choi')`);
  await see(`store.get().open.slug === 'do-choi'`, 'the first board');
  assert.equal(await requests(), before + 1);
});
