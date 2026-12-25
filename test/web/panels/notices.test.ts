/** What notices offer: to take something back, to open a folder. And where they lie on a small window. */
import assert from 'node:assert/strict';
import { click, tile } from '../page.ts';
import { elsewhere } from './elsewhere.ts';
import { act, isShown, js, open, page, press, see, words } from './page.ts';

const LOST = 'Việc đó vừa được đổi ở cửa sổ khác nên không còn gì để hoàn tác.';
const items = () => js<number>('store.get().open.items.length');
const pictures = (id: string) => js<number>(`store.get().open.items.find((one) => one.id === '${id}').variants.length`);
/** A person drops a picture of their own, onto this one or on the bare canvas. `bringing` ends when it is there. */
const bring = (onto: string | null) => js(`{ const g = new OffscreenCanvas(60, 60); g.getContext('2d').fillRect(9, 9, 40, 40);
  const file = new File([await g.convertToBlob()], 'mèo_bông.png', { type: 'image/png' }); window.bringing = desk.act.bring([file], [0, 3000], ${JSON.stringify(onto) ?? undefined}); }`);
/** From now on pictures wait on their way to the disk until `arrive()`. */
const hold = () => js(`{ const gate = new Promise((done) => { window.arrive = done; }); disk.before = (call) => (call.startsWith('putPicture') ? gate : undefined); }`);
/** Whether the pointer reaches this button of a notice. */
const isReached = (label: string) => js<boolean>(`(() => { const one = [...document.querySelectorAll('.notice button')].find((el) => [el.innerText, el.title].includes('${label}'));
  const { x, y, width, height } = one.getBoundingClientRect(); return one.contains(document.elementFromPoint(x + width / 2, y + height / 2)); })()`);

act('what is going on is told only when it takes longer than a moment', async () => {
  await open();
  await hold();
  await bring('v3x0');
  await see(`!document.querySelector('.working').hidden`, 'the line');
  assert.equal(await js(`document.querySelector('.working').getAnimations()[0]?.effect.getTiming().delay`), 300);
  await see(`getComputedStyle(document.querySelector('.working')).opacity === '1'`, 'after a moment');
  await js('arrive(); await bringing');
  assert.equal(await js(`document.querySelector('.working').hidden`), true);
});

act('whatever was added is taken back from the notice that tells of it', async () => {
  await open();
  await js(`store.setView({ pasting: 'Chậu cây\\nHộp nhạc' })`);
  await press('Thêm 2 món', '.paste');
  await see(isShown('.notice'), 'the notice');
  assert.deepEqual([await words('.notice'), await items()], [['Đã thêm 2 món. Hoàn tác'], 20]);
  await press('Hoàn tác', '.notice');
  assert.deepEqual([await words('.notice'), await items()], [[], 18]);

  await bring('v1x0');
  await js('await bringing');
  assert.deepEqual([await words('.notice'), await pictures('i1')], [['Đã thêm 1 ảnh vào “Lọ thuỷ tinh”. Ảnh đang chốt vẫn như cũ. Hoàn tác'], 3]);
  await press('Hoàn tác', '.notice');
  assert.deepEqual([await words('.notice'), await pictures('i1')], [[], 2]);

  await bring(null);
  await press('Thêm thành món mới', 'dialog');
  await see('store.get().open.items.length === 19', 'the new item');
  await see(isShown('.notice'), 'its notice');
  assert.deepEqual(await words('.notice'), ['Đã thêm 1 món mới. Hoàn tác']);
  await press('Hoàn tác', '.notice');
  assert.deepEqual([await words('.notice'), await items()], [[], 18]);

  const refs = () => js('store.get().project.styles[0].refs');
  const before = await refs();
  await js(`store.setView({ right: 'style' })`);
  await press('Bỏ ảnh mẫu 2', '.style-card');
  assert.deepEqual([await words('.notice'), await refs()], [['Đã bỏ một ảnh mẫu khỏi bộ phong cách. Hoàn tác'], ['a.png', 'c.png']]);
  await press('Hoàn tác', '.notice');
  assert.deepEqual([await words('.notice'), await refs()], [[], before]);
});

