/** The cards at the right, notices, strips, the paste window and the first page, with a real mouse and keyboard. */
import assert from 'node:assert/strict';
import { act, isShown, js, open, page, paste, press, see, settled, words } from './page.ts';

/** Changes what the store shows, e.g. `s.connected = false`. */
const now = (change: string) => js(`{ const s = store.get(); ${change}; store.setView({}); }`);
const card = (name: string | null) => js(`store.setView({ right: ${JSON.stringify(name)} })`);
const held = (at: string) => `Boolean(document.activeElement?.closest(${JSON.stringify(at)}))`;
const EXPORTS = 'asset-board/exports/do-choi';

act('a card takes the keyboard when it opens and gives it back when it closes', async () => {
  await open();
  await js(`document.querySelector('.canvas').focus()`);
  await card('export');
  await see(held('.export-card'), 'the keyboard is in the card');
  await card('style');
  await see(held('.style-card'), 'it goes along to the next one');
  await page.click('#style-rules');
  await js(`window.passed = 0;
    document.querySelector('.right').addEventListener('keydown', ({ key, defaultPrevented }) => { if (key === 'Escape' && !defaultPrevented) passed++; })`);
  await page.key('Escape');
  assert.equal(await js('passed'), 1, 'a field lets Escape through to the keys of the page');
  await card('style');
  await press('Đóng (Esc)', '.style-card');
  await see(`document.activeElement === document.querySelector('.canvas')`, 'back where it was');
});

act('Escape leaves a field, closes the card the keyboard is in, and only then folds the box', async () => {
  await open();
  const both = () => js(`[store.get().view.right, desk.prompt.isOpen()]`);
  await js('desk.prompt.open()');
  await card('style');
  await see(held('.style-card'), 'the keyboard is in the card');
  await page.click('#style-rules');
  await page.key('Escape');
  assert.deepEqual([await both(), await js(`${held('.style-card')} && document.activeElement.id !== 'style-rules'`)], [['style', true], true], 'out of the field, still in the card');
  await page.key('Escape');
  assert.deepEqual(await both(), [null, true]);
  // Held down it does not go on to the next.
  await js(`document.querySelector('#prompt-text').focus()`);
  await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27, autoRepeat: true });
  assert.deepEqual(await both(), [null, true]);
  await page.key('Escape');
  assert.deepEqual(await both(), [null, false]);
});

act('an export writes the settled pictures, keeps what was changed by hand, and puts old files away', async () => {
  await open();
  await card('export');
  await press('Xuất vào thư mục', '.export-card');
  await see(isShown('.came'), 'what came of it');
  assert.deepEqual([(await words('.came p'))[0], await words('.export-card h2')], ['Đã ghi 8 ảnh.', ['Xuất 8 ảnh đã chốt']]);
  await js(`disk.exports.set('${EXPORTS}/503-1.png', 'by hand'); disk.exports.set('${EXPORTS}/nhap.png', 'old')`);
  await press('Xuất vào thư mục', '.export-card');
  await see(isShown('.came-note'), 'the notes');
  assert.deepEqual(await words('.came-note'),
    ['Giữ nguyên 1 ảnh đã sửa tay: 503-1.png. Ghi lại từ board', 'Còn 1 ảnh khác trong thư mục: nhap.png. Bỏ 1 ảnh này']);
  await js(`disk.before = () => { throw new Error('không bỏ được'); }`);
  await press('Ghi lại từ board', '.export-card');
  await see(isShown('.notice.error'), 'the reason');
  assert.equal(await js(`disk.exports.get('${EXPORTS}/503-1.png')`), 'by hand', 'nothing is written over a picture that is still there');
  await js('disk.before = () => undefined');
  await press('Bỏ 1 ảnh này', '.export-card');
  await see(`!disk.exports.has('${EXPORTS}/nhap.png')`, 'the old file goes');
  await press('Ghi lại từ board', '.export-card');
  await see(`document.querySelector('.came p').innerText === 'Đã ghi 1 ảnh, 7 ảnh còn lại không đổi.'`, 'the picture of the board');
  assert.deepEqual([await words('.came-note'), await js(held('.export-card .btn.main'))], [[], true]);
});

act('the list of requests says when each was made', async () => {
  await open();
  await card('waiting');
  await see(isShown('.waiting-card'), 'the card');
  assert.match((await words('.waiting-head > strong'))[0]!, /^Tạo lúc (\d+\/\d+ )?\d\d:\d\d, 2 món$/);
});

