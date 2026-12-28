/** Naming pictures with `@` in the box, with real keys and clicks. */
import assert from 'node:assert/strict';
import {
  act, asked, begin, caret, choose, compose, goTo, isOpen, isWriting, js, listed, marked, page, renamedElsewhere, requests, see, text, type, undo, words,
} from './promptpage.ts';

const sentence = () => js<string>('store.get().open.board.template');
const named = () => js<string[][]>('store.get().open.requests.at(-1).shots.map(({ named }) => named)');
const put = (before: string, after = '') => js(`desk.prompt.open(${JSON.stringify(before + after)}); document.querySelector('#prompt-text').setSelectionRange(${before.length}, ${before.length})`);

act('@ opens the pictures, letters find one, and Enter writes its name without sending anything', async () => {
  const before = await requests();
  await begin();
  await type('ghe @');
  assert.deepEqual((await listed())!.slice(0, 3), ['> Gấu bông bản 1', 'Gấu bông bản 2', 'Lọ thuỷ tinh bản 1']);
  await type('den');
  assert.deepEqual(await listed(), ['> Đèn bàn bản 1']);
  await page.key('Enter');
  assert.deepEqual([await text(), await caret(), await listed(), await marked(), await isWriting()], ['ghe @Đèn bàn 1 ', [15, 15], null, ['@Đèn bàn 1'], true]);
  await type('cao hon');
  assert.equal(await listed(), null, 'behind a name the sentence goes on');
  assert.equal(await requests(), before);
  await page.key('Enter');
  await see('copied.length === 1', 'the request');
  assert.deepEqual([(await asked())[0]!.wish, await named()], ['ghe @[v7x0] cao hon', [['v7x0'], ['v7x0']]]);
  assert.deepEqual(await js(`(({ name, note }) => [name, note])(store.get().open.items.at(-1))`), ['Ghe', 'ghe Đèn bàn cao hon'], 'people read a name also in the list of items');
});

act('arrows go round, Tab takes, and so does a click, which leaves the keyboard in the text', async () => {
  await choose('v3x1');
  await begin();
  await type('@');
  assert.deepEqual((await listed())!.slice(0, 2), ['> Phới đánh trứng bản 2', 'Gấu bông bản 1'], 'the chosen one comes first');
  for (const key of ['ArrowDown', 'ArrowDown', 'ArrowUp']) await page.key(key);
  await page.key('Tab');
  assert.deepEqual([await text(), await isWriting()], ['@Gấu bông 1 ', true]);
  await type('@xe');
  await page.click('.mentions > li');
  assert.deepEqual([await text(), await listed(), await isWriting()], ['@Gấu bông 1 @Xe gỗ 1 ', null, true]);
  await type('@');
  await page.key('ArrowUp');
  assert.equal((await listed())!.at(-1), '> Ấm nước bản 1', 'one up from the first is the last');
});

act('Escape closes the list alone, and it stays away until another @ is typed', async () => {
  await begin();
  await type('a @g');
  await page.key('Escape');
  assert.deepEqual([await listed(), await isOpen()], [null, true]);
  await type('a');
  assert.equal(await listed(), null);
  await type(' @l');
  assert.equal((await listed())!.length, 3);
  await page.key('Escape');
  for (const key of ['Backspace', 'Backspace', '@']) await page.key(key);
  assert.equal((await listed())![0], '> Gấu bông bản 1', 'also at the very same place');
  await page.key('Escape');
  await page.key('Escape');
  assert.equal(await isOpen(), false, 'the next one is for the box');
});

act('one Backspace takes the whole name away, and undo brings it back', async () => {
  await begin();
  await type('a @gau');
  await page.key('Enter');
  await page.key('Backspace');
  assert.equal(await text(), 'a ', 'right after it was written its blank goes too');
  await undo();
  assert.deepEqual([await text(), await marked()], ['a @Gấu bông 1 ', ['@Gấu bông 1']]);
  await js(`document.querySelector('#prompt-text').setSelectionRange(99, 99)`);
  await type('x');
  await page.key('Backspace');
  await page.key('Backspace');
  assert.deepEqual([await text(), await listed()], ['a @Gấu bông 1', null], 'later a blank is a blank');
  await page.key('Backspace');
  assert.equal(await text(), 'a ');
  await put('a ', '@Gấu bông 1 b');
  await page.key('Delete');
  assert.equal(await text(), 'a  b');
  await put('a @Gấu bông 1');
  await page.key('Backspace', { mods: 'shift' });
  assert.equal(await text(), 'a @Gấu bông ', 'letter by letter for whoever wants that');
});