act('a picture that is taken back on its way does not come, and no notice says that it did', async () => {
  await open();
  await hold();
  await bring('v1x0');
  await js('store.undo()');
  await js('arrive(); await bringing');
  assert.deepEqual([await pictures('i1'), await words('.notice')], [2, []]);
});

act('while a picture is on its way a notice still takes back what it speaks of, and the picture comes', async () => {
  await open();
  await js(`desk.act.remove('i5')`);
  await hold();
  await bring('v1x0');
  await press('Hoàn tác', '.notice');
  assert.deepEqual([await items(), await js(`store.get().open.items[5].name`)], [18, 'Giày vải']);
  await js('arrive(); await bringing');
  assert.deepEqual([await items(), await pictures('i1'), await words('.notice')], [18, 3, ['Đã thêm 1 ảnh vào “Lọ thuỷ tinh”. Ảnh đang chốt vẫn như cũ. Hoàn tác']]);
});

act('of two things only the last one offers to be taken back, the other one stays as it is', async () => {
  await open();
  await js(`desk.act.remove('i5')`);
  await js(`desk.act.turnDown(['v2x0'])`);
  assert.deepEqual(await words('.notice'), ['Đã bỏ 1 ảnh khỏi canvas. Hoàn tác']);
  await press('Hoàn tác', '.notice');
  assert.deepEqual([await words('.notice'), await items(), await js('store.get().open.items[2].variants[0].state')], [[], 17, 'picked']);
});

act('when another window undid it already, a notice takes back nothing else', async () => {
  await open();
  const at = () => js('store.get().open.layout.places.v7x0');
  await js(`store.place({ v7x0: [40, 5000] }); window.gone = structuredClone(disk.boards.get('do-choi').items.get('i1')); desk.act.remove('i1')`);
  await see(`!disk.boards.get('do-choi').items.has('i1')`, 'the item is off the disk');
  // Somebody was writing in it there.
  await elsewhere(`await api.saveItems('do-choi', [{ ...gone, note: 'của người khác' }])`);
  await see('store.get().open.items.length === 18', 'it is back');
  await press('Hoàn tác', '.notice');
  assert.deepEqual([await words('.notice'), await at(), await items()], [[LOST], [40, 5000], 18]);
  await js('store.undo()');
  assert.notDeepEqual(await at(), [40, 5000], 'the step before it is taken back by the key as ever');

  // A reference that the other window put back.
  await js(`store.setView({ right: 'style' })`);
  await press('Bỏ ảnh mẫu 1', '.style-card');
  await see(`disk.styles.get('mem-abcd').refs.length === 2`, 'the style on the disk');
  await js(`{ const api = disk.api(); const { styles } = await api.project(); await api.saveStyle({ ...styles[0], refs: ['a.png', 'b.png', 'c.png'] }); disk.emit({ type: 'changed', slug: 'do-choi' }); }`);
  await see('store.get().project.styles[0].refs.length === 3', 'the reference is back');
  await press('Hoàn tác', '.notice');
  assert.deepEqual([await words('.notice'), await js('store.get().project.styles[0].refs.length')], [[LOST], 3]);
});

act('on a small window a card lies over what was told before it, and what is told after that over the card', async () => {
  await open('', 560, 800);
  const isUnder = () => js<boolean>(`(() => { const { x, y } = document.querySelector('.right > :not([hidden]) .title').getBoundingClientRect(); return !document.elementFromPoint(x + 9, y + 9).closest('.card'); })()`);
  await js(`store.notify('error', 'Lỗi cũ dài đến hết chiều ngang của cửa sổ và còn xuống thêm một dòng nữa')`);
  await js(`store.setView({ right: 'style' })`);
  await see(isShown('.style-card'), 'the card');
  assert.equal(await isUnder(), false, 'the title of the card is seen');
  await press('Bỏ ảnh mẫu 1', '.style-card');
  assert.equal(await isReached('Hoàn tác'), true);
  await press('Hoàn tác', '.notice');
  assert.deepEqual([await js('store.get().project.styles[0].refs.length'), await isUnder()], [3, false], 'taken back, and the older one stays under the card');
  // What goes wrong in a card is read there.
  await js(`store.setView({ right: 'export' }); disk.before = (call) => { if (call.startsWith('putExport')) throw new Error('đĩa đầy'); }`);
  await press('Xuất vào thư mục', '.export-card');
  await see(`document.querySelectorAll('.notice.error').length === 2`, 'the reason');
  assert.equal(await js(`(() => { const { right, y } = document.querySelectorAll('.notice')[1].getBoundingClientRect(); return Boolean(document.elementFromPoint(right - 40, y + 12).closest('.notice')); })()`), true);
  await js(`store.setView({ right: null })`);
  await js(`store.setView({ right: 'export' })`);
  assert.equal(await isUnder(), false, 'opened anew, the card lies over all of them');
});

