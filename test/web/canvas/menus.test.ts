/** The menus of the canvas, the bars at the top, and what a person brings: files that are dropped or chosen, pasted pictures and lists. */
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, beforeEach } from 'node:test';
import { act, atRest, button, choose, chosen, click, js, menu, middle, open, page, pick, picture, root, said, see, stateOf, view } from './commands.ts';

const PNG = join(root, 'docs/man-hinh.png');
const own = mkdtempSync(join(tmpdir(), 'asset-board-notes-'));
const NOTE = join(own, 'ghi chú.txt');
writeFileSync(NOTE, 'chỉ là chữ');
after(() => { rmSync(own, { recursive: true, force: true }); });
/** On the canvas, beside all pictures. */
const GROUND: [number, number] = [1300, 700];
const RIGHT = { button: 'right' };
beforeEach(async () => { if (page) await open(); });
const awaited = () => js<string>(`document.querySelector('.tile.waiting').dataset.id`);

act('the menu of one picture, and of several with their number', async () => {
  await click(picture('v1x1'), RIGHT);
  assert.deepEqual(await menu(), [
    'Chốt', 'Bỏ ảnh', 'Vẽ lại từ ảnh này', 'Tạo thêm bản mới', 'Vẽ món mới theo ảnh này', 'Lấy lại câu mô tả', 'So với ảnh gốc', 'Sửa ảnh', 'Cắt khung', 'Dùng làm ảnh mẫu', 'Dùng làm khuôn chung', 'Chuyển sang món khác', 'Chọn cả nhóm nối nhau (2)', 'Sửa món', 'Lưu PNG',
  ]);
  await pick('Chọn cả nhóm nối nhau (2)');
  assert.deepEqual(await chosen(), ['v1x0', 'v1x1']);
  await choose('v0x0', 'v3x0', await awaited());
  await click(picture('v3x0'), RIGHT);
  assert.deepEqual(await menu(), [
    'Xếp gọn', 'Chốt (2)', 'Bỏ ảnh (2)', 'Vẽ lại từ ảnh này (2)', 'Tạo thêm bản mới (2)', 'Vẽ món mới theo ảnh này (2)', '(Lấy lại câu mô tả)', 'So hai ảnh này', '(Sửa ảnh)', '(Cắt khung)', 'Dùng làm ảnh mẫu (2)', '(Dùng làm khuôn chung)', 'Chuyển sang món khác (2)', '(Sửa món)', 'Lưu PNG (2)',
  ]);
  await pick('Chốt (2)');
  assert.deepEqual([await stateOf('v0x0'), await stateOf('v3x0')], ['picked', 'picked']);
  await click(picture('v3x0'), RIGHT);
  await pick('Bỏ chốt (2)');
  assert.equal(await stateOf('v0x0'), 'new');
  await choose('v3x0');
  await click(picture('v3x0'), RIGHT);
  await pick('Sửa món');
  assert.deepEqual([await view('left'), await view('item')], ['items', 'i3']);
});

act('in a very low window the menu stays on the page, and its last line can be reached', async () => {
  await open('', [560, 360]);
  await click(picture('v1x1'), RIGHT);
  const isInside = (at: string) => js<boolean>(`(({ top, bottom }) => top >= 0 && bottom <= innerHeight)(${at}.getBoundingClientRect())`);
  assert.ok(await isInside(`document.querySelector('.menu')`), 'the menu');
  await page.key('ArrowUp');
  assert.deepEqual([await js('document.activeElement.textContent'), await isInside('document.activeElement')], ['Lưu PNG', true]);
});

act('a place that waits is given up or asked for again with its whole request', async () => {
  await click(picture(await awaited()), RIGHT);
  assert.deepEqual(await menu(), ['Chép lại yêu cầu', 'Bỏ chờ']);
  assert.equal(await js(`document.querySelector('.menu-note').textContent`), '4 ảnh');
  await pick('Chép lại yêu cầu');
  await see('copied.length === 1', 'its line is copied');
  await see(`store.get().open.requests[0].shots.every(({ state }) => state === 'waiting')`, 'what failed waits again');
  await click(picture(await awaited()), RIGHT);
  await pick('Bỏ chờ');
  await see(`!document.querySelector('.tile.waiting') && document.querySelector('${button('Yêu cầu')}').hidden`, 'nothing waits');
});

