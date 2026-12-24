/** The export card: which items are short of pictures, the way to what is missing, and the folder. */
import assert from 'node:assert/strict';
import { act, isShown, js, open, page, press, see, settled, words } from './page.ts';

const SHORT = '.export-card .card-body > p';
const card = () => js(`store.setView({ right: 'export' })`);
/** Settles on just the first `n` pictures that can be, and on no other. */
const settle = (n: number) => js(`{ const all = store.get().open.items.flatMap(({ variants }) => variants.slice(0, 1)); store.togglePick(all.filter(({ state }) => state === 'picked').map(({ id }) => id));
  if (${n}) store.togglePick(all.slice(0, ${n}).map(({ id }) => id)); }`);
/** What of a card reaches out of it, or of the window. */
const outside = () => js(`(() => { const { left, right } = document.querySelector('.export-card').getBoundingClientRect(); return [...document.querySelectorAll('.export-card *')]
  .filter((el) => el.checkVisibility() && el.getClientRects().length).filter((el) => { const r = el.getBoundingClientRect(); return r.left < left - 1 || r.right > Math.min(right, innerWidth) + 1; })
  .map((el) => el.className || el.tagName); })()`);

act('the card says which items are short of pictures, as long as there is something to export', async () => {
  await open();
  await card();
  assert.deepEqual(await words(SHORT), ['Còn 11 món chưa chốt đủ ảnh: “Gấu bông” 0/1, “Phới đánh trứng” 0/1, “Khăn len” 1/2 và 8 món khác.']);
  await js(`store.removeItems(store.get().open.items.filter(({ variants }) => !variants.length).map(({ id }) => id)); store.togglePick(['v0x0', 'v3x0', 'v6x0', 'v9x0'])`);
  await see(`document.querySelector('.export-card h2').innerText === 'Xuất 12 ảnh đã chốt'`, 'the settled pictures');
  assert.deepEqual(await words(SHORT), ['Còn 1 món chưa chốt đủ ảnh: “Khăn len” 1/2.']);
  await js(`store.editItem('i4', { wanted: 1 })`);
  await see(`!(${isShown(SHORT)})`, 'nothing is short any more');
  await settle(0);
  await see(isShown(SHORT), 'the other sentence');
  assert.deepEqual([await words(SHORT), await words('.export-card h2')], [['Chưa chốt ảnh nào. Chốt bản ưng ý của từng món, ảnh sẽ hiện ở đây.'], ['Xuất ảnh đã chốt']]);
});

act('of 300 items with three settled pictures the card names a few', async () => {
  await open('items=300');
  await settle(3);
  await card();
  assert.deepEqual([await words('.export-card h2'), await words(SHORT)],
    [['Xuất 3 ảnh đã chốt'], ['Còn 297 món chưa chốt đủ ảnh: “Phới đánh trứng” 0/1, “Khăn len” 0/2, “Giày vải” 0/1 và 294 món khác.']]);
});

act('“Sửa món” leads to the code that is missing, also when the form stands there already or had to make way', async () => {
  for (const width of [1440, 1000, 560]) {
    await open('', width, 900);
    await js(`store.setView({ left: 'items', item: 'i4' }); store.editItem('i4', { code: '' })`);
    await card();
    await press('Sửa món Khăn len', '.problems');
    await see(`document.activeElement.id === 'item-code'`, `the field at ${width} px`);
    await page.type('505');
    assert.deepEqual(await js(`[store.get().open.items[4].code, store.get().open.items[4].name]`), ['505', 'Khăn len']);
  }
});

act('where nothing opens the folder its whole path can be read and copied, also on a small window', async () => {
  for (const width of [1440, 560]) {
    await open('', width, 800);
    await js(`{ const s = store.get(); s.project = { ...s.project, opens: false, root: '/Users/nguyen-thi-hoang-anh/Tài liệu/Dự án/Game sắp xếp phòng rất dài/ban-2026_final_final_v12' }; }`);
    await card();
    await press('Xuất vào thư mục', '.export-card');
    await see(isShown('.folder'), 'the folder');
    await settled();
    const [path, copy] = await js<{ top: number; bottom: number; width: number }[]>(`['.folder .to-copy', '.folder .btn:not([hidden])'].map((at) => document.querySelector(at).getBoundingClientRect().toJSON())`);
    const whole = await js<number>(`document.querySelector('.folder').getBoundingClientRect().width`);
    assert.ok(path!.width > whole - 1 && copy!.top >= path!.bottom, `the path has the line for itself: ${path!.width} of ${whole}`);
    assert.deepEqual(await outside(), []);
    await press('Chép đường dẫn', '.folder');
    assert.deepEqual(await js('copied'), ['/Users/nguyen-thi-hoang-anh/Tài liệu/Dự án/Game sắp xếp phòng rất dài/ban-2026_final_final_v12/asset-board/exports/do-choi']);
  }
});
