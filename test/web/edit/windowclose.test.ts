/** The ways out of the window: nothing that was done there goes without a question, and what was let go of can be brought back for a while. */
import assert from 'node:assert/strict';
import {
  act, click, closed, COMMAND, drawn, edit, isAsking, isOpen, js, key, keyboard, offer, page, press, see, start, stroke, sum, versions, words, dropAll,
} from './windowpage.ts';

const ASK = '.edit-ask';

act('with nothing changed it closes at once: Escape, the cross and "Huỷ"', async () => {
  await start('v0x0');
  for (const leave of [() => page.key('Escape'), () => press('Đóng (Esc)', '.edit'), () => press('Huỷ', '.edit-foot')]) {
    if (!await isOpen()) await edit('v0x0');
    await leave();
    await closed();
    assert.deepEqual([await keyboard(), (await versions(0)).length], ['canvas', 2]);
  }
});

act('with something unsaved it asks first, and there are three ways to go on with the work', async () => {
  await start('v0x0');
  const [, painted] = await stroke();
  const leave = [() => page.key('Escape'), () => press('Đóng (Esc)', '.edit'), () => press('Huỷ', '.edit-foot')];
  const stay = [() => page.key('Escape'), () => page.click(30, 450), () => press('Sửa tiếp', ASK)];
  for (const [n, ask] of leave.entries()) {
    await ask();
    assert.deepEqual([await isAsking(), await words(`${ASK} h2`), await words(`${ASK} button`)], [true, ['Đóng mà không lưu?'], ['Sửa tiếp', 'Không lưu', 'Lưu thành bản mới']]);
    assert.equal(await keyboard(), 'Lưu thành bản mới');
    await stay[n]!();
    await see(`!document.querySelector('${ASK}').open`, 'the question is gone');
    assert.deepEqual([await isOpen(), await sum() === painted, await keyboard()], [true, true, 'table'], `way ${n}`);
  }
});

act('an Escape that is held asks once and does not answer by itself', async () => {
  await start('v0x0');
  await stroke();
  await key('down', 'Escape');
  for (let n = 0; n < 5; n++) { await key('down', 'Escape', { repeat: true }); assert.equal(await isAsking(), true, `repeated ${n + 1} times`); }
  await key('up', 'Escape');
  await page.key('Escape');
  assert.deepEqual([await isAsking(), await isOpen()], [false, true]);
});

act('letters mean nothing to the picture while the question is there, and Tab stays with its three buttons', async () => {
  await start('v0x0');
  const [, painted] = await stroke();
  await page.key('Escape');
  for (const name of ['e', '\\', 'Delete', 'f']) await page.key(name);
  await page.key('z', COMMAND);
  const seen = new Set<string>();
  for (let n = 0; n < 6; n++) { await page.key('Tab'); seen.add(await keyboard()); }
  // After the last one the browser goes to its own buttons, and nothing on the page has the keyboard.
  assert.deepEqual([[...seen].filter(Boolean).sort(), await isAsking(), await sum() === painted], [['Không lưu', 'Lưu thành bản mới', 'Sửa tiếp'], true, true]);
  await page.key('Escape');
  assert.equal(await js(`document.querySelector('.edit-rail [aria-pressed="true"]').dataset.tool`), 'brush');
});

act('"Không lưu" adds nothing. Opened again the work can be brought back, as one step that undo takes away', async () => {
  await start('v0x0');
  const [before, painted] = await stroke();
  await page.key('Escape');
  await press('Không lưu', ASK);
  await closed();
  assert.deepEqual([(await versions(0)).length, await keyboard()], [2, 'canvas']);
  await edit('v0x0');
  assert.deepEqual([await offer(), await sum()], [['Lần trước sửa dở, chưa lưu.', 'Lấy lại'], before]);
  await press('Lấy lại', '.edit');
  await drawn();
  assert.deepEqual([await sum(), await offer(), await keyboard()], [painted, null, 'table']);
  await page.key('z', COMMAND);
  await drawn();
  assert.deepEqual([await sum(), await js(`document.querySelector('.edit-head [aria-label^="Hoàn tác"]').disabled`)], [before, true]);
  await page.key('Escape');
  await closed();
  await edit('v0x0');
  assert.deepEqual((await offer())?.[1], 'Lấy lại', 'it was only looked at, so it is kept still');
});

