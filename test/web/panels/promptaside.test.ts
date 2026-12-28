/** Words that wait: put aside for a batch, or sent in vain. Whoever typed them gets each of them back, one by one. */
import assert from 'node:assert/strict';
import { act, begin, choose, isWriting, js, last, page, press, see, text, words } from './promptpage.ts';

const NEXT = { mods: process.platform === 'darwin' ? 'meta' : 'ctrl' } as const;
const SINGLE = 'Gõ mô tả một món';
const note = async () => (await words('.prompt-note')).join();
const clear = async () => { await js(`document.querySelector('#prompt-text').select()`); await page.key('Backspace'); };
/** Nothing that is asked for gets to the disk, once `letGo` is called. */
const refuse = () => js(`{ const gate = new Promise((done) => { window.letGo = done; }); disk.before = (call) => (call.startsWith('saveRequest') ? gate.then(() => { throw new Error('Ổ đĩa đã đầy.'); }) : undefined); }`);

act('into a batch twice and out again: both sentences are still there', async () => {
  await begin();
  await page.type('con hươu sừng to');
  await page.key('Escape');
  await press('Tạo cả loạt');
  await page.type(' con nai nhỏ');
  await press(SINGLE);
  assert.equal(await text(), 'con nai nhỏ');
  await page.key('Escape');
  await press('Tạo cả loạt');
  await press(SINGLE);
  assert.equal(await text(), 'con nai nhỏ');
  await clear();
  await page.key('Escape');
  assert.deepEqual(await words('.prompt-line'), ['con hươu sừng to']);
});

act('items that could not be sent are named at once, and come back one by one, each as it was typed', async () => {
  await refuse();
  await begin();
  await page.type('bướm đêm');
  await page.key('Enter', NEXT);
  await page.type('ong mật');
  await page.key('Enter');
  await page.type('kiến lửa');
  await js('letGo()');
  await see(`document.querySelector('.prompt-note').innerText.includes('ong mật')`, 'the note');
  await js('disk.before = () => undefined');
  assert.deepEqual([await text(), await note()], ['kiến lửa', 'Chưa gửi được: “bướm đêm” và “ong mật”. Lấy lại']);
  await press('Lấy lại');
  assert.deepEqual([await text(), await note(), await isWriting()], ['bướm đêm', 'Chưa gửi được: “ong mật” và “kiến lửa”. Lấy lại', true], 'what stood there waits in the line');
  await page.key('Enter');
  await see(`store.get().open.items.at(-1).name === 'Bướm đêm'`, 'the first item, by itself');
  await press('Lấy lại');
  await page.key('Enter');
  await see(`store.get().open.items.at(-1).name === 'Ong mật'`, 'the second');
  await press('Lấy lại');
  assert.deepEqual([await text(), await note()], ['kiến lửa', '']);
});

act('while a table is there nobody is asked for a single item, and the words are back when it is put away', async () => {
  await refuse();
  await begin();
  await page.type('bướm đêm');
  await page.key('Enter', NEXT);
  await page.type('ong mật');
  await js('letGo(); disk.before = () => undefined;');
  await see(`document.querySelector('.prompt-note').innerText.includes('bướm đêm')`, 'the note');
  await js('desk.prompt.many()');
  assert.equal(await note(), '');
  await page.key('Escape');
  assert.deepEqual(await words('.prompt-line'), ['ong mật']);
  await begin();
  assert.equal(await note(), 'Chưa gửi được: “bướm đêm”. Lấy lại');
});

act('what was sent and could not be drawn is not said to be on its way', async () => {
  await begin();
  await page.type('vua sư tử');
  await page.key('Enter', NEXT);
  await see(`document.querySelector('.prompt-sum').textContent.startsWith('Đã nhờ vẽ')`, 'that it is on its way');
  await js(`agent({ fail: 99, pause: 0 })`);
  await see(`store.get().open.requests.at(-1).shots.every(({ state }) => state === 'failed')`, 'the refusal');
  await see(`document.querySelector('.prompt-sum').textContent === ''`, 'nothing more about it');
  assert.equal((await last())[0], '');
});

act('a button on the canvas that brings a picture back leaves the keyboard in the open box', async () => {
  await js(`{ disk.trash.set('x.png', disk.boards.get('do-choi').pictures.get('images/v1x0.png')); disk.boards.get('do-choi').missing = [{ file: 'v1x0.png', hasSmall: true, original: 'x.png' }]; disk.emit({ type: 'changed', slug: 'do-choi' }); }`);
  await see(`store.get().open.missing.length === 1`, 'the missing file');
  await choose('v1x0');
  await begin();
  await page.type('thêm chuông');
  const state = () => js<string>(`store.get().open.items.flatMap(({ variants }) => variants).find(({ id }) => id === 'v1x0').state`);
  const before = await state();
  await press('Khôi phục ảnh', '.tile button');
  assert.equal(await isWriting(), true);
  await page.type(' kx');
  assert.deepEqual([await text(), await state()], ['thêm chuông kx', before]);
});

act('and with the box folded the canvas has it, as ever', async () => {
  await see(`[...document.querySelectorAll('.tile button')].some((one) => one.textContent.startsWith('Thử lại'))`, 'a frame that failed');
  await js(`desk.canvas.look([...document.querySelectorAll('.tile.failed')].map((one) => one.dataset.id))`);
  await js(`[...document.querySelectorAll('.tile button')].find((one) => one.textContent.startsWith('Thử lại')).click()`);
  assert.equal(await js(`document.activeElement === document.querySelector('.canvas')`), true);
});
