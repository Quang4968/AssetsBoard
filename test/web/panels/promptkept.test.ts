/** Words that are typed at the bottom and not sent: where they wait, when they are back, and what they leave alone. */
import assert from 'node:assert/strict';
import { act, begin, choose, compose, goTo, hold, isOpen, js, letGo, page, press, requests, see, text, type, words } from './promptpage.ts';

const LINE = ['.prompt-line'] as const;
const OWN = '<tên>, <mô tả>';
const isTable = () => js<boolean>(`document.querySelector('.many').checkVisibility()`);
const sentence = () => js<string>('store.get().open.board.template');
const saved = () => js<string>(`await store.flush(), disk.boards.get('do-choi').board.template`);

act('a mark that is typed and deleted again leaves the sentence of the board as it was', async () => {
  await begin();
  for (let twice = 0; twice < 2; twice++) {
    await type('ve <ten>');
    assert.deepEqual([await isTable(), await sentence()], [true, 've <ten>']);
    await page.key('Backspace');
    assert.deepEqual([await isTable(), await sentence()], [false, OWN]);
    for (let n = 0; n < 7; n++) await page.key('Backspace');
  }
  // With an input method the mark is there before its word is whole.
  await compose('<t', '<te', '<tê', '<tên');
  await compose('>', '> đ', '> đỏ');
  assert.equal(await sentence(), '<tên> đỏ');
  for (let n = 0; n < 4; n++) await page.key('Backspace');
  await page.key('Escape');
  assert.deepEqual([await words(...LINE), await sentence(), await saved()], [['<tên'], OWN, OWN]);
  await press('Tạo cả loạt');
  assert.equal(await text(), OWN);
});

act('also when another board was open before it was deleted', async () => {
  await begin();
  await type('ve <ten>');
  await goTo('phong-ngu');
  assert.equal(await sentence(), OWN);
  await goTo('do-choi');
  await begin();
  assert.equal(await text(), 've <ten>');
  for (let n = 0; n < 8; n++) await page.key('Backspace');
  assert.deepEqual([await text(), await sentence(), await saved()], ['', OWN, OWN]);
});

act('a sentence that was brought back goes when it is put away as it came, and stays when it was changed', async () => {
  await choose('v1x1');
  await page.key('l');
  const own = await text();
  assert.ok(own.length > 3, own);
  await page.key('Escape');
  await choose('v3x0');
  await page.key('r');
  assert.equal(await text(), '', 'nobody typed these words for another picture');
  await page.key('Escape');
  await choose('v1x1');
  await page.key('l');
  await page.type(', to hơn');
  await page.key('Escape');
  await page.key('r');
  assert.equal(await text(), `${own}, to hơn`);
});

act('also when the table of items was opened in between, but not when a part was outlined for it', async () => {
  await choose('v1x1');
  await page.key('l');
  await js(`desk.prompt.many(['i3'])`);
  await page.key('Escape');
  await choose('v3x0');
  await page.key('r');
  assert.equal(await text(), '');
  await page.key('Escape');
  await choose('v1x1');
  await page.key('l');
  const own = await text();
  await js(`{ const { pictures } = disk.boards.get('do-choi'); const any = pictures.get('images/' + store.get().open.items[0].variants[0].file);
    for (const name of ['vung-1.png', 'vung-1-trong.png']) pictures.set('images/' + name, any);
    desk.prompt.openFor({ picture: 'v1x1', file: 'vung-1.png' }); }`);
  await page.key('Escape');
  await page.key('r');
  assert.equal(await text(), own, 'the outline waits with its words');
});

act('words that were not sent are back when a sentence that was brought over them is put away', async () => {
  await choose('v3x0');
  await page.key('r');
  await page.type('màu đỏ hơn');
  await page.key('Escape');
  await choose('v1x1');
  await page.key('l');
  assert.notEqual(await text(), 'màu đỏ hơn');
  await page.key('Escape');
  await choose('v3x0');
  await page.key('r');
  assert.equal(await text(), 'màu đỏ hơn');
});

act('the same when there is no sentence to bring back, and after another board was open meanwhile', async () => {
  await choose('v3x0');
  await page.key('r');
  await page.type('màu đỏ hơn');
  await page.key('Escape');
  // Nobody typed anything for this picture, and its item has no name either.
  await js(`store.editItem('i1', { name: '', note: '' })`);
  await choose('v1x0');
  await page.key('l');
  assert.equal(await text(), '');
  await page.key('Escape');
  assert.equal(await text(), 'màu đỏ hơn');
  await choose('v1x1');
  await page.key('l');
  await page.type(', to hơn');
  await goTo('phong-ngu');
  assert.equal(await text(), '');
  await goTo('do-choi');
  await begin();
  await js(`document.querySelector('#prompt-text').select()`);
  await page.key('Backspace');
  await page.key('Escape');
  assert.equal(await text(), 'màu đỏ hơn');
});