act('an export tells which pictures that somebody changed had to go to the trash', async () => {
  await open();
  await card('export');
  await press('Xuất vào thư mục', '.export-card');
  await see(isShown('.came'), 'what came of it');
  await js(`disk.exports.set('${EXPORTS}/503-1.png', 'by hand'); store.setBoard({ export: { square: true } })`);
  await press('Xuất vào thư mục', '.export-card');
  await see(isShown('.came-note'), 'the note');
  assert.deepEqual(await words('.came-note'), ['Đã chuyển 1 ảnh sửa tay hoặc có sẵn vào asset-board/trash, vì board có ảnh mới cho tên đó: 503-1.png.']);
});

act('the list follows the pattern, and a line of it goes to its picture', async () => {
  await open();
  await js(`store.setBoard({ export: { pattern: '{ten}-{SO2}' } })`);
  await card('export');
  assert.equal(await js(`document.querySelector('#export-pattern').value`), '{tên}-{số2}', 'marks are read with their accents');
  assert.equal((await words('.file'))[0], 'lo-thuy-tinh-01.png Lọ thuỷ tinh 224 px');
  // look.mjs keeps the page from the clipboard, and with it from this way to write.
  await js('delete document.execCommand');
  await press('{mã}', '.export-card');
  assert.equal(await js('store.get().open.board.export.pattern'), '{tên}-{số2}-{mã}');
  await js(`window.asked = []; desk.canvas.look = (...all) => asked.push(all)`);
  await page.click('.files li:nth-child(3) button');
  assert.deepEqual(await js('[store.get().view.chosen, asked]'), [['v4x0'], [[['v4x0'], 1.4]]]);
  await js(`store.editItem('i4', { code: '' })`);
  await see(isShown('.problems'), 'what is missing');
  assert.equal(await js(`document.querySelector('.export-card .btn.main').disabled`), true);
  await press('Sửa món', '.problems');
  assert.deepEqual(await js('[store.get().view.left, store.get().view.item]'), ['items', 'i4']);
});

act('a style that cannot be found is said so, and a new one gets the keyboard with a pasted picture', async () => {
  await open();
  await card('style');
  await now(`s.open = { ...s.open, board: { ...s.open.board, styleId: 'gone' } }`);
  await see(isShown('.style-lost'), 'the sentence');
  assert.deepEqual([await words('.style-card .dd'), await words('.refs-block')], [['Chọn bộ khác'], []]);
  await open('board=empty');
  await card('style');
  await press('Tạo bộ phong cách', '.style-card');
  await page.key('Enter');
  assert.deepEqual(await words('dialog .bad-text'), ['Cần có tên.']);
  await page.type('Mềm');
  await page.key('Enter');
  await see(`${held('.style-card')} && ${isShown('.refs-block')}`, 'the keyboard is in the card');
  await paste();
  await see('store.get().project.styles[0].refs.length === 1', 'its first reference picture');
  await press('Bỏ ảnh mẫu 1', '.style-card');
  await see('store.get().project.styles[0].refs.length === 0', 'and away with it');
});

act('open requests: once more, given up, and the card goes with the last of them', async () => {
  await open();
  await card('waiting');
  await see(isShown('.waiting-card'), 'the card');
  assert.deepEqual(await words('.waiting-reasons'), ['“Hết lượt tạo ảnh, thử lại sau 13:00” (Đồng hồ quả quýt và Chậu xương rồng)']);
  assert.equal((await words('.waiting-head ~ p'))[1], 'Còn chờ 2 ảnh, lỗi 2 ảnh');
  await press('Tới ảnh', '.waiting-card');
  assert.equal(await js('store.get().view.chosen.length'), 4);
  await js(`await desk.act.ask({ kind: 'items', items: ['i14'] })`);
  await press('Chép lại cả 2 yêu cầu', '.waiting-card');
  await see(`copied.at(-1).startsWith('Làm lần lượt 2 file')`, 'one line for both');
  await press('Bỏ chờ', '.waiting-card');
  await see(`document.querySelectorAll('.waiting-list > li').length === 1 && ${held('.waiting-card li')}`, 'the other one, with the keyboard');
  await press('Bỏ chờ', '.waiting-card');
  await see('store.get().view.right === null', 'the card goes');
});

act('notices: four at most, errors stay, and beside them the canvas is free', async () => {
  await open();
  await js(`desk.act.turnDown(['v5x0'])`);
  await press('Hoàn tác', '.notice');
  await see(`store.get().open.items[5].variants[0].state === 'picked' && !(${isShown('.notice')})`, 'taken back');
  await js(`for (const n of [1, 2, 3, 4, 5]) store.notify('error', 'Lỗi ' + n)`);
  assert.deepEqual(await words('.notice'), ['Lỗi 2', 'Lỗi 3', 'Lỗi 4', 'Lỗi 5']);
  await press('Đóng thông báo', '.notice');
  assert.deepEqual(await words('.notice'), ['Lỗi 1', 'Lỗi 3', 'Lỗi 4', 'Lỗi 5']);
  const under = await js(`(() => { const { left, right, top } = document.querySelector('.notice').getBoundingClientRect();
    return [left - 5, right + 5].map((x) => Boolean(document.elementFromPoint(x, top + 9).closest('.canvas'))); })()`);
  assert.deepEqual(under, [true, true]);
  await js(`navigator.clipboard.writeText = async () => { throw new Error('no'); };
    document.execCommand = () => false; void store.sendToChat('dòng cho chat').catch(() => {})`);
  await see(isShown('.notice .to-copy'), 'the line to copy by hand');
  await page.click('.notice .to-copy');
  assert.equal(await js('String(getSelection())'), 'dòng cho chat');
});

