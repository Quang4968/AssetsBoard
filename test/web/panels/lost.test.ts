/** Files of pictures that are gone, as cards and notices tell of them: the way to the picture, and a button that brings it back. */
import assert from 'node:assert/strict';
import { act, isShown, js, open, press, see, words } from './page.ts';

const folder = `disk.boards.get('do-choi')`;
const missing = (all: Record<string, string | null>) => js(`${folder}.missing = ${JSON.stringify(Object.entries(all).map(([id, original]) => ({ file: `${id}.png`, hasSmall: true, original })))};
  disk.emit({ type: 'changed', slug: 'do-choi' }); for (let n = 0; n < 99 && store.get().open.missing.length !== ${Object.keys(all).length}; n++) await new Promise((done) => { setTimeout(done, 20); })`);
const button = `document.querySelector('.notice.error button.btn')`;

act('the export card leads to the picture, and to the form only where something of the item is wrong', async () => {
  for (const width of [1440, 560]) {
    await open('', width, 800);
    await missing({ v1x0: 'x.png' });
    await js(`store.editItem('i2', { code: '' }); store.setView({ right: 'export' })`);
    await see(isShown('.problems'), 'the problems');
    assert.deepEqual((await words('.problems li')).map((text) => text.replace(/^.*(?=(Tới ảnh|Sửa món)$)/, '')), ['Sửa món', 'Tới ảnh']);
    assert.match((await words('.problems li'))[1]!, /^Bản 1 của “Lọ thuỷ tinh” thiếu file ảnh\. Khôi phục ảnh, hoặc chốt bản khác\. Tới ảnh$/);
    await press('Tới ảnh Lọ thuỷ tinh', '.problems');
    assert.deepEqual(await js('[store.get().view.chosen, store.get().view.item]'), [['v1x0'], null]);
    await see(`(() => { const r = document.querySelector('.tile[data-id="v1x0"]').getBoundingClientRect(); return r.left > 0 && r.right < innerWidth && r.top > 0 && r.bottom < innerHeight; })()`, `it is in sight at ${width} px`);
  }
});

act('two pictures of items with one name are two lines, each with its own way', async () => {
  await open();
  await js(`{ const some = store.get().open.items.slice(0, 2); for (const { id, variants: [first] } of some) { store.editItem(id, { name: 'Kiếm' }); if (first.state !== 'picked') store.togglePick([first.id]); } }`);
  await missing({ v0x0: 'x.png', v1x0: 'x.png' });
  await js(`store.setView({ right: 'export' })`);
  await see(isShown('.problems'), 'the problems');
  assert.deepEqual(await words('.problems li'), Array(2).fill('Bản 1 của “Kiếm” thiếu file ảnh. Khôi phục ảnh, hoặc chốt bản khác. Tới ảnh'));
  for (const [n, id] of ['v0x0', 'v1x0'].entries()) {
    await js(`document.querySelectorAll('.problems li button')[${n}].click()`);
    assert.deepEqual(await js('store.get().view.chosen'), [id]);
  }
});

act('a notice about missing files has a button as long as one of them can be brought back, and goes with the last of them', async () => {
  await open();
  await missing({ v0x0: 'x.png', v1x0: null });
  await js(`void desk.act.savePngs(['v0x0', 'v1x0'])`);
  await see(isShown('.notice.error'), 'the notice');
  assert.deepEqual(await words('.notice.error button.btn'), ['Khôi phục ảnh']);
  await js(`desk.act.restore = async (ids) => { window.restored = ids; }`);
  await press('Khôi phục ảnh', '.notice');
  assert.deepEqual(await js('window.restored'), ['v0x0', 'v1x0']);
  await missing({ v1x0: null });
  await see(`${button}.hidden`, 'nothing is left that could be');
  await missing({});
  await see(`!document.querySelector('.notice.error')`, 'all are there');
});

act('settled without its file: it says so, and offers the same', async () => {
  await open();
  await missing({ v0x0: 'x.png' });
  await js(`desk.act.settle(['v0x0'])`);
  await see(isShown('.notice'), 'the notice');
  assert.deepEqual(await words('.notice'), ['Đã chốt, nhưng bản 1 của “Gấu bông” thiếu file ảnh nên chưa xuất được. Bấm Khôi phục ảnh trên ảnh đó. Khôi phục ảnh']);
});
