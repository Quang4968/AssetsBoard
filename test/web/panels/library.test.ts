/** The window with the library of a style and its part of the card, with a real mouse and keyboard. */
import assert from 'node:assert/strict';
import { act, begin, card, file, js, library, many, menu, openWindow, page, press, said, see, selected, STYLE, tile, words } from './librarypage.ts';
import { open } from '../page.ts';

const label = () => js<string>(`document.querySelector('.library-ai .prompt-ask .btn span').textContent`);
const beside = () => js<string>(`document.querySelector('.library-ai > p').textContent`);

act('the card says what a library is for, and with one what is in it', async () => {
  await open();
  await card();
  assert.deepEqual((await words('.library-block > div'))[0], 'Kho ảnh mẫu Thả cả bộ ảnh có sẵn của game vào đây, vài chục tới vài trăm ảnh. Mỗi lần vẽ, board tự chọn vài ảnh hợp món nhất để gửi kèm. Thêm cả thư mục… Chọn ảnh…');
  assert.deepEqual(await words('.refs-head'), ['Ảnh mẫu 3/3, luôn đi kèm', 'Kho ảnh mẫu']);
  assert.deepEqual(await js(`[...document.querySelectorAll('.library-block input')].map((one) => [one.webkitdirectory, one.multiple])`), [[true, true], [false, true]], 'one asks for a whole folder');
  await begin('keys=gemini', { names: many(43), refs: 3 });
  await card();
  assert.deepEqual(await words('.library-block > div'), ['Kho ảnh mẫu 43 ảnh Mở kho Mỗi lần vẽ kèm được 4 ảnh, mà ảnh mẫu đã lấy 3. Bớt ảnh mẫu thì kho góp được nhiều hơn.']);
  assert.equal(await js(`document.querySelectorAll('.library-few img').length`), 5);
  await begin('keys=gemini', { names: many(3), refs: 1 });
  await card();
  assert.match((await words('.library-says')).join(), /^AI chưa xem kho nên board chọn theo tên file\.$/);
  await begin('', { names: many(3), refs: 0 });
  await card();
  assert.deepEqual([await words('.library-says'), await words('.refs-none')], [[], []], 'where no AI writes nobody speaks of one, and pictures of the library go along');
});

act('the card switches the base of the board off, and lets another one be chosen', async () => {
  await begin('', { names: ['cô gái', 'anh ấy', 'kiếm'], bases: [0], base: 0 });
  await card();
  assert.equal((await words('.library-based'))[0], 'Mọi món mới trên board này giữ nguyên hình này, chỉ đổi những gì bạn tả. Đổi… Tắt');
  await press('Tắt', '.library-based');
  await see(`document.querySelector('.library-based').innerText.startsWith('Đang tắt.')`, 'it is off');
  assert.deepEqual((await library()).base, {});
  await press('Chọn…', '.library-based');
  await see(`document.querySelector('dialog.library.choosing')?.open`, 'the window to choose one');
  assert.deepEqual([await words('.library .title'), await words('.library-side, .library-ai, .library-foot, .library-intro')], [['Chọn khuôn chung'], []]);
  await page.click(tile(1));
  assert.equal(await js(`document.querySelector('dialog.library')`), null);
  assert.deepEqual(Object.values((await library()).base), [file(1)]);
  assert.equal(await said(), 'Từ giờ mọi món mới trên board này vẽ theo khuôn chung “anh ấy”.');
});

