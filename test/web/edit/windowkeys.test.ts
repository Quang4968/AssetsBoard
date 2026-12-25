/** The keys of the window: tools, zoom, moving the picture, looking at how it was, and what an input method for Vietnamese sends. */
import assert from 'node:assert/strict';
import { act, closed, COMMAND, drawn, inHand, isAsking, isOpen, js, key, keyboard, page, paint, press, see, start, stroke, sum, take } from './windowpage.ts';

const lies = () => js<number[]>(`(() => { const r = document.querySelector('.edit-sheet').getBoundingClientRect(); return [r.x, r.y, r.width].map((one) => Math.round(one * 10) / 10); })()`);
const zoom = () => js<string>(`document.querySelector('.edit-zoom').textContent`);
const hasArea = () => js<boolean>(`!document.querySelector('.edit-buttons').hidden`);
const canUndo = () => js<boolean>(`!document.querySelector('.edit-head [aria-label^="Hoàn tác"]').disabled`);
/** Everything is chosen. */
const chooseAll = async () => { await page.key('a', COMMAND); await drawn(); };

act('every tool has its letter, with Caps Lock too, and F shows the whole picture', async () => {
  await start();
  const letters = { v: 'move', l: 'lasso', w: 'wand', b: 'brush', s: 'stamp', e: 'eraser', y: 'restore', t: 'text', i: 'pick' };
  for (const [letter, tool] of Object.entries(letters)) for (const one of [letter, letter.toUpperCase()]) { await take('b'); await take(one); assert.equal(await inHand(), tool, one); }
  const whole = await lies();
  await page.wheel(500, 400, 30, 40);
  await page.key('=', COMMAND);
  assert.notDeepEqual(await lies(), whole);
  await take('f');
  assert.deepEqual(await lies(), whole);
});

act('the key for commands with + - 0 zooms in steps, and held down + and - go on', async () => {
  await start();
  await page.key('0', COMMAND);
  await drawn();
  assert.equal(await zoom(), '100%');
  for (const [name, percent] of [['=', '125%'], ['+', '150%'], ['-', '125%'], ['_', '100%'], ['-', '80%'], ['1', '100%']] as const) {
    await page.key(name, COMMAND);
    await drawn();
    assert.equal(await zoom(), percent, name);
  }
  const mods = process.platform === 'darwin' ? 4 : 2;
  await key('down', '=', { mods, code: 'Equal' });
  for (let n = 0; n < 3; n++) await key('down', '=', { mods, code: 'Equal', repeat: true });
  await key('up', '=', { mods, code: 'Equal' });
  await drawn();
  assert.equal(await zoom(), '300%');
});

act('undo and redo go on while they are held, a letter does its thing once', async () => {
  await start();
  const before = await sum();
  for (const y of [240, 260, 280]) await paint([[120, y], [160, y]]);
  const mods = process.platform === 'darwin' ? 4 : 2;
  await key('down', 'z', { mods });
  for (let n = 0; n < 2; n++) await key('down', 'z', { mods, repeat: true });
  await key('up', 'z', { mods });
  await drawn();
  assert.deepEqual([await sum() === before, await canUndo()], [true, false]);
  await take('e');
  await page.key('w', { hold: true });
  await page.key('e');
  await key('down', 'w', { repeat: true });
  await key('up', 'w');
  await drawn();
  assert.equal(await inHand(), 'eraser');
});

act('while Space is held a drag moves the picture and paints nothing, after it the brush paints again', async () => {
  await start();
  const [before, at] = [await sum(), await lies()];
  const cursor = () => js<string>(`document.querySelector('.edit-table').style.cursor`);
  await page.move(600, 400);
  await page.key(' ', { hold: true });
  assert.equal(await cursor(), 'grab');
  await page.drag(600, 400, 640, 370);
  await drawn();
  assert.deepEqual([await sum() === before, (await lies()).map((one, n) => Math.round(one - at[n]!))], [true, [40, -30, 0]]);
  await key('up', ' ', { code: 'Space' });
  assert.notEqual(await cursor(), 'grab');
  const [, painted] = await stroke();
  assert.notEqual(painted, before);
  assert.equal(await isOpen(), true, 'and Space presses no button after a click on one');
  await press('Vừa khung (F)', '.edit-foot');
  await page.key(' ', { hold: true });
  assert.equal(await cursor(), 'grab');
  await js(`window.dispatchEvent(new Event('blur'))`);
  assert.notEqual(await cursor(), 'grab', 'the page lost the keyboard, so nobody will hear that it is let go');
});