act('saved from the question, with the button or ⌘S, it is a version and nothing is offered any more', async () => {
  await start('v0x0');
  for (const [n, save] of [() => press('Lưu thành bản mới', ASK), () => page.key('s', COMMAND)].entries()) {
    await stroke();
    await dropAll();
    await edit('v0x0');
    await press('Lấy lại', '.edit');
    await page.key('Escape');
    await save();
    await closed();
    assert.equal((await versions(0)).length, 3 + n);
    await edit('v0x0');
    assert.equal(await offer(), null);
  }
});

act('the offer goes when somebody closes it, and stays while something else is done', async () => {
  await start('v0x0');
  await stroke();
  await dropAll();
  await edit('v0x0');
  await click('.edit-line.offer [aria-label="Đóng dòng này"]');
  assert.deepEqual([await offer(), await keyboard()], [null, 'table']);
  await page.key('Escape');
  await edit('v0x0');
  await stroke();
  assert.notEqual(await offer(), null);
});

act('closed once more before the first work was brought back, both are there, the last one first', async () => {
  await start('v0x0');
  const [before, first] = await stroke();
  await dropAll();
  await edit('v0x0');
  // Another stroke, so that it can be told from the first one.
  await page.key(']');
  const [, second] = await stroke();
  assert.notEqual(second, first);
  await dropAll();
  await edit('v0x0');
  await press('Lấy lại', '.edit');
  await drawn();
  assert.deepEqual([await sum(), await offer()], [second, ['Trước đó còn một lần sửa dở nữa.', 'Lấy lại']]);
  await press('Lấy lại', '.edit');
  await drawn();
  assert.deepEqual([await sum(), await offer()], [first, null]);
  for (const _ of [1, 2]) await page.key('z', COMMAND);
  await drawn();
  assert.equal(await sum(), before);
});

act('brought back and undone again it is not saved with what comes after it, so it is still kept', async () => {
  await start('v0x0');
  const [, first] = await stroke();
  await dropAll();
  await edit('v0x0');
  await press('Lấy lại', '.edit');
  await page.key('z', COMMAND);
  await page.key(']');
  await stroke();
  await press('Lưu thành bản mới', '.edit-foot');
  await closed();
  await edit('v0x0');
  await press('Lấy lại', '.edit');
  await drawn();
  assert.equal(await sum(), first);
});

act('as long as something is kept the page counts as in use, until it is saved', async () => {
  const isKept = () => js<boolean>(`(await import('/web/edit/windowkept.js')).isAnyKept()`);
  await start('v0x0');
  await stroke();
  assert.equal(await isKept(), false);
  await dropAll();
  assert.equal(await isKept(), true);
  await edit('v0x0');
  await press('Lấy lại', '.edit');
  await page.key('s', COMMAND);
  await closed();
  assert.equal(await isKept(), false);
});

act('of many pictures each is kept', async () => {
  await start('v0x0');
  for (const id of ['v0x0', 'v1x0', 'v2x0', 'v3x0']) {
    if (!await isOpen()) await edit(id);
    await stroke();
    await dropAll();
  }
  const offered: [string, boolean][] = [];
  for (const id of ['v0x0', 'v1x0', 'v2x0', 'v3x0']) { await edit(id); offered.push([id, await offer() !== null]); await page.key('Escape'); await closed(); }
  assert.deepEqual(offered, [['v0x0', true], ['v1x0', true], ['v2x0', true], ['v3x0', true]]);
});

act('the browser asks before the page goes while something is not saved, and only then', async () => {
  await start('v0x0');
  await js(`{ window.told = []; const real = store.setUnsaved; store.setUnsaved = (isOn) => { if (told.at(-1) !== isOn) told.push(isOn); real(isOn); }; }`);
  const asked: string[] = [];
  const answer = page.waiting.get('Page.javascriptDialogOpening');
  page.waiting.set('Page.javascriptDialogOpening', ({ type }: { type: string }) => { asked.push(type); void page.send('Page.handleJavaScriptDialog', { accept: false }); });
  try {
    const [, painted] = await stroke();
    await js(`{ window.isOld = true; setTimeout(() => location.reload()); }`);
    await page.sleep(400);
    assert.deepEqual([asked, await js('window.isOld'), await sum() === painted], [['beforeunload'], true, true]);
    await page.key('z', COMMAND);
    await drawn();
    assert.deepEqual(await js('told'), [true, false]);
    await js('setTimeout(() => location.reload())');
    await see('window.ready === true && !window.isOld', 'the page is a new one', 20_000);
    assert.equal(asked.length, 1);
  } finally { page.waiting.set('Page.javascriptDialogOpening', answer); }
});