act('pictures are selected as everywhere, and the side is about just those', async () => {
  await begin('', { names: many(14) });
  await openWindow();
  assert.deepEqual(await words('.library-side'), [(await js<string>(`document.querySelector('.library-side > p').textContent`))]);
  await page.click(tile(1));
  assert.deepEqual([await selected(), await words('.library-title')], [['mon_1'], ['Đồ/mon_1']]);
  await page.click(tile(4), { mods: 'shift' });
  assert.deepEqual(await selected(), ['mon_1', 'mon_2', 'mon_3', 'mon_4']);
  await page.click(tile(2), { mods: 'meta' });
  assert.deepEqual([await selected(), await words('.library-title'), await words('.library-side .btn')], [['mon_1', 'mon_3', 'mon_4'], ['3 ảnh đang chọn'], ['Bỏ 3 ảnh khỏi kho']]);
  await press('Bỏ 3 ảnh khỏi kho', '.library');
  assert.deepEqual([(await library()).pictures.length, await words('.library-told')], [11, ['Đã bỏ 3 ảnh khỏi kho ảnh mẫu. Hoàn tác']], 'a notice of the page would lie under the window');
  await press('Hoàn tác', '.library');
  assert.equal((await library()).pictures.length, 14);
  await js(`document.querySelector(${JSON.stringify(tile(0))}).focus()`);
  await page.key('ArrowRight');
  await page.key('ArrowRight', { mods: 'shift' });
  assert.deepEqual(await selected(), ['mon_1', 'mon_2']);
  await page.key('ArrowDown');
  assert.equal((await selected()).length, 1, 'down to the picture below');
  await page.key('Delete');
  assert.equal((await library()).pictures.length, 13);
  assert.equal(await js(`document.activeElement.className`), 'library-tile', 'and on with the next one');
});

act('its words are typed beside it and searched by, whatever the accents', async () => {
  await begin('', { names: ['toc_dai', 'kiem', 'mu'] });
  await openWindow();
  await page.click(tile(1));
  await page.click('#library-words');
  await page.type('Gươm gỗ, nâu');
  await page.click('.library-tools .field');
  await page.type('guom');
  assert.deepEqual(await words('.library-tile'), ['kiem']);
  assert.deepEqual(await words('.library-head span'), ['1/3 ảnh']);
  await page.type('x');
  assert.deepEqual(await words('.library-nothing'), ['Không có ảnh nào khớp. Thử từ khác, hoặc xoá chữ đang tìm để thấy tất cả.']);
  await see(`disk.libraries.get('${STYLE}').pictures[1].words === 'Gươm gỗ, nâu'`, 'it is saved');
});

act('one that always goes along, the base of the board, and one whose file is gone say so on the picture', async () => {
  await begin('', { names: many(4), refs: 2, bases: [3], base: 3, lost: [2] });
  await openWindow();
  await page.click(tile(0));
  await press('Luôn đi kèm', '.library');
  await page.click(tile(1));
  const always = `[...document.querySelectorAll('.library-side .btn')][0]`;
  assert.deepEqual(await js(`[${always}.disabled, ${always}.title]`), [true, 'Đã đủ 3 ảnh luôn đi kèm. Bỏ bớt một ảnh rồi thử lại.']);
  assert.deepEqual(await words('.library-tile'), ['Luôn đi kèm mon_0', 'mon_1', 'Thiếu file mon_2', 'Khuôn chung mon_3']);
  await page.click(tile(3));
  await press('Tắt khuôn chung', '.library');
  assert.deepEqual((await library()).base, {});
  await page.click(tile(0));
  await press('Luôn đi kèm', '.library');
  assert.equal(await js(`store.get().project.styles.find(({ id }) => id === '${STYLE}').refs.length`), 2, 'pressed once more it does not any longer');
});

/** The next sheet waits until `go` is called. */
const slowly = () => js(`disk.before = (call) => (call.startsWith('look') ? new Promise((done) => { window.go = done; }) : undefined)`);