act('the picture as it was is there as long as \\ or the button is held, with nothing over it', async () => {
  await start();
  const [before, painted] = await stroke();
  await chooseAll();
  const [eye, isBare] = ['.edit-eye', () => js<boolean>(`[...document.querySelectorAll('.edit-edge, .edit-over, .edit-buttons')].every((one) => getComputedStyle(one).visibility === 'hidden')`)];
  const isPressed = () => js<string>(`document.querySelector('${eye}').getAttribute('aria-pressed')`);
  const [x, y] = await js<[number, number]>(`(() => { const r = document.querySelector('${eye}').getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  const mouse = (type: string, at: [number, number], buttons: number) => page.send('Input.dispatchMouseEvent', { type: `mouse${type}`, x: at[0], y: at[1], button: 'left', buttons, clickCount: 1 });
  const ways = {
    'the key': [() => key('down', '\\'), () => key('up', '\\')],
    'the key, let go with Shift': [() => key('down', '\\'), () => key('up', '|', { mods: 8, code: 'Backslash' })],
    'the button': [() => mouse('Pressed', [x, y], 1), () => mouse('Released', [x, y], 0)],
    'the button, let go elsewhere': [async () => { await mouse('Pressed', [x, y], 1); await mouse('Moved', [600, 500], 1); }, () => mouse('Released', [600, 500], 0)],
    'the button with Space': [async () => { await js(`document.querySelector('${eye}').focus()`); await page.key(' ', { hold: true }); }, () => key('up', ' ', { code: 'Space' })],
    'the page lost the keyboard': [() => key('down', '\\'), () => js(`window.dispatchEvent(new Event('blur'))`)],
  } as Record<string, [() => Promise<unknown>, () => Promise<unknown>]>;
  for (const [way, [hold, letGo]] of Object.entries(ways)) {
    await hold();
    await drawn();
    assert.deepEqual([await sum() === before, await isBare(), await isPressed()], [true, true, 'true'], way);
    if (way === 'the key') {
      for (const name of ['e', 'Delete', 'Escape']) await page.key(name);
      await page.key('z', COMMAND);
      await page.drag(600, 400, 650, 400);
      assert.deepEqual([await inHand(), await isAsking(), await sum() === before], ['brush', false, true], 'nothing else happens meanwhile');
    }
    await letGo();
    await drawn();
    assert.deepEqual([await sum() === painted, await isBare(), await isPressed(), await hasArea()], [true, false, 'false', true], `${way}, let go`);
  }
});

act('Escape does one thing at a time: the stroke, the area, the window', async () => {
  await start();
  const before = await sum();
  await chooseAll();
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 600, y: 450, button: 'left', buttons: 1, clickCount: 1 });
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 640, y: 450, button: 'left', buttons: 1 });
  await page.key('Escape');
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 640, y: 450, button: 'left', clickCount: 1 });
  await drawn();
  assert.deepEqual([await sum() === before, await hasArea(), await isOpen()], [true, true, true]);
  await page.key('Escape');
  await drawn();
  assert.deepEqual([await hasArea(), await isOpen()], [false, true]);
  await page.key('Escape');
  await closed();
});

act('letters an input method still puts together do nothing, and its Backspace does not clear the area', async () => {
  await start();
  const before = await sum();
  await chooseAll();
  await key('down', 'Process', { code: 'KeyE' });
  await js(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', code: 'KeyE', isComposing: true, bubbles: true, cancelable: true }))`);
  await js(`document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true, cancelable: true }))`);
  assert.deepEqual([await inHand(), await hasArea()], ['brush', true]);
  // "a" and then "f" come from Unikey as "a", Backspace and "à".
  await Promise.all([key('down', 'Backspace'), key('up', 'Backspace'), key('down', 'à', { code: 'KeyA' }), key('up', 'à', { code: 'KeyA' })]);
  await page.sleep(120);
  assert.deepEqual([await sum() === before, await hasArea()], [true, true]);
  assert.equal(await js(`document.querySelector('.edit-told').textContent`), 'Bộ gõ tiếng Việt đang bật nên phím tắt không ăn. Tắt bộ gõ rồi nhấn lại.');
  await page.key('Backspace');
  await see(`document.querySelector('.edit-buttons').hidden`, 'a Backspace that a hand has pressed clears it');
  assert.notEqual(await sum(), before);
});

act('on Windows Alt alone does not take the keyboard to the menu of the browser', async () => {
  await start();
  await js(`{ window.heard = []; for (const type of ['keydown', 'keyup']) addEventListener(type, (event) => { if (event.key === 'Alt') heard.push(type + ' ' + event.defaultPrevented); }); }`);
  for (const tool of ['b', 'e', 'w', 'i', 'v']) {
    await take(tool);
    await key('down', 'Alt', { mods: 1 });
    await key('up', 'Alt');
    assert.deepEqual(await js('heard.splice(0)'), ['keydown true', 'keyup true'], tool);
  }
  assert.equal(await keyboard(), 'table');
});