act('the menu of the ground shows, hides and chooses, and has the backdrops', async () => {
  const at = () => page.click(...GROUND, RIGHT);
  await at();
  assert.deepEqual(await menu(), [
    'Tạo cả loạt từ danh sách', 'Thêm ảnh từ máy', 'Ẩn tên món', 'Ẩn mũi tên', 'Ẩn chấm nền', 'Hiện ảnh đã bỏ (1)', 'Nền xem thử…', 'Chọn ảnh của món chưa chốt đủ',
  ]);
  const flips = [
    ['Ẩn tên món', 'names', false], ['Hiện tên món', 'names', true], ['Ẩn mũi tên', 'arrows', false], ['Ẩn chấm nền', 'dots', false],
    ['Hiện ảnh đã bỏ (1)', 'rejected', true], ['Ẩn ảnh đã bỏ', 'rejected', false],
  ] as const;
  for (const [line, name, now] of flips) {
    if (!(await menu()).length) await at();
    await pick(line);
    assert.equal(await view(name), now, line);
  }
  await at();
  await pick('Nền xem thử…');
  assert.deepEqual(await menu(), ['Theo giao diện', 'Trắng', 'Xám', 'Tối', 'Gỗ ấm']);
  await pick('Gỗ ấm');
  assert.equal(await view('backdrop'), 'warm');
  await at();
  await pick('Chọn ảnh của món chưa chốt đủ');
  assert.deepEqual(await chosen(), ['v0x0', 'v0x1', 'v3x0', 'v3x1', 'v6x0', 'v9x0'], 'item 5 needs two, its one picture is settled');
  await choose();
  await click(button('Tự xếp'));
  assert.deepEqual(await menu(), ['Theo món', 'Theo ảnh gốc', 'Gọn tại chỗ', 'Lưới', 'Một hàng', 'Một cột', 'Tự xếp mỗi khi tạo ảnh', '(Trả ảnh về chỗ trước khi tự xếp)']);
  await pick('Lưới');
  await click(button('Tự xếp'));
  assert.equal(await js(`document.querySelector('.menu [aria-checked="true"]').textContent`), 'Lưới');
});

act('one line of a menu looks chosen, the one that Enter takes, and none when nobody came to one yet', async () => {
  const lit = () => js<string[]>(`(() => { const lines = [...document.querySelectorAll('.menu button')];
    return lines.filter((line) => getComputedStyle(line).backgroundColor !== 'rgba(0, 0, 0, 0)').map((line) => line.innerText.trim()); })()`);
  const line = (name: string) => js<[number, number]>(`(() => { const r = [...document.querySelectorAll('.menu button')].find((one) => one.innerText.trim() === '${name}').getBoundingClientRect(); return [r.x + 30, r.y + r.height / 2]; })()`);
  await click(picture('v1x1'), RIGHT);
  assert.deepEqual(await lit(), [], 'opened with the mouse');
  await page.key('Escape');
  await click(button('Tự xếp'));
  assert.deepEqual(await lit(), ['Theo món'], 'the one that holds');
  await page.move(...await line('Lưới'));
  assert.deepEqual(await lit(), ['Lưới']);
  await page.key('ArrowDown');
  assert.deepEqual(await lit(), ['Một hàng'], 'the arrows go on from there, also while the pointer rests');
  await page.key('Enter');
  await click(button('Tự xếp'));
  assert.deepEqual(await lit(), ['Một hàng'], 'it was taken');
});

act('a menu without a line that holds begins at its first line for the keyboard, and at none for the mouse', async () => {
  const held = () => js<string>(`document.activeElement.closest('.menu button')?.innerText.trim() ?? ''`);
  await js(`store.setView({ left: 'boards' })`);
  const more = '.board-row.on .icon-btn';
  await see(`document.querySelector('${more}')?.checkVisibility()`, 'the button');
  await click(more);
  assert.equal(await held(), '');
  await page.key('ArrowDown');
  assert.equal(await held(), 'Đổi tên');
  await page.key('Escape');
  await page.key('Enter');
  assert.equal(await held(), 'Đổi tên');
  await page.key('Escape');
});