act('a notice lies over the open box and never under it, also one that a card was opened over', async () => {
  await open('', 560, 420);
  await js(`store.notify('error', 'Chưa lưu được các thay đổi.')`);
  await js(`store.setView({ left: 'items' })`);
  await see(isShown('.items-card'), 'the card');
  await js('desk.prompt.open()');
  await page.type(Array.from({ length: 8 }, (_, n) => `dòng ${n + 1}`).join('\n'));
  const [box, notice] = await js<{ top: number; bottom: number }[]>(`['.prompt', '.notice'].map((at) => document.querySelector(at).getBoundingClientRect().toJSON())`);
  assert.ok(box!.top < notice!.bottom, 'there is no room for both');
  assert.equal(await isReached('Đóng thông báo'), true);
  await press('Đóng thông báo', '.notice');
  assert.deepEqual(await words('.notice'), []);
});

act('saved as a file, a picture is found with one press: its folder opens', async () => {
  await open();
  await click(tile('v0x1'), { button: 'right' });
  await press('Lưu PNG', '.menu');
  await see(isShown('.notice'), 'the notice');
  assert.deepEqual([await words('.notice'), await js('[...disk.singles.keys()]')], [['Đã lưu gau-bong-2.png. Mở thư mục'], ['asset-board/png/do-choi/gau-bong-2.png']]);
  await press('Mở thư mục', '.notice');
  assert.equal(await js('disk.log.at(-1)'), 'openFolder asset-board/png/do-choi');
});

act('where nothing can open a folder the notice says where the files are, and gives the path to copy', async () => {
  await open();
  await js(`store.get().project.opens = false; void desk.act.savePngs(['v0x0', 'v0x1'])`);
  await see(isShown('.notice'), 'the notice');
  const path = '/du-an/game/asset-board/png/do-choi';
  assert.deepEqual(await words('.notice'), [`Đã lưu gau-bong-1.png và gau-bong-2.png vào asset-board/png/do-choi. ${path} Chép đường dẫn`]);
  await press('Chép đường dẫn', '.notice');
  assert.deepEqual([await js('copied'), await words('.notice button')], [[path], ['Đã chép']]);
  // The clipboard takes nothing: the path is taken by hand.
  await js(`navigator.clipboard.writeText = async () => { throw new Error('no'); }; document.execCommand = () => false; void desk.act.savePngs(['v0x0'])`);
  await press('Chép đường dẫn', '.notice:last-child');
  assert.deepEqual(await words('.notice:last-child button'), ['Bấm vào đường dẫn rồi chép']);
  await page.click('.notice:last-child .to-copy');
  assert.equal(await js('String(getSelection())'), path);
});

act('a notice has two buttons at most, whatever it offers', async () => {
  await open();
  const all = `{ undoes: true, folder: 'asset-board/png/do-choi' }`;
  await js(`await desk.act.ask({ kind: 'items', items: ['i14'] }); store.notify('done', 'Xong', ${all}); store.notify('error', 'Lỗi', ${all}); store.notify('done', 'Đã chép', { offersAll: true, ...${all} })`);
  const buttons = () => js<string[][]>(`[...document.querySelectorAll('.notice')].map((one) => [...one.querySelectorAll('button')].filter((button) => button.checkVisibility()).map((button) => button.innerText || button.title))`);
  assert.deepEqual(await buttons(), [['Hoàn tác', 'Mở thư mục'], ['Hoàn tác', 'Đóng thông báo'], ['Chép cả 2 yêu cầu', 'Đóng thông báo']]);
});
