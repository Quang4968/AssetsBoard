/** The box and the canvas when something else happens in between: another board, another window, pictures that come, a page that is loaded anew. */
import assert from 'node:assert/strict';
import { act, choose, isOpen, isWriting, js, page, see, text } from './promptpage.ts';

const LINE = '.prompt-line';
const FIELD = `document.querySelector('#prompt-text')`;
/** All that stands there is replaced. */
const instead = async (words: string) => { await js(`${FIELD}.select()`); await page.type(words); };
/** A picture out of the clipboard, where the keyboard is. */
const pastePicture = () => js(`(async () => { const canvas = new OffscreenCanvas(60, 60); canvas.getContext('2d').fillRect(10, 10, 30, 30);
  const clip = new DataTransfer(); clip.items.add(new File([await canvas.convertToBlob()], 'a.png', { type: 'image/png' }));
  document.activeElement.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: clip })); })()`);
const added = () => see(`store.get().notices.some(({ text }) => text.startsWith('Đã thêm 1 ảnh'))`, 'the picture is there');

act('words that made way for the list do not come up on another board', async () => {
  await page.click(LINE);
  await page.type('gấu cho phòng khách');
  await page.key('Escape');
  await page.click('.prompt-lots');
  await instead('thỏ');
  await page.key('Escape');
  await js(`store.openBoard('phong-ngu')`);
  await page.click(LINE);
  await page.type('cái ghế');
  await page.key('Enter');
  await see('copied.length === 1 && !desk.prompt.isOpen()', 'the request');
  assert.equal(await text(), '');
  await js(`store.openBoard('do-choi')`);
  await see(`${FIELD}.value === 'thỏ'`, 'what was typed on the first one');
});

act('a sentence that another window wrote meanwhile is not taken back with the own one', async () => {
  const other = '<tên>, <mô tả>, câu mới';
  await page.click(LINE);
  await page.type('Vẽ <tên>');
  await js('store.flush()');
  await js(`(() => { const a = disk.boards.get('do-choi'); a.board = { ...a.board, template: ${JSON.stringify(other)} }; emit({ type: 'changed', slug: 'do-choi' }); })()`);
  await see(`store.get().open.board.template === ${JSON.stringify(other)}`, 'the other sentence');
  await js(`${FIELD}.select()`);
  await page.key('Backspace');
  assert.equal(await js('store.get().open.board.template'), other);
});

act('a picture that is pasted into the open box goes to the board, and the next letters into the box', async () => {
  await choose('v1x0');
  await page.key('r');
  await pastePicture();
  await added();
  assert.deepEqual([await isOpen(), await isWriting(), await js('store.get().view.chosen')], [true, true, ['v1x0']]);
  for (const key of 'xanh') await page.key(key);
  assert.equal(await text(), 'xanh');
});

act('pictures that take long to come leave the choice to a person who has gone on', async () => {
  await js(`disk.before = (call) => (call.startsWith('putPicture') ? new Promise((done) => { (window.held ??= []).push(done); }) : undefined)`);
  await choose('v5x0');
  await js('desk.canvas.focus()');
  await pastePicture();
  await see('window.held?.length', 'it is being added');
  await choose('v1x0');
  await js('disk.before = () => undefined; for (const go of held) go()');
  await added();
  assert.deepEqual(await js('store.get().view.chosen'), ['v1x0']);
});

act('with the names hidden no name comes up under the pointer', async () => {
  await js('store.setView({ names: false })');
  const [x, y] = await js<[number, number]>(`(({ x, y, width, height }) => [x + width / 2, y + height / 2])(document.querySelector('.tile[data-id="v1x1"]').getBoundingClientRect())`);
  await page.move(x, y);
  await see(`document.querySelector('.tile[data-id="v1x1"].hovered .tile-name')`, 'the pointer is on it');
  assert.equal(await js(`document.querySelector('.tile[data-id="v1x1"] .tile-name').checkVisibility()`), false);
});

act('a board is found again at the same point, however often the page is loaded', async () => {
  const at = () => js<string>('[...desk.canvas.middle(), desk.canvas.scale()].map((one) => Math.round(one * 10)).join()');
  await page.wheel(700, 400, 180, 130);
  await page.sleep(600);
  const left = await at();
  for (let n = 0; n < 3; n++) {
    await js('window.ready = false');
    await page.send('Page.reload');
    await see('window.ready === true', 'the page is there', 20_000);
    await page.sleep(600);
    assert.equal(await at(), left);
  }
});
