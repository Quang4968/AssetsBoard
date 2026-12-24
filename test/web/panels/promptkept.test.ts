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
  assert.deepEqual(await words(...LINE), [OWN]);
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