act('in a window that only shows, whatever would change something is off', async () => {
  await open('reading');
  await click(picture('v1x1'), RIGHT);
  assert.deepEqual((await menu()).filter((line) => !line.startsWith('(')), ['Lấy lại câu mô tả', 'So với ảnh gốc', 'Chọn cả nhóm nối nhau (2)', 'Sửa món']);
  await page.key('Escape');
  await page.click(...GROUND, RIGHT);
  assert.deepEqual((await menu()).slice(0, 3), ['(Tạo cả loạt từ danh sách)', '(Thêm ảnh từ máy)', 'Ẩn tên món']);
  await page.key('Escape');
  assert.deepEqual(await js(`[...document.querySelectorAll('.top button:disabled')].map((one) => one.getAttribute('aria-label'))`), ['Hoàn tác', 'Làm lại', 'Tự xếp']);
});

/** Lets files hang over a point, and drops them there. `over` runs before the drop. */
async function drop(files: string[], [x, y]: [number, number], over = async () => {}, items: { mimeType: string; data: string }[] = []): Promise<void> {
  const data = { items, files, dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'dragOver']) await page.send('Input.dispatchDragEvent', { type, x, y, data });
  await over();
  await page.send('Input.dispatchDragEvent', { type: 'drop', x, y, data });
}

act('files dropped on a picture go to its item, on the ground the board asks, and none replaces the page', async () => {
  await js(`window.effects = []; addEventListener('dragover', ({ dataTransfer }) => effects.push(dataTransfer.dropEffect))`);
  const lit = () => js<string[]>(`[...document.querySelectorAll('.receiving')].map((one) => one.dataset.id)`);
  await drop([PNG, NOTE], await middle(picture('v3x0')), async () => { assert.deepEqual([await lit(), await js('effects.at(-1)')], [['v3x0'], 'copy']); });
  assert.deepEqual([await lit(), await said()], [[], 'Không thêm được ghi chú.txt vì đó không phải ảnh.']);
  await see(`store.get().view.chosen[0] === store.get().open.items[3].variants[2]?.id`, 'it is one of the item');
  // The canvas moves to where the new one can be seen.
  await atRest();
  const [x, y] = await middle(picture('v3x0'));
  const data = { items: [], files: [PNG], dragOperationsMask: 1 };
  for (const type of ['dragEnter', 'dragOver', 'dragOver', 'dragCancel']) await page.send('Input.dispatchDragEvent', { type, x, y, data });
  await page.move(...GROUND);
  assert.deepEqual(await lit(), [], 'given up');
  const spot = await js<[number, number]>(`desk.canvas.spotAt({ clientX: ${GROUND[0]}, clientY: ${GROUND[1]} })`);
  await drop([PNG], GROUND);
  await see(`document.querySelector('dialog.choose')?.innerText.includes('món nào')`, 'the board asks');
  // Fewer items are left with each letter, and nothing moves under the hand.
  const sides = () => js<number[]>(`(({ top, bottom }) => [top, bottom].map(Math.round))(document.querySelector('dialog.choose').getBoundingClientRect())`);
  const before = await sides();
  for (const letter of ['g', 'ấ', 'u', 'z']) { await page.type(letter); assert.deepEqual(await sides(), before, letter); }
  await click('dialog.choose .btn');
  await see(`store.get().open.items.at(-1).variants.length === 1`, 'an item of its own');
  assert.deepEqual(await js(`store.get().open.layout.places[store.get().open.items.at(-1).variants[0].id]`), spot.map(Math.round));
  await click(button('Xuất'));
  await drop([PNG], await middle('.export-card'), async () => { assert.deepEqual([await lit(), await js('effects.at(-1)')], [[], 'none']); });
  await drop([PNG], await middle('.top .bar'));
  // A link that is dragged here from elsewhere would be opened as well.
  const link = { mimeType: 'text/uri-list', data: new URL('/anywhere', await js<string>('location.href')).href };
  await drop([], GROUND, async () => { assert.equal(await js('effects.at(-1)'), 'none'); }, [link]);
  await page.sleep(200);
  assert.deepEqual([await js('window.ready'), await js(`document.querySelector('dialog') === null || !document.querySelector('dialog').open`)], [true, true]);
});