act('undo takes back a name that was chosen', async () => {
  await begin();
  await type('a @gau');
  await page.key('Enter');
  await undo();
  assert.deepEqual([await text(), await marked()], ['a @gau', []]);
});

act('in the middle of a text the name fits in: one blank, and none before a comma', async () => {
  await put('giống ', ', to hơn');
  await type('@lo 2');
  await page.key('Enter');
  assert.deepEqual([await text(), await caret()], ['giống @Lọ thuỷ tinh 2, to hơn', [21, 21]]);
  await put('giống ', ', to hơn');
  await type('@gau');
  await page.key('Enter');
  assert.deepEqual([await text(), await listed()], ['giống @Gấu bông 1, to hơn', null], 'others would fit as well, but one was chosen');
  await page.key('Backspace');
  assert.equal(await text(), 'giống , to hơn');
  await put('giống ', ' và to hơn');
  await type('@xe');
  await page.key('Enter');
  assert.deepEqual([await text(), await caret()], ['giống @Xe gỗ 1 và to hơn', [15, 15]]);
});

act('a comma that is typed right behind a new name leaves no blank before it, and undo brings the blank back', async () => {
  await begin();
  await type('như @lo');
  await page.key('Enter');
  await type(',');
  assert.equal(await text(), 'như @Lọ thuỷ tinh 1,');
  await undo();
  assert.equal(await text(), 'như @Lọ thuỷ tinh 1 ');
  // Behind other words every blank is the person's own.
  await page.key('ArrowRight');
  await type('và , ');
  assert.equal(await text(), 'như @Lọ thuỷ tinh 1 và , ');
});

act('the list goes when the caret goes elsewhere, by a key or a press', async () => {
  await put('giống ', ' và to hơn');
  await type('@xe');
  await page.key('ArrowLeft');
  await see(`!document.querySelector('.mentions').checkVisibility()`, 'the list is gone');
  await page.key('ArrowRight');
  assert.equal(await listed(), null);
  await type(' g');
  assert.deepEqual(await listed(), ['> Xe gỗ bản 1'], 'and is back with the next letter');
  await page.click(60, 700);
  assert.deepEqual([await listed(), await isWriting()], [null, true]);
});

act('with an input method the list follows the word while it is underlined, and keys for the word are not for the list', async () => {
  await begin();
  await compose('giống ');
  await page.type('@');
  const underline = (word: string) => page.send('Input.imeSetComposition', { text: word, selectionStart: word.length, selectionEnd: word.length });
  await underline('g');
  await underline('gâ');
  await underline('gấu');
  assert.deepEqual(await listed(), ['> Gấu bông bản 1', 'Gấu bông bản 2']);
  for (const code of [13, 229]) await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: code === 13 ? 'Enter' : 'Process', code: 'Enter', windowsVirtualKeyCode: code });
  assert.deepEqual([await text(), (await listed())!.length], ['giống @gấu', 2]);
  await page.type('gấu');
  await page.key('ArrowDown');
  await page.key('Enter');
  assert.equal(await text(), 'giống @Gấu bông 2 ');
  await page.type('@');
  await underline('đè');
  await page.click('.mentions > li');
  await compose('v', 'và');
  assert.deepEqual([await text(), await marked()], ['giống @Gấu bông 2 @Đèn bàn 1 và', ['@Gấu bông 2', '@Đèn bàn 1']], 'a click takes one in the middle of a word');
});

act('letters that come faster than the page can draw still find the right one', async () => {
  await begin();
  const send = (key: string) => page.send('Input.dispatchKeyEvent', { type: 'keyDown', key, text: key === 'Enter' ? '\r' : key, windowsVirtualKeyCode: key === 'Enter' ? 13 : key.toUpperCase().charCodeAt(0) });
  await Promise.all([...'@den', 'Enter', ...'to', 'Enter'].map(send));
  await see('copied.length === 1', 'the request');
  assert.equal((await asked())[0]!.wish, '@[v7x0] to');
});

act('a name means its picture also when the item is called otherwise while somebody types', async () => {
  await begin();
  await type('nhu @gau');
  await page.key('Enter');
  await renamedElsewhere('i0', 'Thỏ bông');
  await renamedElsewhere('i5', 'Gấu bông');
  await type('to');
  assert.deepEqual([await text(), await marked()], ['nhu @Gấu bông 1 to', ['@Gấu bông 1']], 'nothing changes under the hands');
  await type(' @gau');
  await page.key('Enter');
  assert.equal(await text(), 'nhu @Thỏ bông 1 to @Gấu bông 1 ', 'two pictures never have the same name');
  await page.key('Enter');
  await see('copied.length === 1', 'the request');
  assert.equal((await asked())[0]!.wish, 'nhu @[v0x0] to @[v5x0]');
});

