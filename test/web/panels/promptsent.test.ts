/** The box about chosen pictures after its request was made: what it says, and what asks for more. */
import assert from 'node:assert/strict';
import { act, ASKED, asked, begin, choose, compose, hold, isOpen, isWriting, js, last, letGo, page, press, requests, see, text, words } from './promptpage.ts';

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
    assert.deepEqual([await text(), await words(LINE)], ['', ['Muốn đổi gì ở ảnh này? Nhấn R']], `${leave} ${isSlow}`);
  }
});
