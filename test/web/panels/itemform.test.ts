/** The form of one item: saving while somebody types, what cannot be used, and the pictures of the item. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { reasonOf, valueOf } from '../../../src/web/panels/itemform.ts';
import { elsewhere } from './elsewhere.ts';
import { act, held, item, items, js, middle, page, press, retype, row, see, words } from './itemspage.ts';

test('what a field of the form holds, and why it cannot be used', () => {
  assert.deepEqual([valueOf('name', ' Gấu '), valueOf('name', '  '), valueOf('note', ' '), valueOf('code', '')], ['Gấu', undefined, '', '']);
  assert.deepEqual(['', '8', ' 4096 '].map((text) => valueOf('size', text)), [null, 8, 4096]);
  for (const text of ['7', '4097', '22x', '1.5', '-9']) assert.equal(valueOf('size', text), undefined, text);
  assert.deepEqual(['', '0', '1', '20', '21'].map((text) => valueOf('wanted', text)), [undefined, undefined, 1, 20, undefined]);
  assert.equal(reasonOf('size'), 'Cỡ phải từ 8 đến 4096 hoặc để trống nên vẫn giữ như cũ.');
});

act('the form is open from the pencil or a key, and gives the keyboard back to its row', async () => {
  await page.move(...await middle(row('i4')));
  assert.deepEqual(await js(`['.item-pencil', '.item-word'].map((at) => getComputedStyle(document.querySelector('${row('i4')} ' + at)).opacity)`), ['1', '0']);
  await page.click(`${row('i4')} .item-pencil`);
  assert.deepEqual([await held(), await js('document.activeElement.value'), await js('String(getSelection())')], ['item-name', 'Khăn len', 'Khăn len']);
  assert.deepEqual(await words('.left-tabs, .item-scroll'), []);
  await page.key('Escape');
  assert.equal(await held(), 'i4');
  await page.key('ArrowDown');
  await page.key('e');
  assert.equal(await js('document.activeElement.value'), 'Giày vải');
  await page.key('Enter');
  await page.key('F2');
  assert.equal(await js('document.activeElement.value'), 'Giày vải');
  await press('Danh sách món');
  assert.deepEqual([await js('store.get().view.item'), await held()], [null, 'canvas']);
});

act('finding an item and exporting go from a field of the form as well', async () => {
  const COMMAND = { mods: process.platform === 'darwin' ? 'meta' : 'ctrl' };
  await page.click(`${row('i4')} .item-pencil`);
  await page.type('Khăn');
  await page.key('f', COMMAND);
  await see(`document.activeElement.id === 'items-find'`, 'the search has the keyboard');
  assert.deepEqual([await item('i4', 'name'), await js('store.get().view.item')], ['Khăn', null]);
  await page.type('gau');
  await page.key('e', COMMAND);
  await see(`document.activeElement.closest('.export-card') !== null`, 'the card for the export');
  assert.equal(await js(`document.querySelector('#items-find').value`), 'gau', 'no letter fell into the field');
  await page.key('Escape');
  assert.equal(await held(), 'items-find', 'and back to where the keyboard was');
});

act('what is typed in the form is saved at once and is one step', async () => {
  await page.click(`${row('i4')} .item-pencil`);
  for (const letter of ' đỏ') await page.type(letter);
  assert.equal(await item('i4', 'name'), 'đỏ');
  await page.click('#item-note');
  await page.type(', dài, rất dài, dài đến nỗi một dòng không đủ chỗ để viết hết');
  const [name, note] = await js<number[]>(`['#item-name', '#item-note'].map((at) => document.querySelector(at).offsetHeight)`);
  assert.ok(note! > name! * 1.5, `the field grows with its text: ${note} px`);
  await page.click('#item-size');
  await retype('');
  await page.click('#item-start');
  await retype('12');
  assert.deepEqual([await item('i4', 'size'), await item('i4', 'start')], [null, 12]);
  assert.equal(await item('i4', 'note'), 'kem, có tua, dài, rất dài, dài đến nỗi một dòng không đủ chỗ để viết hết');
  assert.equal(await js(`document.querySelector('.item-problem').hidden`), true);
  await js('for (let n = 0; n < 4; n++) store.undo()');
  const now = await js(`(({ name, note, size, start }) => [name, note, size, start])(store.get().open.items[4])`);
  assert.deepEqual(now, ['Khăn len', 'kem, có tua', 224, 1], 'four fields, four steps');
  assert.equal(await js('store.get().canUndo'), false);
  await see(`document.querySelector('#item-name').value === 'Khăn len'`, 'the fields nobody is in follow');
});

act('what cannot be used goes back and says why', async () => {
  await page.click(`${row('i4')} .item-pencil`);
  for (let n = 0; n < 8; n++) await page.key('Backspace');
  await page.click('#item-code');
  assert.deepEqual([await js(`document.querySelector('#item-name').value`), await item('i4', 'name')], ['Khăn len', 'Khăn len']);
  assert.deepEqual(await words('.item-problem'), ['Món cần có tên nên vẫn giữ tên cũ.']);
  await page.click('#item-wanted');
  await retype('3');
  assert.deepEqual([await item('i4', 'wanted'), await words('.item-problem')], [3, []]);
  await page.type('00');
  assert.equal(await item('i4', 'wanted'), 3, '300 is more than any item may need');
  await page.key('Tab');
  assert.deepEqual([await js(`document.querySelector('#item-wanted').value`), await item('i4', 'wanted')], ['2', 2], 'back to what stood there before');
  assert.deepEqual(await words('.item-problem'), ['Số ảnh cần phải từ 1 đến 20 nên vẫn giữ như cũ.']);
  await page.click('#item-size');
  await retype('5');
  await page.key('Enter');
  assert.deepEqual([await held(), await js('document.activeElement.value')], ['item-size', '224'], 'who is done with it stays to read why');
  assert.deepEqual(await words('.item-problem'), ['Cỡ phải từ 8 đến 4096 hoặc để trống nên vẫn giữ như cũ.']);
  await page.key('Enter');
  assert.equal(await held(), 'i4', 'with nothing wrong Enter ends it');
});

act('an item that came without a name can be looked at and left like that', async () => {
  await js(`store.addItems([{ code: '77', name: '', note: 'xanh', wanted: 1, size: null, start: 1 }])`);
  await see(`document.querySelectorAll('.item-row').length === 19`, 'its row');
  assert.deepEqual(await js(`[...document.querySelectorAll('.item-row:last-child .item-text > *')].map((one) => one.textContent)`), ['77', 'xanh']);
  await page.click('#items-find');
  await page.key('ArrowDown');
  await page.key('End');
  await page.key('e');
  await page.key('Tab');
  assert.deepEqual([await held(), await words('.item-problem')], ['item-note', []]);
  await page.key('Escape');
  assert.deepEqual([(await items('name')).at(-1), (await words('.item-row')).length], ['', 19]);
});

act('a change from elsewhere comes into the form, but not into the field somebody is in', async () => {
  await page.click(`${row('i4')} .item-pencil`);
  await page.click('#item-note');
  await page.type(' xanh');
  await js(`(() => { const e = document.activeElement; e.setSelectionRange(3, 3); store.editItem('i4', { name: 'Khăn lụa', note: 'của người khác' }); })()`);
  await see(`document.querySelector('#item-name').value === 'Khăn lụa'`, 'the name');
  assert.deepEqual(await js(`[document.activeElement.value, document.activeElement.selectionStart]`), ['kem, có tua xanh', 3]);
});

act('the form begins in the code when only that is missing', async () => {
  await page.click(`${row('i6')} .item-pencil`);
  assert.deepEqual([await held(), await js('document.activeElement.value')], ['item-code', '']);
  await page.type('507');
  assert.deepEqual([await item('i6', 'code'), await item('i6', 'name')], ['507', 'Kính mắt']);
  await page.key('Escape');
  await page.key('e');
  assert.equal(await held(), 'item-name', 'with both of them in the name');
  await page.key('Escape');
  await js(`store.addItems([{ code: '', name: '', note: 'xanh', wanted: 1, size: null, start: 1 }])`);
  await page.key('End');
  await page.key('e');
  assert.equal(await held(), 'item-name', 'without both of them as well');
});

act('what another window wrote into a field shows as soon as the field is left', async () => {
  const value = (field: string) => js(`document.querySelector('#item-${field}').value`);
  await page.click(`${row('i4')} .item-pencil`);
  await page.click('#item-note');
  await page.key('ArrowRight');
  await page.type(' đỏ');
  await see(`disk.boards.get('do-choi').items.get('i4').note === 'kem, có tua đỏ'`, 'the note on the disk');
  await elsewhere(`await api.saveItems('do-choi', [{ ...item('i4'), note: 'của người khác' }])`);
  await see(`store.get().open.items[4].note === 'của người khác'`, 'the news');
  assert.equal(await value('note'), 'kem, có tua đỏ', 'nothing changes under the hands of somebody');
  await page.key('Tab');
  assert.deepEqual([await value('note'), await item('i4', 'note')], ['của người khác', 'của người khác']);

  // Emptied here without another word: what the other one wrote is not written over with what stood there before.
  for (const [field, theirs, why] of [['name', 'Khăn lụa', 'Món cần có tên nên vẫn giữ tên cũ.'], ['start', 5, 'Số file bắt đầu phải từ 1 đến 9999 nên vẫn giữ như cũ.']] as const) {
    await page.click(`#item-${field}`);
    await elsewhere(`await api.saveItems('do-choi', [{ ...item('i4'), ${field}: ${JSON.stringify(theirs)} }])`);
    await see(`store.get().open.items[4].${field} === ${JSON.stringify(theirs)}`, 'the news');
    await retype('');
    await page.key('Tab');
    assert.deepEqual([await value(field), await item('i4', field), await words('.item-problem')], [String(theirs), theirs, [why]]);
  }
});

act('whoever types in the form of an item that another window removes does nothing to the others, and is told once', async () => {
  await page.click(`${row('i4')} .item-pencil`);
  await elsewhere(`await api.deleteItems('do-choi', ['i4'])`);
  await see('store.get().open.items.length === 17', 'the item goes');
  assert.equal(await held(), 'i5', 'its form as well, and the next row has the keyboard');
  const board = () => js('JSON.stringify([store.get().open, store.get().view.chosen])');
  const before = await board();
  for (const key of ['a', 'Backspace', 'k', 'Delete', 'e', 'Delete']) await page.key(key);
  await page.sleep(100);
  assert.equal(await board(), before);
  assert.deepEqual([await held(), await js('store.get().notices.map(({ text }) => text)')],
    ['i5', ['Chỗ đang gõ vừa bị bỏ ở cửa sổ khác nên các chữ gõ tiếp không được ghi.']]);
  await page.sleep(1250);
  await page.key('Delete');
  assert.deepEqual([(await items('id')).slice(3, 5), await held()], [['i3', 'i6'], 'i6'], 'after a pause a key is a key again');
  // Whoever goes by himself does not have to wait.
  await page.key('e');
  await page.type('Kính');
  await page.key('Escape');
  await page.key('Delete');
  assert.equal(await held(), 'i7');
});

act('the form shows the pictures of the item and what can be done with it', async () => {
  await js(`window.looks = []; desk.canvas.look = (ids, most) => looks.push([ids, most]); window.many = []; desk.prompt.many = (ids) => many.push(ids)`);
  await page.click(`${row('i10')} .item-pencil`);
  assert.deepEqual(await words('.item-made p'), ['2 ảnh trên canvas']);
  assert.deepEqual(await js(`[...document.querySelectorAll('.item-shot')].map((one) => one.title + one.matches('.picked'))`), ['Bản 1, đã chốttrue', 'Bản 2false']);
  await js('store.setView({ rejected: true })');
  await see(`document.querySelectorAll('.item-shot').length === 3`, 'the one that was turned down');
  await page.click('.item-shot:nth-child(2)');
  assert.deepEqual([await js('store.get().view.chosen'), await js('looks')], [['v10x1'], [[['v10x1'], 1.4]]]);
  await press('Tạo ảnh cho món này');
  assert.deepEqual(await js('many'), [['i10']]);
  await press('Xoá món này');
  assert.deepEqual([(await items('id')).includes('i10'), await js('store.get().view.item'), (await words('.item-row')).length], [false, null, 17]);
  await js(`store.undo(); store.setView({ item: 'i12' })`);
  await see(`document.querySelector('.item-made p').innerText === 'Đang chờ 1 ảnh'`, 'pictures to come');
});
