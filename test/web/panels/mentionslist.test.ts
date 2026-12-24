/** The list that `@` opens: how much of it is drawn, where it lies, what a screen reader hears, and what happens while it is open. */
import assert from 'node:assert/strict';
import { act, asked, begin, choose, elsewhere, isOpen, isWriting, js, listed, marked, page, removedElsewhere, renamedElsewhere, see, text, type } from './promptpage.ts';

/** The line that would be taken: its words, its number, of how many, whether all of it can be seen, and whether the field says it is the one. */
const line = () => js<[string, string, string, boolean, boolean]>(`(() => { const list = document.querySelector('.mentions'); const line = list.querySelector('[aria-selected="true"]');
  const [out, at] = [list, line].map((one) => one.getBoundingClientRect());
  return [line.innerText.replace(/\\s+/g, ' '), line.ariaPosInSet, line.ariaSetSize, at.top >= out.top && at.bottom <= out.bottom,
    document.querySelector('#prompt-text').getAttribute('aria-activedescendant') === line.id]; })()`);
const drawn = () => js<number>(`document.querySelector('.mentions').children.length`);
/** What is wrong with where the list lies: out of the page, over the line that is typed, or too low to choose from. */
const wrong = () => js<string[]>(`(() => { const [list, field] = ['.mentions', '.marks'].map((at) => document.querySelector(at).getBoundingClientRect());
  const mirror = document.querySelector('.marks-back'); const range = document.createRange(); range.setStart(mirror.lastChild, mirror.lastChild.length - 1); range.setEnd(mirror.lastChild, mirror.lastChild.length);
  const caret = range.getBoundingClientRect(); const wrong = [];
  if (list.left < 0 || list.top < 0 || list.right > innerWidth || list.bottom > innerHeight) wrong.push('out of the page');
  if (list.top < caret.bottom && list.bottom > caret.top) wrong.push('over the line that is typed');
  if (list.height < 3 * 38) wrong.push('only ' + list.height + ' px high');
  if (!document.querySelector('.mentions').contains(document.elementFromPoint(list.left + 40, list.top + 20))) wrong.push('something lies over it');
  return wrong; })()`);

act('of 300 pictures only those are drawn that can be seen, and every one can be reached', async () => {
  await begin();
  await type('@');
  assert.deepEqual(await line(), ['Gấu bông (501) bản 1', '1', '305', true, true]);
  assert.ok(await drawn() < 20, `${await drawn()} lines`);
  for (let n = 0; n < 12; n++) await page.key('ArrowDown');
  assert.deepEqual((await line()).slice(1), ['13', '305', true, true]);
  for (let n = 0; n < 13; n++) await page.key('ArrowUp');
  assert.deepEqual(await line(), ['Ấm nước 299 bản 1', '305', '305', true, true]);
  assert.ok(await drawn() < 20);
  const [x, y] = await js<[number, number]>(`(({ x, y }) => [x + 60, y + 60])(document.querySelector('.mentions').getBoundingClientRect())`);
  await page.wheel(x, y, 0, -4000);
  await see(`document.querySelector('.mentions').scrollTop < 8000`, 'the wheel');
  const under = () => js<string>(`document.elementFromPoint(${x}, ${y}).closest('li').querySelector('.grow').innerText`);
  const name = await under();
  assert.ok(await js(`Boolean(document.getElementById(document.querySelector('#prompt-text').getAttribute('aria-activedescendant')))`), 'the line of the keyboard is there, wherever the wheel went');
  await page.click(x, y);
  assert.deepEqual([await text(), await isWriting()], [`@${name} 1 `, true]);
}, 'items=300');

act('two items with one long name are told apart by their codes, which are never cut off', async () => {
  await begin();
  await js(`for (const id of ['i0', 'i1']) store.editItem(id, { name: 'Đồng hồ quả quýt mạ vàng có dây xích và nắp khắc hoa văn' })`);
  await type('@đồng hồ quả quýt');
  assert.deepEqual(await js(`[...document.querySelectorAll('.mentions .grow')].map((one) => {
    const words = document.createTreeWalker(one, NodeFilter.SHOW_TEXT); const range = document.createRange();
    for (let text = words.nextNode(); text; text = words.nextNode()) { const at = text.data.indexOf('(50'); if (at >= 0) { range.setStart(text, at); range.setEnd(text, at + 5); } }
    return [String(range), range.getBoundingClientRect().right <= one.getBoundingClientRect().right]; })`), [['(501)', true], ['(501)', true], ['(502)', true], ['(502)', true]]);
});