act('a file that is let go the moment it comes over something else is taken there, and the browser never opens it in place of the board', async () => {
  const data = { items: [], files: [PNG], dragOperationsMask: 1 };
  const [tile, bar] = [await middle(picture('v3x0')), await middle('.top .bar')];
  for (const to of [bar, tile]) {
    // Of what is new under the pointer the browser says only that it was entered.
    for (const [type, [x, y]] of [['dragEnter', GROUND], ['dragOver', GROUND], ['drop', to]] as const) await page.send('Input.dispatchDragEvent', { type, x, y, data });
  }
  await see('store.get().open.items[3].variants.length === 3', 'it is one of the item');
  assert.equal(await js('document.visibilityState'), 'visible');
});

act('own pictures that were added are chosen and brought into sight', async () => {
  await js(`desk.canvas.look(['v3x1'], 4)`);
  await page.sleep(400);
  await drop([PNG], await middle(picture('v3x1')));
  await see('store.get().open.items[3].variants.length === 3', 'it is one of the item');
  const id = await js<string>('store.get().open.items[3].variants.at(-1).id');
  assert.deepEqual(await chosen(), [id]);
  await see(`(() => { const r = document.querySelector('${picture(id)}')?.getBoundingClientRect(); return r && r.left >= 0 && r.top >= 60 && r.right <= innerWidth && r.bottom <= innerHeight - 60; })()`, 'all of it can be seen');
  assert.equal(await js('desk.canvas.scale()'), 4, 'as near as before');
});

act('pictures chosen from the disk go to the point of the click', async () => {
  await js(`window.brought = []; desk.act.bring = async (files, at, onto) => { brought.push([files.map(({ name }) => name).join(), ...at.map(Math.round), onto ?? null]); }`);
  await page.send('Page.setInterceptFileChooserDialog', { enabled: true });
  const opened = new Promise<{ backendNodeId: number; mode: string }>((done) => page.waiting.set('Page.fileChooserOpened', done));
  const spot = await js<[number, number]>(`desk.canvas.spotAt({ clientX: ${GROUND[0]}, clientY: ${GROUND[1]} }).map(Math.round)`);
  await page.click(...GROUND, RIGHT);
  await pick('Thêm ảnh từ máy');
  const { backendNodeId, mode } = await opened;
  await page.send('DOM.setFileInputFiles', { files: [PNG], backendNodeId });
  await see('brought.length === 1', 'the chosen file');
  assert.deepEqual([mode, await js('brought[0]')], ['selectMultiple', ['man-hinh.png', ...spot, null]]);
  await page.send('Page.setInterceptFileChooserDialog', { enabled: false });
});

/** Pastes where the keyboard is: these texts, and a picture. */
const paste = (texts: Record<string, string>, withPicture = false) => js(`(() => { const clip = new DataTransfer();
  if (${withPicture}) clip.items.add(new File(['x'], 'image.png', { type: 'image/png' }));
  for (const [type, text] of Object.entries(${JSON.stringify(texts)})) clip.setData(type, text);
  document.activeElement.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: clip })); })()`);