act('an AI looks at all of it sheet by sheet: what is sent is said before, how far it is meanwhile, and its rules wait for a press', async () => {
  await begin('keys=gemini,claude', { names: many(43) });
  await openWindow();
  await see(`document.querySelector('.library-ai .prompt-ask .btn span').textContent === 'Nhờ Gemini xem kho'`, 'the button');
  assert.equal(await beside(), 'Gửi ảnh thu nhỏ, tên file của kho và quy tắc đang có tới Google, mỗi lượt 30 ảnh, 2 lượt.');
  await slowly();
  await press('Nhờ Gemini xem kho', '.library');
  await see(`window.go`, 'the first sheet');
  assert.equal(await beside(), 'Gemini đang xem, 0/43 ảnh');
  await js(`{ const next = go; window.go = undefined; next(); }`);
  await see(`window.go && document.querySelector('.library-ai > p').textContent === 'Gemini đang xem, 30/43 ảnh'`, 'the second one');
  assert.deepEqual(await words('.library-offer h3, .library-offer p'), ['Gemini đề xuất quy tắc vẽ', 'Nghĩa là: Hình tròn mềm, viền nâu mảnh.', 'Quy tắc đang có sẽ được thay.']);
  assert.equal((await library()).pictures.filter(({ words: said }) => said).length, 30, 'what has come is there already');
  await js(`{ disk.before = () => undefined; go(); }`);
  await see(`document.querySelector('.library-ai .prompt-ask .btn span').textContent === 'Nhờ Gemini đề xuất lại quy tắc'`, 'all have words');
  const rules = () => js<string>(`store.get().project.styles.find(({ id }) => id === '${STYLE}').rules`);
  assert.match(await rules(), /^Soft painterly/, 'nobody has pressed anything');
  await page.click('.library-offer textarea');
  await page.key('End');
  await page.type(' No text.');
  await press('Dùng quy tắc này', '.library');
  assert.equal(await rules(), 'Soft shapes, thin brown outline. No text.');
  assert.deepEqual([await words('.library-offer'), await words('.library-told')], [[], ['Đã đổi quy tắc vẽ của bộ “TidySort”. Hoàn tác']]);
  await press('Hoàn tác', '.library');
  assert.match(await rules(), /^Soft painterly/);
  assert.deepEqual(await js(`disk.log.filter((call) => call.startsWith('look'))`), ['look gemini 30', 'look gemini 13']);
});

act('the window can be closed meanwhile, a later sheet that fails costs nothing of the first, and only new pictures are asked about', async () => {
  await begin('keys=gemini', { names: [...many(40), 'cũ: mũ'], refs: 1 });
  await openWindow();
  await see(`document.querySelector('.library-ai .prompt-ask .btn span').textContent === 'Nhờ Gemini xem 40 ảnh mới'`, 'the button');
  assert.equal(await beside(), 'Gửi ảnh thu nhỏ và tên file của kho tới Google, mỗi lượt 30 ảnh, 2 lượt.');
  await slowly();
  await press('Nhờ Gemini xem 40 ảnh mới', '.library');
  await see(`window.go`, 'the first sheet');
  await press('Xong', '.library');
  await see(`document.querySelector('.library-says').innerText.startsWith('Gemini đang xem kho, 0/40 ảnh.')`, 'the card goes on saying it');
  await js(`{ disk.before = (call) => { if (call === 'look gemini 10') throw new Error('Google đang bận.'); }; go(); }`);
  await see(`store.get().notices.length`, 'the end');
  assert.equal(await said(), 'Mới xem được 30/40 ảnh. Google đang bận.');
  await slowly();
  await openWindow();
  assert.deepEqual([await label(), await words('.library-wrong')], ['Nhờ Gemini xem 10 ảnh mới', ['Mới xem được 30/40 ảnh. Google đang bận.']]);
  await js('window.go = undefined');
  await press('Nhờ Gemini xem 10 ảnh mới', '.library');
  await see('window.go', 'the last sheet');
  await page.key('Escape');
  await js('go()');
  await see(`store.get().notices.at(-1).text === 'Gemini đã xem xong kho ảnh mẫu.'`, 'the end');
  assert.deepEqual(await js(`store.get().project.libraries[0].pictures.at(-1).words`), 'mũ');
});