act('a screen reader is told of a list, how long it is, and which line is meant', async () => {
  const field = (name: string) => js<string | null>(`document.querySelector('#prompt-text').getAttribute('${name}')`);
  await begin();
  assert.deepEqual([await field('aria-autocomplete'), await field('aria-haspopup'), await field('aria-controls'), await field('aria-activedescendant')], ['list', 'listbox', null, null]);
  await type('@gau');
  assert.deepEqual(await js(`(() => { const list = document.getElementById(document.querySelector('#prompt-text').getAttribute('aria-controls')); return [list.role, list.ariaLabel, [...list.children].map((one) => one.role)]; })()`),
    ['listbox', 'Ảnh để nhắc tới', ['option', 'option']]);
  await page.key('ArrowDown');
  assert.deepEqual(await line(), ['Gấu bông bản 2', '2', '2', true, true]);
  await page.key('Escape');
  assert.deepEqual([await field('aria-controls'), await field('aria-activedescendant')], [null, null]);
});

for (const [width, height] of [[1440, 900], [560, 800], [900, 460], [560, 420], [340, 420]] as const) {
  act(`${width}x${height}: the list is whole on the page and leaves the line alone, with one line of text and with eight`, async () => {
    await choose('v1x0');
    await begin();
    await type('@');
    assert.deepEqual(await wrong(), [], 'one line');
    await js(`desk.prompt.open(${JSON.stringify(`${'dòng\n'.repeat(7)}như `)})`);
    await type('@');
    assert.deepEqual(await wrong(), [], 'eight lines');
    await js(`desk.prompt.open(${JSON.stringify(`${'<màu> '}${'dòng\n'.repeat(7)}như `)})`);
    await type('@');
    assert.deepEqual(await wrong(), [], 'eight lines and values');
  }, 'items=40', [width, height]);
}

act('a window that gets another size takes the list along', async () => {
  await begin();
  await type('nhu @');
  for (const [width, height] of [[1200, 430], [1120, 800], [560, 600]] as const) {
    await page.size(width, height);
    await page.sleep(150);
    assert.deepEqual(await wrong(), [], `${width}x${height}`);
    assert.ok(await js<number>(`Math.abs(document.querySelector('.mentions').getBoundingClientRect().left - document.querySelector('.marks').getBoundingClientRect().left - 11)`) < 1, 'under its field');
  }
  assert.equal((await listed())![0], '> Gấu bông bản 1');
});

act('other pictures are chosen while it is open: they come first, and the line somebody went to stays the one', async () => {
  await begin();
  await type('@');
  await choose('v8x0');
  await see(`document.querySelector('.mentions > li').innerText.startsWith('Xe gỗ')`, 'it comes first');
  assert.equal((await listed())![0], '> Xe gỗ bản 1', 'nobody went anywhere: the first one is meant');
  await page.key('ArrowDown');
  await page.key('ArrowDown');
  await choose('v5x0', 'v8x0');
  await see(`document.querySelector('.mentions > li').innerText.startsWith('Giày vải')`, 'another one comes first');
  assert.deepEqual((await listed())!.slice(0, 4), ['Giày vải bản 1', 'Xe gỗ bản 1', 'Gấu bông bản 1', '> Gấu bông bản 2']);
  await page.key('Enter');
  assert.equal(await text(), '@Gấu bông 2 ');
});

act('another window renames, turns down and removes pictures while it is open: what is taken is what is there', async () => {
  await begin();
  await type('@b');
  await page.key('ArrowDown');
  await renamedElsewhere('i0', 'Thỏ bông');
  assert.deepEqual((await listed())!.slice(0, 2), ['Thỏ bông bản 1', '> Thỏ bông bản 2']);
  await elsewhere(`{ const one = items.get('i0'); items.set('i0', { ...one, variants: one.variants.map((v) => (v.id === 'v0x1' ? { ...v, state: 'rejected' } : v)) }); }`,
    `store.get().open.items[0].variants[1].state === 'rejected'`);
  assert.equal((await listed())![0], '> Thỏ bông bản 1', 'the one that was meant is gone');
  await page.key('Enter');
  assert.deepEqual([await text(), await marked()], ['@Thỏ bông 1 ', ['@Thỏ bông 1']]);
  await type('@kinh');
  await removedElsewhere('i6');
  assert.deepEqual([await listed(), await isOpen(), await text()], [null, true, '@Thỏ bông 1 @kinh']);
  await page.key('Enter');
  await see('copied.length === 1', 'without a list Enter is Enter');
  assert.equal((await asked())[0]!.wish, '@[v0x0] @kinh');
});

act('only to look at: nothing can be typed, so nothing opens', async () => {
  await begin();
  await type('@');
  assert.deepEqual([await text(), await listed()], ['', null]);
}, 'reading');
