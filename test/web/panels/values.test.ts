/** Marks of the person's own in the box, and the card where they get their values. With real keys and clicks. */
import assert from 'node:assert/strict';
import { act, asked, begin, choose, goTo, into, isOpen, isWriting, js, last, marked, page, paste, press, rows, see, text, type, values, words } from './promptpage.ts';

const CARD = '.values';
const count = () => words('.prompt-pick .dd[aria-label^="Số bản"]');
const board = () => js<number>('store.get().open.board.variants');
const isThere = () => js<boolean>(`document.querySelector('${CARD}').checkVisibility()`);
const fills = () => js<object[]>('store.get().open.requests.at(-1).shots.map(({ fill }) => fill)');

act('a mark of the own is one with its last bracket: it gets a colour, and a card asks for its values', async () => {
  await choose('v0x0');
  await begin();
  await type('no mau <mau');
  assert.deepEqual([await marked(), await isThere()], [[], false]);
  await type('>');
  assert.deepEqual([await marked(), await words('.values-head'), await values()], [['<mau>'], ['Mỗi giá trị ra một ảnh'], ['<mau> |  | ']]);
  assert.deepEqual(await last(), ['Điền giá trị cho <mau> rồi tạo ảnh.', 'Chép yêu cầu']);
  assert.deepEqual(await js(`[document.querySelector('.prompt-go').disabled, document.querySelector('.prompt-sum').className.includes('warn')]`), [true, false], 'nothing is wrong yet');
  await into(0);
  await page.type('đỏ');
  await into(1);
  await page.type('xanh lá');
  assert.deepEqual([await values(), (await last())[0]], [['<mau> | đỏ | >xanh lá'], '2 ảnh, khoảng 2 phút']);
  await press('Thêm giá trị');
  await page.type('vàng');
  assert.deepEqual([await values(), (await last())[0]], [['<mau> | đỏ | xanh lá | >vàng'], '3 ảnh, khoảng 3 phút']);
  await press('Chép yêu cầu');
  await see('copied.length === 1', 'the request');
  assert.deepEqual((await asked()).map(({ wish, from }) => [wish, from]), [['no mau đỏ', 'v0x0'], ['no mau xanh lá', 'v0x0'], ['no mau vàng', 'v0x0']]);
});

act('Enter goes from field to field, adds one behind the last, and from an empty last one back to the text', async () => {
  await begin();
  await page.type('cốc <màu>');
  await into(0);
  await page.type('đỏ');
  await page.key('Enter');
  assert.deepEqual(await values(), ['<màu> | đỏ | >']);
  await page.type('vàng');
  await page.key('Enter');
  assert.deepEqual(await values(), ['<màu> | đỏ | vàng | >']);
  await page.key('Enter');
  assert.deepEqual([await values(), await isWriting(), (await last())[0]], [['<màu> | đỏ | vàng | '], true, '2 ảnh, khoảng 2 phút'], 'an empty field is no value');
  await page.key('Enter');
  await see('copied.length === 1 && !desk.prompt.isOpen()', 'from the text Enter sends');
  assert.deepEqual((await asked()).map(({ wish }) => wish), ['cốc đỏ', 'cốc vàng']);
  assert.equal(await js('store.get().open.items.at(-1).name'), 'Cốc', 'the item is not called by the mark');
});

act('Enter in the text goes to the mark that has no value yet, and sends once each has one', async () => {
  await begin();
  await page.type('cốc <màu> bằng <chất>');
  await page.key('Enter');
  assert.deepEqual([await values(), await js('copied.length')], [['<màu> | > | ', '<chất> |  | '], 0]);
  await page.type('đỏ');
  await page.click('#prompt-text');
  await page.key('Enter');
  assert.deepEqual(await values(), ['<màu> | đỏ | ', '<chất> | > | ']);
  await page.type('sứ');
  await page.click('#prompt-text');
  await page.key('Enter');
  await see('copied.length === 1', 'the request');
  assert.deepEqual((await asked()).map(({ wish }) => wish), ['cốc đỏ bằng sứ']);
});

act('a list that is pasted into one field fills several, and undo takes them back', async () => {
  await begin();
  await page.type('cốc <màu>');
  await into(0);
  assert.equal(await paste('đỏ, xanh lá, vàng'), false, 'the page takes it');
  assert.deepEqual([await values(), (await last())[0]], [['<màu> | đỏ | xanh lá | >vàng'], '3 ảnh, khoảng 3 phút']);
  await page.key('z', { mods: 'meta' });
  assert.deepEqual(await values(), ['<màu> | > | ']);
  await page.type('đen');
  await page.key('End');
  await paste('tím\nnâu');
  assert.deepEqual(await values(), ['<màu> | đen | tím | >nâu'], 'what stood there stays');
  await into(1);
  await js('document.activeElement.select()');
  await paste('hồng\tcam');
  assert.deepEqual(await values(), ['<màu> | đen | hồng | >cam | nâu'], 'and what is selected makes way');
  assert.equal(await paste('nâu đất'), true, 'one value is pasted as anywhere');
  assert.equal(await isOpen(), true);
});

act('a field can be taken away again, with its button or with Backspace once it is empty, and brought back', async () => {
  await begin();
  await page.type('cốc <màu>');
  await into(0);
  await paste('đỏ, vàng, tím');
  await page.click('.values-one:nth-child(2) [aria-label="Bỏ giá trị này"]');
  assert.deepEqual([await values(), (await last())[0]], [['<màu> | >đỏ | tím'], '2 ảnh, khoảng 2 phút']);
  await page.key('z', { mods: 'meta' });
  assert.deepEqual(await values(), ['<màu> | đỏ | >vàng | tím']);
  await page.key('Backspace');
  assert.deepEqual(await values(), ['<màu> | đỏ | > | tím'], 'its value was selected, and is gone with the first one');
  await page.key('Backspace');
  assert.deepEqual(await values(), ['<màu> | >đỏ | tím']);
});