act('it can be stopped, and another AI is chosen right here', async () => {
  await begin('keys=gemini&here=claude&claude=ready', { names: many(31) });
  await openWindow();
  await page.click('.library-ai .prompt-ask .btn:last-child');
  assert.deepEqual(await menu(), ['✓ Gemini, dùng khoá', 'Claude trên máy này', 'Cách nối Gemini…']);
  assert.equal(await js(`(() => { const r = document.querySelector('.menu:not([hidden])').getBoundingClientRect(); return document.elementFromPoint(r.x + 20, r.y + 20).closest('.menu') !== null; })()`), true, 'the menu lies over the window and not under it');
  await page.key('ArrowDown');
  await page.key('Enter');
  assert.match(await beside(), /tới Anthropic, mỗi lượt 30 ảnh, 2 lượt\. Có 2 lượt nên bạn phải bấm gửi 2 lần trong app Claude\. Làm lượt đầu là đã có quy tắc vẽ, dừng ở đó cũng được\.$/);
  await slowly();
  await press('Nhờ Claude xem kho', '.library');
  await see(`document.querySelector('.library-ai > p').textContent === 'Bấm gửi câu có sẵn trong app Claude.'`, 'what the person has to do');
  await see('window.go', 'the sheet lies there');
  await press('Dừng', '.library-ai');
  assert.equal(await label(), 'Nhờ Claude xem kho');
  await js(`{ disk.before = () => undefined; go(); }`);
  await page.sleep(100);
  assert.deepEqual([(await library()).pictures.filter(({ words: said }) => said).length, await words('.library-wrong')], [0, []]);
});

/** Drops these files, a folder among them where one of them has a path. */
const drop = (at: string, ...paths: string[]) => js(`{
  const files = await Promise.all(${JSON.stringify(paths)}.map(async (path, n) => { const g = new OffscreenCanvas(90, 90).getContext('2d'); g.fillStyle = 'hsl(' + n * 40 + ' 60% 40%)'; g.fillRect(10, 10, 60, 70 - n); return new File([await g.canvas.convertToBlob()], path.split('/').at(-1), { type: 'image/png' }); }));
  const entry = (n) => ({ isDirectory: false, name: files[n].name, fullPath: '/' + ${JSON.stringify(paths)}[n], file: (done) => done(files[n]) });
  const folder = { isDirectory: true, name: 'Kho', fullPath: '/Kho', createReader() { let left = files.map((_, n) => entry(n)); return { readEntries(done) { done(left.splice(0, 100)); } }; } };
  const isFolder = ${paths.some((path) => path.includes('/'))};
  const data = { types: ['Files'], files: isFolder ? [] : files, items: (isFolder ? [folder] : files.map((_, n) => entry(n))).map((one) => ({ kind: 'file', webkitGetAsEntry: () => one })) };
  const event = new Event('drop', { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'dataTransfer', { value: data });
  document.querySelector(${JSON.stringify(at)}).dispatchEvent(event);
}`);

act('a folder that is dropped on the card or on the window goes into the library, and can be stopped', async () => {
  await open();
  await card();
  await drop('.style-card', 'Kho/Nữ/áo.png', 'Kho/kiếm.png');
  await see(`store.get().project.libraries[0]?.pictures.length === 2`, 'both are there');
  assert.deepEqual((await library()).pictures.map(({ name }) => name).sort(), ['Nữ/áo', 'kiếm'].sort());
  assert.equal(await js(`store.get().project.styles.find(({ id }) => id === '${STYLE}').refs.length`), 3);
  await openWindow();
  await js(`disk.before = (call) => (call.startsWith('putRef') ? new Promise((done) => setTimeout(done, 80)) : undefined)`);
  await drop('dialog.library', ...Array.from({ length: 8 }, (_, n) => `Kho/x${n}.png`));
  await see(`document.querySelector('.library-busy')?.innerText.startsWith('Đang thêm ảnh vào kho, còn 5')`, 'it counts down');
  await press('Dừng', '.library-busy');
  await see(`store.get().working === null`, 'it has stopped');
  const { length } = (await library()).pictures;
  assert.ok(length > 2 && length < 10, `${length}`);
  assert.match((await words('.library-told')).join(), /^Đã thêm \d ảnh vào kho ảnh mẫu, chưa tới 1 MB\..* Hoàn tác$/);
});

