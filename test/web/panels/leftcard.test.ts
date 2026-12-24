/** The card on the left as a whole: its two tabs, the boards, looking only, small windows. */
import assert from 'node:assert/strict';
import { act, held, js, middle, page, press, rect, retype, row, see, words } from './itemspage.ts';

act('the two tabs are one card: arrows go from one to the other, the cross puts it away', async () => {
  await press('Board');
  assert.deepEqual([await js('store.get().view.left'), await words('.left-tabs [aria-selected="true"]')], ['boards', ['Board']]);
  assert.equal(await js('document.activeElement.innerText'), 'Board');
  await page.key('ArrowLeft');
  assert.deepEqual([await js('store.get().view.left'), await js('document.activeElement.innerText')], ['items', 'Món 18']);
  await press('Đóng (Esc)');
  assert.deepEqual([await js('store.get().view.left'), await held()], [null, 'canvas']);
});

act('P opens the list with the keyboard in it, and P gives it back to the canvas', async () => {
  const inCard = () => js(`document.activeElement.closest('.card')?.classList[1] ?? null`);
  await page.key('Escape');
  assert.deepEqual([await js('store.get().view.left'), await held()], [null, 'canvas']);
  await page.key('p');
  assert.deepEqual([await js('store.get().view.left'), await inCard()], ['items', 'items-card']);
  await page.key('Tab');
  assert.equal(await js('document.activeElement.innerText'), 'Món 18', 'the Tab key goes on in the card and not from picture to picture');
  await page.key('p');
  assert.deepEqual([await js('store.get().view.left'), await held()], [null, 'canvas']);
  // From the other card, and with a form in the place of the list.
  await js(`store.setView({ left: 'boards' })`);
  await page.key('p');
  assert.deepEqual([await js('store.get().view.left'), await inCard()], ['items', 'items-card']);
  await js(`store.setView({ left: null, item: 'i4' })`);
  await page.key('P');
  assert.deepEqual([await js('store.get().view.item'), (await words('.item-row')).length, await inCard()], [null, 18, 'items-card']);
});

act('the card that was open is open again the next time, but never over the canvas of a small window', async () => {
  const again = async () => { await page.send('Page.reload'); await page.sleep(200); await see('window.ready === true', 'the page is there', 20_000); };
  await page.key('Escape');
  await page.key('p');
  await again();
  assert.deepEqual([await js('store.get().view.left'), await held()], ['items', 'BODY']);
  await page.size(620, 800);
  await again();
  assert.equal(await js('store.get().view.left'), null);
  await page.size(1440, 900);
  await again();
  assert.equal(await js('store.get().view.left'), 'items');
  await press('Đóng (Esc)');
  await again();
  assert.equal(await js('store.get().view.left'), null, 'closed it stays closed');
});

act('boards are opened, made, renamed and given up', async () => {
  assert.deepEqual([...await words('.board-project'), ...await words('.board-row')], ['game', 'Đồ chơi 18 món', 'Phòng ngủ 5 món']);
  assert.deepEqual(await words('.board-row.on'), ['Đồ chơi 18 món']);
  await page.click('.board-row[data-slug="phong-ngu"]');
  await see(`store.get().open.slug === 'phong-ngu'`, 'the other board');
  assert.deepEqual([await words('.board-row.on'), await words('.left-tabs [role="tab"]')], [['Phòng ngủ 5 món'], ['Món 5', 'Board']]);
  await press('Đổi tên hoặc bỏ board này');
  await press('Đổi tên', '.menu');
  await retype('Phòng khách');
  await page.key('Enter');
  await see(`document.querySelector('.board-row.on .grow').innerText === 'Phòng khách'`, 'the new name');
  await press('Đổi tên hoặc bỏ board này');
  await press('Bỏ board', '.menu');
  assert.deepEqual(await words('dialog p'), ['5 món và ảnh của chúng chuyển vào thư mục asset-board/trash của project. Cần lại thì lấy từ đó.']);
  await press('Bỏ board', 'dialog');
  await see(`store.get().open.slug === 'do-choi' && !document.querySelector('dialog[open]')`, 'the board that is left');
  await press('Board mới');
  await page.type('Nhà bếp');
  await page.key('Enter');
  await see(`document.querySelector('.board-row.on')?.innerText.includes('Nhà bếp')`, 'the new board');
  assert.deepEqual(await words('.board-row.on'), ['Nhà bếp mới']);
}, { left: 'boards' });

