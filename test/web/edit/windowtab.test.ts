/** The window without a mouse: Tab reaches everything, arrows go along the tools, and the keyboard is never lost. */
import assert from 'node:assert/strict';
import { open as openPage } from '../page.ts';
import { act, closed, COMMAND, drawn, edit, inHand, isLaid, js, keyboard, page, press, see, start, stroke, words } from './windowpage.ts';

/** What a control is called: by its own name, by the words around it, or by those on it. */
const NAME = `((e) => e.matches('.edit-table') ? 'table' : e.getAttribute('aria-label') ?? (e.closest('label')?.textContent || e.textContent).trim())`;

/** Whether a person can see what has the keyboard. */
const isShown = () => js<boolean>(`(() => { const e = document.activeElement; const { outlineStyle, outlineWidth } = getComputedStyle(e);
  return e.matches('.edit-table') ? getComputedStyle(e, '::after').borderStyle === 'solid' : outlineStyle !== 'none' && parseFloat(outlineWidth) > 0; })()`);
const inHead = `document.querySelector('.edit-head')`;

act('Tab goes once around everything that can be used, what has the keyboard is seen, and it comes back to the table', async () => {
  await start();
  await stroke();
  await page.key('a', COMMAND);
  await drawn();
  assert.equal(await keyboard(), 'table');
  /** All that can be reached, in the order of the page. Of a group only what holds. */
  const all = await js<string[]>(`[...document.querySelectorAll('dialog.edit :is(button, input, select, [tabindex])')]
    .filter((one) => one.checkVisibility() && !one.disabled && one.tabIndex >= 0 && !one.closest('.edit-ask')).map(${NAME})`);
  assert.ok(all.length > 30, `${all.length}`);
  const seen: string[] = [];
  const hidden: string[] = [];
  for (let n = 0; n < all.length + 2; n++) {
    await page.key('Tab');
    // On its way around the browser stops at the window itself, or at its own buttons.
    const now = await js<string | null>(`document.activeElement.matches('body, dialog') ? null : ${NAME}(document.activeElement)`);
    if (now === null) continue;
    if (!await isShown()) hidden.push(now);
    seen.push(now);
    if (now === 'table') break;
  }
  const from = all.indexOf('table');
  assert.deepEqual(seen, [...all.slice(from + 1), ...all.slice(0, from + 1)]);
  assert.deepEqual(hidden, [], 'these had the keyboard and nobody could see it');
  await page.key('Tab', { mods: 'shift' });
  assert.equal(await keyboard(), await js(`document.querySelector('.edit-rail [tabindex="0"]').getAttribute('aria-label')`), 'the way back');
});

act('the tools are one stop, arrows go from one to the next and take it in hand', async () => {
  await start();
  await page.key('Tab', { mods: 'shift' });
  assert.equal(await keyboard(), 'Cọ (B)');
  const go = async (key: string) => { await page.key(key); await drawn(); return [await inHand(), await keyboard()]; };
  assert.deepEqual(await go('ArrowDown'), ['stamp', 'Đóng dấu (S)']);
  assert.deepEqual([await go('ArrowUp'), await go('ArrowUp')], [['brush', 'Cọ (B)'], ['wand', 'Đũa thần (W)']]);
  assert.deepEqual([await go('End'), await go('ArrowDown'), await go('ArrowUp'), await go('Home')],
    [['pick', 'Hút màu (I)'], ['move', 'Di chuyển (V)'], ['pick', 'Hút màu (I)'], ['move', 'Di chuyển (V)']]);
  assert.deepEqual(await words('.edit-own strong'), ['Di chuyển'], 'the bar over the table goes along');
  await page.key('e');
  assert.deepEqual([await inHand(), await js(`document.querySelectorAll('.edit-rail [tabindex="0"]').length`)], ['eraser', 1]);
});

act('after a press with the mouse the keyboard is with the table again, a slider keeps it for the arrows', async () => {
  await start();
  await stroke();
  for (const label of ['Hoàn tác', 'Làm lại']) {
    await press(await js<string>(`${inHead}.querySelector('[aria-label^="${label}"]').title`), '.edit');
    assert.equal(await keyboard(), 'table', label);
  }
  await press('Tẩy (E)', '.edit');
  assert.deepEqual([await inHand(), await keyboard()], ['eraser', 'table']);
  await page.click('.edit-own[data-tool="eraser"] input[aria-label="Cỡ"]');
  assert.equal(await keyboard(), 'Cỡ');
  const size = () => js<number>(`document.querySelector('.edit-own[data-tool="eraser"] input[aria-label="Cỡ"]').valueAsNumber`);
  const before = await size();
  await page.key('ArrowRight');
  assert.equal(await size(), before + 1);
  await page.key('b');
  assert.equal(await inHand(), 'brush', 'letters go on to choose tools');
});

act('undo with its button until nothing is left: the button goes off and the keyboard stays in the window', async () => {
  await start();
  await stroke();
  await js(`${inHead}.querySelector('[aria-label^="Hoàn tác"]').focus()`);
  await page.key('Enter');
  await drawn();
  await page.key('e');
  assert.equal(await inHand(), 'eraser');
  await page.key('Escape');
  await closed();
  assert.equal(await keyboard(), 'canvas');
});

act('opened from the menu of a picture it gives the keyboard back to the canvas too', async () => {
  await openPage();
  await page.click('.tile[data-id="v0x0"]', { button: 'right' });
  await page.sleep(100);
  await js(`[...document.querySelectorAll('.menu button')].find((one) => one.textContent.startsWith('Sửa ảnh')).click()`);
  await see(isLaid, 'the picture lies on the table');
  assert.equal(await keyboard(), 'table');
  await page.key('Escape');
  await closed();
  assert.equal(await keyboard(), 'canvas');
  await page.key('e');
  await see(isLaid, 'E opens it again at once');
  await page.key('Escape');
  await closed();
  await edit('v1x0');
});