act('the sentence of the board keeps the picture itself, and words that wait for a board come back with its new name', async () => {
  await begin();
  await type('<ten> nhu @xe');
  await page.key('Enter');
  assert.deepEqual([await sentence(), await marked()], ['<ten> nhu @[v8x0] ', ['<ten>', '@Xe gỗ 1']]);
  await page.key('Escape');
  await renamedElsewhere('i8', 'Xe cứu hoả');
  assert.deepEqual(await words('.prompt-line'), ['Cả loạt: <ten> nhu @Xe cứu hoả 1']);
  await js(`desk.prompt.open('')`);
  await type('to nhu @xe');
  await page.key('Enter');
  await goTo('phong-ngu');
  await js(`disk.boards.get('do-choi').items.set('i8', { ...disk.boards.get('do-choi').items.get('i8'), name: 'Xe bus' })`);
  await goTo('do-choi');
  await begin();
  assert.deepEqual([await text(), await marked()], ['to nhu @Xe bus 1 ', ['@Xe bus 1']]);
});

act('a picture that is taken off the board is marked where it is named, and nothing is sent until it is gone from the text', async () => {
  await js(`desk.act.words('v0x0'); desk.prompt.open('đổi như @[v7x0] và @[v8x0]')`);
  assert.deepEqual(await marked(), ['@Đèn bàn 1', '@Xe gỗ 1']);
  await js(`store.removeItems(['i7'])`);
  await see(`document.querySelector('.prompt-go').disabled`, 'the button is off');
  assert.deepEqual([await marked(), await words('.prompt-sum')], [['?@Đèn bàn 1', '@Xe gỗ 1'], ['Có ảnh được nhắc bằng @ không còn trên board. Xoá chỗ nhắc đó rồi gõ lại.']]);
  await js('store.undo()');
  await see(`!document.querySelector('.prompt-go').disabled`, 'it is back');
  assert.deepEqual(await marked(), ['@Đèn bàn 1', '@Xe gỗ 1']);
});

act('where the browser refuses to write for the page the name comes all the same', async () => {
  await js('document.execCommand = () => false');
  await begin();
  await type('a @xe');
  await page.key('Enter');
  assert.deepEqual([await text(), await caret(), await marked()], ['a @Xe gỗ 1 ', [11, 11], ['@Xe gỗ 1']]);
  await page.key('Backspace');
  assert.equal(await text(), 'a ');
});

act('pictures of the style that do not go along any more are dim, and the button says why', async () => {
  const refs = () => js<string>(`[...document.querySelectorAll('.prompt-refs img')].map((one) => (getComputedStyle(one).opacity === '1' ? 'o' : '-')).join('')`);
  const title = () => js<string>(`document.querySelector('.prompt-style').title`);
  await choose('v0x0');
  await begin();
  assert.deepEqual([await refs(), await title()], ['ooo', 'Bộ phong cách: ảnh mẫu và quy tắc vẽ đi kèm mọi yêu cầu'], 'three and the picture itself are four');
  await type('nhu @[v0x0] ');
  await type('@lo');
  await page.key('Enter');
  assert.deepEqual([await refs(), await title()],
    ['oo-', 'Mỗi ảnh mới kèm được nhiều nhất 4 ảnh. Lần này có 2 ảnh của board nên chỉ gửi 2 ảnh mẫu đầu của bộ phong cách.'], 'the picture itself counts once');
  await type('@xe');
  await page.key('Enter');
  await type('@tach');
  await page.key('Enter');
  assert.deepEqual([await refs(), (await title()).includes('không gửi ảnh mẫu nào')], ['---', true]);
  await type('@khan');
  await page.key('Enter');
  assert.deepEqual(await words('.prompt-sum'), ['Ở đây nhắc được nhiều nhất 3 ảnh bằng @, đang nhắc 4. Bỏ bớt rồi thử lại.']);
  await js(`desk.prompt.open('')`);
  await choose('v0x0', 'v1x0', 'v2x0');
  assert.equal(await refs(), 'ooo', 'each by itself');
  await js(`desk.prompt.open('to hơn'); [...document.querySelectorAll('.prompt .seg button')].at(-1).click()`);
  assert.equal(await refs(), 'o--', 'all in one');
});