act('a long value ends with its field, the button that takes it away lies in there, and the next one follows right behind', async () => {
  await begin();
  await page.type('ghế <màu>');
  await into(0);
  await page.type('xanh lá cây đậm có viền vàng óng ánh như lụa');
  const [field, button, next] = await js<{ x: number; right: number }[]>(`[...document.querySelectorAll('.values-one:first-child > *, .values-one:nth-child(2)')].map((one) => one.getBoundingClientRect().toJSON())`);
  assert.ok(button!.right <= field!.right, `the field ends at ${field!.right}, its button at ${button!.right}`);
  assert.ok(next!.x - field!.right < 10, `${next!.x - field!.right} px behind it`);
});

act('with a mark of the own the number of versions is one of the box, without one that of the board', async () => {
  await js('store.setBoard({ variants: 3 })');
  await choose('v0x0');
  await begin();
  await page.type('nơ ');
  assert.deepEqual([await count(), (await last())[0]], [['3 bản'], '3 ảnh, khoảng 3 phút']);
  await page.type('<màu>');
  assert.deepEqual(await count(), ['1 bản']);
  await into(0);
  await paste('đỏ, vàng');
  await press('1 bản');
  await press('2 bản');
  assert.deepEqual([await count(), (await last())[0], await board()], [['2 bản'], '4 ảnh, khoảng 4 phút', 3], 'the board keeps its own');
  await js(`document.querySelector('#prompt-text').focus()`);
  await page.key('Backspace');
  assert.deepEqual([await count(), (await last())[0], await isThere()], [['3 bản'], '3 ảnh, khoảng 3 phút', false]);
  await type('>');
  assert.deepEqual([await count(), await values()], [['1 bản'], ['<màu> | đỏ | vàng']], 'it begins with one again, and finds its values');
});

act('values stay with their word, also on another board, and when the word is spelled better', async () => {
  await begin();
  await page.type('cốc <mau>');
  await into(0);
  await paste('đỏ, vàng');
  await js(`document.querySelector('#prompt-text').focus(); document.querySelector('#prompt-text').setSelectionRange(6, 7)`);
  await page.type('à');
  assert.deepEqual([await text(), await values()], ['cốc <màu>', ['<màu> | đỏ | vàng']]);
  await js(`document.querySelector('#prompt-text').select()`);
  await page.type('<cỡ> và <Màu>');
  assert.deepEqual(await values(), ['<cỡ> |  | ', '<Màu> | đỏ | vàng'], 'another word begins empty');
  await goTo('phong-ngu');
  await begin();
  await page.type('ghế <màu>');
  assert.deepEqual(await values(), ['<màu> | đỏ | vàng']);
});

act('a list of items can have values as well: every item in every one of them', async () => {
  await begin();
  await page.type('Một <tên> màu <màu>, <mô tả>');
  await into(0);
  await paste('đỏ, xanh lá, vàng');
  assert.deepEqual([(await rows()).length, await values(), (await last())[0]], [4, ['<màu> | đỏ | xanh lá | >vàng'], '4 món, 12 ảnh, khoảng 3 phút']);
  assert.deepEqual(await words('.prompt-pick .muted'), ['Cách tạo', 'Số bản mỗi món']);
  await js(`document.querySelector('#prompt-text').focus()`);
  await page.key('Enter');
  await see('copied.length === 1 && !desk.prompt.isOpen()', 'the request');
  assert.deepEqual([await fills(), await js('store.get().open.board.template')], [[{ màu: 'đỏ' }, { màu: 'xanh lá' }, { màu: 'vàng' }], 'Một <tên> màu <màu>, <mô tả>']);
  assert.match(await js('store.get().open.requests.at(-1).shots[1].prompt'), /Một Radio cũ màu xanh lá, vỏ gỗ, núm đồng/);
  await press('Tạo cả loạt');
  assert.deepEqual(await values(), ['<màu> | đỏ | xanh lá | vàng'], 'the sentence of the board brings its marks along');
});

act('a value can name a picture with an @: that picture goes along', async () => {
  await begin();
  await page.type('cốc in hình <hình>');
  await into(0);
  await paste('@Gấu bông 1, bông hoa');
  await press('Chép yêu cầu');
  await see('copied.length === 1', 'the request');
  assert.deepEqual(await js('store.get().open.requests.at(-1).shots.map(({ wish, named }) => [wish, named])'), [['cốc in hình @[v0x0]', ['v0x0']], ['cốc in hình bông hoa', []]]);
});

act('the picture the words are about stays in sight when the card makes the box taller', async () => {
  const gap = () => js<number>(`document.querySelector('.prompt').getBoundingClientRect().top - document.querySelector('.tile[data-id="v11x0"]').getBoundingClientRect().bottom`);
  await choose('v11x0');
  await begin();
  await see(`${`document.querySelector('.prompt').getBoundingClientRect().top - document.querySelector('.tile[data-id="v11x0"]').getBoundingClientRect().bottom`} >= 0`, 'above the box');
  await page.sleep(700);
  await page.type('to <màu>');
  await page.sleep(500);
  assert.ok(await gap() >= 0, `${await gap()} px`);
});

act('only to look at: the values are there, nothing can be set', async () => {
  await js(`store.get().open.board.template = '<tên> <màu>'; desk.prompt.many()`);
  assert.deepEqual(await values(), ['<màu> |  | ']);
  assert.equal(await js(`document.querySelector('.values :is(input:not(:read-only), button:enabled:not([hidden]))')`), null);
}, 'reading');