act('all that came of adding is told in the window, for the page lies under it', async () => {
  await begin('', { names: many(290) }, [560, 420]);
  await openWindow();
  await js(`{
    const files = await Promise.all(Array.from({ length: 30 }, async (_, n) => { const g = new OffscreenCanvas(90, 90).getContext('2d'); g.fillRect(10, 10, 60, 20 + n); return { file: new File([n === 1 ? 'x' : await g.canvas.convertToBlob()], n + '.png'), name: 'x' + String(n).padStart(2, '0') }; }));
    await store.addSamples('${STYLE}', files);
  }`);
  const lines = await words('.library-told > div');
  assert.deepEqual([lines.length, lines[0]], [3, 'Kho giữ nhiều nhất 300 ảnh. Có 30 ảnh nên board lấy 10 ảnh rải đều trong các thư mục con.'], lines.join());
  assert.match(lines[1]!, /^Chưa thêm được 1 trong 30 ảnh\. 1\.png: /);
  assert.match(lines[2]!, /^Đã thêm 10 ảnh vào kho ảnh mẫu, .* Hoàn tác$/);
  assert.equal(await js(`(() => { const r = document.querySelector('.library-told > div:last-child button').getBoundingClientRect(); return document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)?.textContent; })()`), 'Hoàn tác', 'the way back is in sight in a low window too');
  await press('Đóng thông báo', '.library-told');
  assert.equal((await words('.library-told > div')).length, 2);
});

act('examples that find no room any more go into the library, and the person hears it', async () => {
  await begin('', { names: ['a'], refs: 2 });
  await card();
  await js(`disk.before = (call) => (call.startsWith('putRef') ? new Promise((done) => { window.go = done; }) : undefined)`);
  await drop('.style-card', 'một.png', 'hai.png', 'ba.png');
  await see(`window.go && document.querySelector('.library-says .btn')?.checkVisibility()`, 'it can be stopped');
  await js(`{ disk.before = () => undefined; go(); }`);
  await see(`store.get().project.libraries[0].pictures.length === 3`, 'two of them are in the library');
  assert.deepEqual(await words('.refs-head'), ['Ảnh mẫu 3/3, luôn đi kèm', 'Kho ảnh mẫu 3 ảnh']);
  assert.ok((await words('.notice')).includes('Ảnh mẫu đã đủ 3 nên 2 ảnh còn lại vào kho ảnh mẫu.'));
});

act('an empty library says what to do, and where another window writes everything can only be looked at', async () => {
  await begin('', { names: ['a'] });
  await openWindow();
  await page.click(tile(0));
  await press('Bỏ khỏi kho', '.library');
  assert.match((await words('.library-none')).join(), /^Kho chưa có ảnh nào\. Thả cả thư mục ảnh của game vào đây\. Tờ ghép nhiều món thì cắt rời từng món trước/);
  await begin('reading&keys=gemini', { names: many(3), bases: [0], base: 0 });
  await openWindow();
  await page.click(tile(1));
  assert.deepEqual(await js(`[...document.querySelectorAll('.library .library-tools .btn, .library .library-side .btn, .library .library-ai .btn')].filter((one) => one.checkVisibility() && !one.disabled).length`), 0);
  assert.equal(await js(`document.querySelector('#library-words').readOnly`), true);
});

act('in a small and low window the pictures, what is sent and the way out can all be seen', async () => {
  for (const size of [[560, 420], [700, 760], [1024, 520]] as [number, number][]) {
    await begin('keys=claude&here=claude', { names: many(62) }, size);
    await openWindow();
    await page.click(tile(1));
    const isIn = (at: string) => js<boolean>(`(() => { const r = document.querySelector(${JSON.stringify(at)}).getBoundingClientRect(); const e = document.elementFromPoint(r.x + r.width / 2, r.y + Math.min(8, r.height / 2)); return r.height > 0 && r.right <= innerWidth && Boolean(e?.closest('.library')); })()`);
    for (const at of [tile(1), '.library-ai > p', '.library .card-head .icon-btn', '#library-words', '.library-ai .btn']) assert.ok(await isIn(at), `${at} at ${size.join('x')}`);
    assert.equal(await js(`document.querySelector('dialog.library').scrollHeight <= document.querySelector('dialog.library').clientHeight + 1`), true, `nothing hangs out at ${size.join('x')}`);
    assert.equal(await js(`[...document.querySelectorAll('.library-tools, .library-ai')].every((one) => one.scrollWidth <= one.clientWidth + 1)`), true, size.join('x'));
  }
});