act('a pasted picture goes to the item of the chosen one, a pasted list opens its window', async () => {
  await js(`window.brought = []; desk.act.bring = async (files, at, onto) => { brought.push(onto ?? 'asks'); }`);
  for (const ids of [['v3x1'], ['v3x0', 'v3x1'], ['v3x0', 'v0x0'], []]) { await choose(...ids); await paste({}, true); }
  assert.deepEqual(await js('brought'), ['v3x1', 'v3x0', 'asks', 'asks']);
  for (const [text, pasting] of [['một từ', null], ['60\tGấu', '60\tGấu'], ['Gấu\nBình', 'Gấu\nBình']] as const) {
    await paste({ 'text/plain': text });
    assert.equal(await view('pasting'), pasting);
    await js('store.setView({ pasting: null })');
    // The window says a moment later that it is closed.
    await page.sleep(60);
  }
  await paste({ 'text/plain': '60\tGấu', 'text/html': '<table>' }, true);
  assert.equal(await view('pasting'), '60\tGấu', 'cells carry a picture of themselves');
  assert.equal(await js('brought.length'), 4);
  await js('store.setView({ pasting: null })');
  await js(`store.setView({ left: 'items' })`);
  await js(`document.querySelector('#items-find').focus()`);
  await paste({ 'text/plain': 'Gấu\nBình' });
  assert.equal(await view('pasting'), null, 'a field keeps what is pasted into it');
});

act('a picture that is pasted while somebody writes goes to the board, text stays with the field', async () => {
  await js(`window.brought = []; desk.act.bring = async (files, at, onto) => { brought.push(onto ?? 'asks'); }; store.setView({ left: 'items', chosen: ['v3x1'] })`);
  for (const field of ['#items-find', '#prompt-text']) {
    if (field === '#prompt-text') await js('desk.prompt.open()');
    await js(`document.querySelector('${field}').focus()`);
    await paste({ 'text/plain': 'Gấu' });
    assert.deepEqual(await js('brought'), [], 'text is no picture');
    await paste({}, true);
    assert.deepEqual([await js('brought.splice(0)'), await js(`document.activeElement.matches('${field}')`)], [['v3x1'], true], field);
  }
});

act('the bars never overlap, words go first and the way back stays', async () => {
  await js(`store.get().project.name = 'Game sắp xếp phòng, bản mùa hè 2027'; store.renameBoard('Đồ chơi trong phòng của bé, tủ kính và kệ sách')`);
  const look = () => js<{ apart: number; out: string[]; seen: string[]; words: string }>(`(() => {
    const shown = (at) => [...document.querySelectorAll(at)].filter((one) => one.checkVisibility());
    const box = (one) => one.getBoundingClientRect();
    const [names, tools] = shown('.top > .bar');
    const isOut = (one) => box(one).left < 0 || box(one).right > innerWidth || one.scrollWidth > one.clientWidth + 1;
    return { apart: box(tools).left - box(names).right, seen: shown('.top button').map((one) => one.getAttribute('aria-label')),
      words: tools.innerText.replace(/\\s+/g, ' ').trim(), out: shown('.top button, .top .bar').filter(isOut).map((one) => one.className) }; })()`);
  const all = /Chờ 2 ảnh, 2 lỗi/;
  for (const [width, words] of [[1440, all], [1000, all], [760, all], [759, /% 4 8$/], [560, /% 4 8$/], [390, /^4 8$/]] as const) {
    await page.size(width, 700);
    await page.sleep(80);
    const { apart, out, seen, words: found } = await look();
    assert.ok(apart >= 8, `${width}: ${apart} px between them`);
    assert.deepEqual(out, [], `${width}: nothing leaves the page or its button`);
    assert.match(found, words, String(width));
    assert.ok(seen.includes('Hoàn tác') && seen.includes('Làm lại'), `${width}: ${seen.join()}`);
  }
  await page.size(1440, 900);
  await js(`desk.canvas.zoomTo(1.5)`);
  const says = (percent: string) => see(`document.querySelector('.percent').textContent === '${percent}'`, 'the button goes along');
  await says('150%');
  await click('.percent');
  assert.equal(await js('desk.canvas.scale()'), 1);
  await says('100%');
  await open('board=empty');
  assert.deepEqual(await js(`[...document.querySelectorAll('.top button:disabled')].map((one) => one.getAttribute('aria-label'))`), ['Hoàn tác', 'Làm lại', 'Xem hết', 'Tự xếp']);
  assert.equal(await js(`document.querySelector('.top .badge').className`), 'badge', 'nothing is settled');
});

act('no errors in the page', async () => { assert.deepEqual(page.errors, []); });