act('many boards scroll, the way to a new one stays below them', async () => {
  await js(`(() => { const s = store.get(); const boards = Array.from({ length: 60 }, (_, n) => ({ slug: n === 50 ? 'do-choi' : 'b' + n, name: 'Board ' + n, items: n }));
    s.project = { ...s.project, boards }; store.setView({ left: 'boards' }); })()`);
  await see(`document.querySelectorAll('.board-row').length === 60`, 'the boards');
  const [list, create, card] = await Promise.all(['.board-list', '.board-new', '.boards-card'].map((at) => rect<number[]>(at, '[r.top, r.bottom]')));
  assert.ok(list![1]! <= create![0]! && create![1]! <= card![1]! && card![1]! <= 900 - 88, `${list} ${create} ${card}`);
  const open = await rect<number[]>('.board-row.on', '[r.top, r.bottom]');
  assert.ok(open[0]! >= list![0]! && open[1]! <= list![1]!, 'the open one is in sight');
});

act('who may only look can search and go to pictures, nothing else', async () => {
  await page.click('#items-find');
  await page.type('khan len');
  await page.click(row('i4'));
  assert.deepEqual(await js('store.get().view.chosen'), ['v4x0']);
  await js(`store.setView({ search: '' })`);
  assert.equal(await js(`document.querySelector('.items-foot button').disabled`), true);
  await page.move(...await middle(`${row('i0')} .item-grip`));
  await see(`document.querySelector('${row('i0')} .item-grip').title === 'Đang chỉ xem nên không đổi chỗ được.'`, 'why nothing moves');
  await page.click(row('i14'));
  assert.equal(await js('store.get().view.item'), 'i14', 'an item without a picture shows what it is');
  assert.ok(await js(`[...document.querySelectorAll('.item-fields :is(input, textarea)')].every((one) => one.readOnly)`), 'the fields');
  assert.ok(await js(`[...document.querySelectorAll('.item-made > button')].every((one) => one.disabled)`), 'the buttons');
  await press('Danh sách món');
  await press('Board');
  assert.equal(await js(`document.querySelector('.board-new button').disabled`), true);
  await press('Đổi tên hoặc bỏ board này');
  assert.deepEqual(await js(`[...document.querySelectorAll('.menu button')].map((one) => one.disabled)`), [true, true]);
  await page.key('Escape');
  await page.click('.board-row[data-slug="phong-ngu"]');
  await see(`store.get().open.slug === 'phong-ngu'`, 'another board can be looked at');
}, { query: '?reading' });

act('on a small window the card lies on the page and makes way for the pictures', async () => {
  const inside = async (what: string) => {
    const [x, y, right, bottom] = await js<number[]>(`(() => { const r = document.querySelector('.left').getBoundingClientRect(); return [r.x, r.y, r.right, r.bottom]; })()`);
    assert.ok(x! >= 0 && y! >= 0 && right! <= 560 && bottom! <= 420, `${what}: ${x} ${y} ${right} ${bottom}`);
  };
  await inside('the list');
  await page.click(`${row('i4')} .item-pencil`);
  await inside('the form');
  await page.key('Escape');
  await press('Board');
  await inside('the boards');
  await press('Món 18');
  await page.click(row('i4'));
  assert.deepEqual([await js('store.get().view.left'), await js('store.get().view.chosen'), await held()], [null, ['v4x0'], 'canvas']);
}, { size: [560, 420] });
