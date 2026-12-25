/** Opening the window: at once with the small picture, not at all where nothing can be changed or there is no file, and as it was left the last time. */
import assert from 'node:assert/strict';
import { open as openPage } from '../page.ts';
import { act, closed, drawn, edit, inHand, isLaid, isOpen, js, key, keyboard, openOn, page, press, said, see, start, take, words } from './windowpage.ts';

const PICTURE = '.edit-sheet > img';
const lies = () => js<number[]>(`(() => { const r = document.querySelector('.edit-sheet').getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); })()`);
/** The whole picture is on its way until `letThrough`. */
const holdPicture = () => js(`{ const real = store.openPicture; const wait = new Promise((done) => { window.letThrough = done; }); store.openPicture = async (id) => { await wait; return real(id); }; }`);

act('the foot says how large the picture is shown, also when that is just its own size', async () => {
  await start('v0x0');
  const [room, high] = await js<[number, number]>(`[document.querySelector('.edit-table').clientHeight, document.querySelector('.edit-sheet canvas').height]`);
  // A window just so high that the picture fits in as it is, with the air and the buttons around it.
  await start('v0x0', '', [1440, 900 - room + high + 84]);
  assert.deepEqual([(await lies())[3], await words('.edit-zoom')], [high, ['100%']]);
});

act('while the whole picture is on its way the small one lies where it will lie, and it says so after a moment', async () => {
  for (const size of [[1440, 900], [560, 800], [480, 420]] as [number, number][]) {
    await openPage('', size);
    await holdPicture();
    await openOn('v0x0');
    await see(`document.querySelector('${PICTURE}')?.naturalWidth > 0`, 'the small picture is there');
    // The room for it is measured with the first frame.
    await drawn();
    const small = await lies();
    assert.deepEqual([await words('.edit-size'), await js(`[...document.querySelectorAll('.edit-head button, .edit-foot .btn')].filter((one) => !one.disabled).map((one) => one.textContent || one.title)`)],
      [size[0] > 540 ? ['620×800 px'] : [], ['Đóng (Esc)', 'Huỷ']], 'nothing else can be pressed yet');
    await see(`getComputedStyle(document.querySelector('.edit-wait')).opacity === '1'`, 'it says that it is being opened');
    await js('letThrough()');
    await see(isLaid, 'the picture lies on the table');
    // Its room is measured with the first frame as well.
    await drawn();
    const whole = await lies();
    assert.ok(whole.every((one, n) => Math.abs(one - small[n]!) <= 1), `no jump at ${size}: ${small} to ${whole}`);
    assert.deepEqual([await keyboard(), await words('.edit-wait')], ['table', []]);
  }
});

act('Escape while it is on its way closes the window, and nothing opens afterwards', async () => {
  await openPage();
  await holdPicture();
  for (const leave of [() => page.key('Escape'), () => press('Huỷ', '.edit-foot'), () => press('Đóng (Esc)', '.edit')]) {
    await openOn('v0x0');
    await leave();
    await closed();
    assert.equal(await keyboard(), 'canvas');
  }
  await js(`{ const { openEditor } = await import('/web/edit/window.js'); window.asked = openEditor(desk, 'v0x0'); }`);
  await page.key('Escape');
  await js('letThrough()');
  assert.equal(await js('await asked'), null, 'whoever opened it hears that nothing came of it');
  assert.deepEqual([await isOpen(), await js('store.get().notices.length')], [false, 0]);
});

act('E on the canvas opens it with the brush in hand, also when the key is held for a while', async () => {
  await openPage();
  await openOn('v0x0', true);
  await see(isLaid, 'the picture lies on the table');
  for (let n = 0; n < 4; n++) await key('down', 'e', { repeat: true });
  await key('up', 'e');
  await drawn();
  assert.equal(await inHand(), 'brush');
  await take('e');
  assert.equal(await inHand(), 'eraser');
});

act('in a project that can only be looked at neither this window nor the crop frame opens, and it says why', async () => {
  await openPage('reading');
  for (const name of ['e', 'c']) {
    await js(`for (const { id } of store.get().notices) store.dismiss(id); store.setView({ chosen: ['v0x0'] }); desk.canvas.focus()`);
    await page.key(name);
    await page.sleep(150);
    assert.deepEqual([await isOpen(), await js('desk.crop.isOn()')], [false, false], name);
    assert.match(await said(), /^Asset Board khác đang mở project này nên ở đây chỉ xem được/);
  }
});

act('a picture without its file closes the window again and says which file it is, one that is broken says what is wrong', async () => {
  await openPage();
  await js(`{ disk.boards.get('do-choi').pictures.delete('images/v0x0.png'); const real = fetch;
    window.fetch = (at, ...more) => (String(at).endsWith(':gone') ? Promise.resolve(new Response('', { status: 404 })) : real(at, ...more)); }`);
  await openOn('v0x0');
  await closed();
  assert.equal(await said(), 'Không mở được file v0x0.png trong thư mục images của board. File có thể đang tải về; khi có file, ảnh sẽ tự hiện.');
  assert.equal(await keyboard(), 'canvas');
  await js(`store.openPicture = async () => { throw new Error('File ảnh bị hỏng.'); }`);
  await openOn('v1x0');
  await closed();
  assert.deepEqual([await said(), await keyboard()], ['File ảnh bị hỏng.', 'canvas']);
});

act('what the picture lies on is remembered, for the next picture and when the page is opened again', async () => {
  const ground = () => js<string>(`getComputedStyle(document.querySelector('.edit-sheet')).backgroundColor`);
  const pressed = () => js<string>(`document.querySelector('.edit-foot [aria-pressed="true"]').title`);
  await start('v0x0');
  assert.equal(await pressed(), 'Nền ô caro');
  await press('Nền xám', '.edit-foot');
  assert.deepEqual([await ground(), await pressed(), await keyboard()], ['rgb(140, 140, 140)', 'Nền xám', 'table']);
  await page.key('Escape');
  await edit('v1x0');
  assert.deepEqual([await ground(), await pressed()], ['rgb(140, 140, 140)', 'Nền xám']);
  await js(`{ window.isOld = true; setTimeout(() => location.reload()); }`);
  await see('window.ready === true && !window.isOld', 'the page is a new one', 20_000);
  await edit('v0x0');
  assert.deepEqual([await ground(), await pressed()], ['rgb(140, 140, 140)', 'Nền xám']);
  await take('f');
  await press('Nền ô caro', '.edit-foot');
  assert.equal(await js(`getComputedStyle(document.querySelector('.edit-sheet')).backgroundImage.startsWith('repeating-conic-gradient')`), true);
});