act('strips say that the board only shows and that the connection is gone; every control stays, none works', async () => {
  await open('reading');
  await now('s.connected = false');
  await card('export');
  await see(isShown('.strip.bad'), 'the strips');
  assert.deepEqual((await words('.strip')).map((text) => text.slice(0, 14)), ['Chỉ xem. Asset', 'Mất kết nối vớ']);
  const free = await js(`[...document.querySelectorAll('.export-card :is(input, .chip, .btn)')]
    .filter((one) => one.checkVisibility() && !one.disabled && !one.readOnly).length`);
  assert.equal(free, 0);
});

act('the free space follows bars, cards and box at every width', async () => {
  await open();
  const inset = (side: string) => js<number>(`parseFloat(document.getElementById('app').style.getPropertyValue('--inset-${side}'))`);
  await js(`store.setView({ left: 'items', right: 'export' })`);
  await settled();
  assert.deepEqual([await inset('left'), await inset('right')], [316, 328]);
  await page.size(1000, 700);
  await settled();
  assert.deepEqual([await js('store.get().view.right'), await inset('left'), await inset('right')], [null, 316, 12], 'one card at a time');
  await card('export');
  await settled();
  assert.deepEqual([await js('store.get().view.left'), await inset('left'), await inset('right')], [null, 12, 328], 'the one that was there first makes way');
  await js(`Object.assign(document.querySelector('.prompt').style, { width: '760px', height: '300px' })`);
  await settled();
  const edge = (at: string, side: string) => js<number>(`document.querySelector('${at}').getBoundingClientRect().${side}`);
  const [end, box] = [await edge('.export-card', 'bottom'), await edge('.prompt', 'top')];
  assert.ok(end < box && await inset('bottom') > 300, `the card ends at ${end}, the box begins at ${box}`);
  for (let width = 1240; width >= 390; width -= 85) { await page.size(width, 700); await settled(); }
  assert.deepEqual([await inset('left'), await inset('right'), await js('loops')], [12, 12, []], 'a small window has its card over the canvas');
});

act('in a very low window the box keeps its button and a line of the table in sight', async () => {
  for (const [width, height] of [[560, 420], [1000, 400]] as const) {
    await open('', width, height);
    await js(`desk.prompt.many(['i14', 'i15', 'i16'])`);
    await see(isShown('.many tr[data-id]'), 'the table');
    await settled();
    const [bars, box, button, table, line] = await js<{ top: number; bottom: number }[]>(`['.top', '.prompt', '.prompt-go', '.many', '.many tr[data-id]']
      .map((at) => document.querySelector(at).getBoundingClientRect().toJSON())`);
    assert.ok(box!.top >= bars!.bottom && box!.bottom <= height && button!.bottom <= box!.bottom, `the box from ${box!.top} to ${box!.bottom}, its button to ${button!.bottom}`);
    assert.ok(line!.bottom <= table!.bottom && table!.bottom <= button!.top, `a line to ${line!.bottom}, the table to ${table!.bottom}, the button from ${button!.top}`);
  }
});

act('a pasted table: what is there already is not ticked, and the box gets the new items', async () => {
  await open();
  await js(`window.many = []; desk.prompt.many = (ids) => many.push(ids.length); store.setView({ pasting: '' })`);
  await see(held('.paste'), 'the window');
  await page.type('Mã\tTên\n503\tTách sứ\n521\tChậu cây\n522\tHộp nhạc');
  await see(`document.querySelectorAll('.paste tbody tr').length === 3`, 'its lines');
  assert.deepEqual(await words('.paste .known'), ['đã có']);
  await page.key('Escape');
  await js(`store.setView({ pasting: '' })`);
  await press('Thêm 2 món', '.paste');
  await see('many.length === 1', 'the box');
  assert.deepEqual([await js('many'), await js('store.get().open.items.length')], [[2], 20]);
});

act('the first board is made with a name, then the keyboard is on the canvas', async () => {
  await open('board=none');
  await see(held('#first-board'), 'the field');
  await page.type('Nhà bếp');
  await page.key('Enter');
  await see(`store.get().open && document.activeElement === document.querySelector('.canvas')`, 'the board');
});

act('no errors in the page', async () => { assert.deepEqual(page.errors, []); });