act('words for a new item are back when the table is folded, and when it is sent', async () => {
  await begin();
  await page.type('gấu trúc bông');
  await page.key('Escape');
  await press('Tạo cả loạt');
  assert.equal(await text(), OWN);
  await page.key('Escape');
  assert.deepEqual(await words(...LINE), ['gấu trúc bông']);
  await press('Tạo cả loạt');
  await page.key('Enter');
  await see('copied.length === 1 && !desk.prompt.isOpen()', 'the request');
  assert.deepEqual([await words(...LINE), await sentence()], [['gấu trúc bông'], OWN]);
  await begin();
  await page.key('Enter');
  await see('copied.length === 2 && !desk.prompt.isOpen()', 'the new item');
  await press('Tạo cả loạt');
  await page.key('Escape');
  assert.notDeepEqual(await words(...LINE), ['gấu trúc bông'], 'once they are sent they are gone');
});

act('words for a picture are back after N, whatever P opened in between', async () => {
  await choose('v1x0');
  await js(`desk.canvas.focus()`);
  await page.key('r');
  await page.type('to hơn');
  await page.key('Escape');
  await page.key('n');
  assert.deepEqual([await text(), await js(`document.querySelectorAll('.many tr[data-id] input:checked').length`)], [OWN, 1]);
  await page.key('Escape');
  await page.key('p');
  await see(`document.activeElement.matches('.items-card')`, 'the list');
  await page.key('Escape');
  await page.key('r');
  assert.deepEqual([await isOpen(), await text()], [true, 'to hơn']);
});

act('words for a new item outlast a look at a picture, and never show up on another board', async () => {
  await begin();
  await page.type('gấu trúc bông');
  await page.key('Escape');
  await press('Tạo cả loạt');
  await js(`desk.act.again(['v1x0'])`);
  assert.equal(await text(), '');
  await page.key('Escape');
  assert.deepEqual(await words(...LINE), ['gấu trúc bông']);
  await press('Tạo cả loạt');
  await js(`desk.act.again(['v1x0'])`);
  await page.type('to hơn');
  await goTo('phong-ngu');
  await press('Tạo cả loạt');
  await page.key('Escape');
  assert.deepEqual(await words(...LINE), [`Cả loạt: ${OWN}`]);
  await goTo('do-choi');
  assert.deepEqual(await words(...LINE), ['to hơn']);
});

act('while another window writes the project the words wait, and nothing is sent', async () => {
  const before = await requests();
  await choose('v1x0');
  await begin();
  await page.type('to hơn');
  await js(`disk.emit({ type: 'writer', writer: false })`);
  await see(`document.querySelector('#prompt-text').readOnly`, 'only to look at');
  await type('xa');
  await page.key('Enter');
  await page.sleep(100);
  assert.deepEqual([await text(), await requests(), await js(`document.querySelector('.prompt-go').disabled`)], ['to hơn', before, true]);
  await js(`disk.emit({ type: 'writer', writer: true })`);
  await see(`!document.querySelector('#prompt-text').readOnly`, 'ours again');
  await page.key('Enter');
  await see('copied.length === 1', 'the request');
  assert.equal(await requests(), before + 1);
});

act('words that are being sent do not come back, neither after the table nor after another board', async () => {
  for (const away of ['the table', 'another board']) {
    await js('copied.length = 0');
    await begin();
    await page.type('gấu trúc bông');
    await hold();
    await page.key('Enter');
    await see('window.release', 'the request on its way');
    if (away === 'the table') { await page.key('Escape'); await press('Tạo cả loạt'); } else await js(`void store.openBoard('phong-ngu')`);
    await letGo();
    await see('copied.length === 1', 'it is made');
    await js('delete window.release');
    if (away === 'the table') await page.key('Escape'); else { await see(`store.get().open.slug === 'phong-ngu'`, away); await goTo('do-choi'); }
    assert.notDeepEqual(await words(...LINE), ['gấu trúc bông'], away);
    assert.equal(await js(`store.get().open.items.filter(({ name }) => name === 'Gấu trúc bông').length`), away === 'the table' ? 1 : 2, 'each was made once');
    await js(`desk.prompt.open(''); desk.prompt.fold()`);
  }
});
