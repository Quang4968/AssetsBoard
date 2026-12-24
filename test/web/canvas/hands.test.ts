/** Choosing pictures by hand: a press, a rectangle on the ground, and what a press means for the keyboard and the menu. */
import assert from 'node:assert/strict';
import { beforeEach } from 'node:test';
import type { Id, Spot } from '../../../src/shared/types.ts';
import { act, js, middle, page, rectOf, see, tile } from '../page.ts';
import { by, chosen, corner, count, ground, isUnder, mouse, places, press, rects, scale, start, three, touch } from './motions.ts';

beforeEach(async () => { if (page) await start(); });

act('a press chooses, with Shift or Command it adds and takes out, and on the ground it lets go', async () => {
  await press('v4x0');
  assert.deepEqual(await chosen(), ['v4x0']);
  await press('v5x0', 'shift');
  await press('v6x0', 'meta');
  assert.deepEqual(await chosen(), ['v4x0', 'v5x0', 'v6x0']);
  await press('v5x0', 'shift');
  assert.deepEqual(await chosen(), ['v4x0', 'v6x0']);
  await press('v6x0');
  assert.deepEqual(await chosen(), ['v6x0'], 'one of several that is let go without a drag stays alone');
  await page.click(...await ground());
  assert.deepEqual(await chosen(), []);
  for (const kind of ['waiting', 'failed']) {
    const id = await js<Id>(`document.querySelector('.tile.${kind}').dataset.id`);
    await press(id);
    assert.deepEqual(await chosen(), [id], `a ${kind} one can be chosen as well`);
  }
  assert.deepEqual(await js('placed'), []);
});

act('a rectangle on the ground chooses what it touches while it is drawn', async () => {
  const from = await three();
  await press('v9x0');
  await mouse('Pressed', from);
  assert.deepEqual([await chosen(), await count('.marquee')], [[], 0], 'the press lets go of all');
  const [a, b] = [await middle(tile('v7x0')), await middle(tile('v8x0'))];
  await mouse('Moved', a);
  assert.deepEqual(await chosen(), ['v7x0']);
  await mouse('Moved', b);
  assert.deepEqual(await chosen(), ['v7x0', 'v8x0']);
  const [drawn] = await rects('.marquee');
  assert.deepEqual([drawn!.x, drawn!.y, drawn!.right, drawn!.bottom].map(Math.round), [...from, ...b].map(Math.round));
  await mouse('Moved', a);
  assert.deepEqual(await chosen(), ['v7x0'], 'what it leaves is let go');
  await mouse('Released', a);
  assert.deepEqual([await count('.marquee'), await chosen()], [0, ['v7x0']]);
  const [below] = await rects(tile('v9x0'));
  const left: Spot = [below!.x - 30, below!.y + 40];
  await mouse('Pressed', left, 'shift');
  await mouse('Moved', by(left, 60, 30), 'shift');
  assert.deepEqual(await chosen(), ['v7x0', 'v9x0'], 'with Shift it adds');
  await page.key('Escape');
  await mouse('Released', by(left, 60, 30));
  assert.deepEqual([await chosen(), await count('.marquee'), await js('placed')], [['v7x0'], 0, []]);
});

act('the rectangle keeps its corner on the canvas when that is scrolled', async () => {
  const from = await three();
  const to = by(from, 60, 60);
  await mouse('Pressed', from);
  await mouse('Moved', to);
  assert.deepEqual(await chosen(), ['v7x0']);
  await page.wheel(...to, 0, 300);
  await see(`Math.abs(${rectOf('.marquee')}.y - ${from[1] - 300}) < 1.5`, 'the corner went along');
  assert.deepEqual(await chosen(), ['v7x0', 'v9x0'], 'what comes under it is chosen');
  await mouse('Released', to);
});

act('a rectangle that begins at the edge of the page does not pull the canvas along', async () => {
  const lies = await corner();
  await mouse('Pressed', [4, 400]);
  await mouse('Moved', [20, 420]);
  await page.sleep(100);
  assert.deepEqual([await count('.marquee'), await corner()], [1, lies]);
  await mouse('Released', [20, 420]);
});

act('a double click goes to a picture, one on its name does not', async () => {
  const twice = async (at: Spot) => { await page.click(...at, { wait: 20 }); await page.click(...at, { count: 2 }); };
  const before = await scale();
  await twice(await middle(`${tile('v9x0')} .tile-name`));
  assert.equal(await scale(), before);
  await page.key('Escape');
  await twice(await middle(tile('v9x0')));
  await see('Math.abs(desk.canvas.scale() - 2.2) < 0.01', 'close to it');
  assert.deepEqual([await chosen(), await js('placed')], [['v9x0'], []]);
});

act('the right button leaves the choice to the menu, and so does Ctrl on a Mac', async () => {
  const isMac = await js<boolean>('/Mac/.test(navigator.platform)');
  for (const how of [{ button: 'right' }, ...(isMac ? [{ mods: 'ctrl' }] : [])]) {
    await press('v4x0');
    await press('v5x0', 'shift');
    await page.click(...await middle(tile('v5x0')), how);
    assert.deepEqual(await chosen(), ['v4x0', 'v5x0'], 'the menu is for both');
    await page.click(...await ground(), how);
    assert.deepEqual(await chosen(), ['v4x0', 'v5x0']);
    await page.click(...await middle(tile('v6x0')), how);
    assert.deepEqual(await chosen(), ['v6x0'], 'the menu is for this one alone');
    await js('desk.menus.close()');
  }
  if (!isMac) { await press('v4x0', 'ctrl'); assert.deepEqual(await chosen(), ['v6x0', 'v4x0']); }
});

act('a press on the canvas leaves a field, and so saves it. The open box keeps the keyboard', async () => {
  await js(`{ const field = document.createElement('input'); field.id = 'field'; field.style = 'position: fixed; right: 20px; top: 90px; z-index: 99';
    field.onchange = () => { window.saved = field.value; }; document.body.append(field); }`);
  const bare = await ground();
  for (const at of [bare, await middle(tile('v4x0'))]) {
    await page.click('#field');
    await page.type('ab');
    await page.click(...at);
    const focus = await js(`[document.activeElement.className, document.activeElement.matches(':focus-visible')]`);
    assert.deepEqual([focus, await js('window.saved')], [['canvas', false], at === bare ? 'ab' : 'abab'], 'the keyboard is on the canvas, without a ring');
  }
  await js(`desk.prompt.open('đổi màu')`);
  const isWriting = () => js<boolean>(`document.activeElement.closest('.prompt') !== null`);
  await press('v5x0');
  assert.deepEqual([await chosen(), await isWriting()], [['v5x0'], true]);
  await touch('Start', await middle(tile('v6x0')));
  await touch('End');
  await see(`store.get().view.chosen.join() === 'v6x0'`, 'a tap chooses');
  await page.sleep(50);
  assert.equal(await isWriting(), true, 'with a finger as well');
  // It is open, but somebody writes in a card.
  await js('desk.prompt.isOpen = () => true');
  await page.click('#field');
  await page.type('c');
  await press('v5x0');
  assert.deepEqual([await js('window.saved'), await js(`document.activeElement.id === 'field'`)], ['ababc', false], 'that field is left all the same');
});

act('where nothing may be changed pictures are chosen, and stay where they are', async () => {
  await start('reading');
  await press('v4x0');
  await press('v5x0', 'shift');
  const [at, before] = [await middle(tile('v5x0')), await places('v4x0', 'v5x0')];
  await mouse('Pressed', at);
  await mouse('Moved', by(at, 80, 80));
  await isUnder('v5x0', at, 'it does not move');
  await mouse('Released', by(at, 80, 80));
  assert.deepEqual([await chosen(), await places('v4x0', 'v5x0'), await js('placed')], [['v4x0', 'v5x0'], before, []]);
  await mouse('Pressed', await ground());
  await mouse('Moved', await middle(tile('v0x0')));
  await mouse('Released', await middle(tile('v0x0')));
  assert.deepEqual([(await chosen()).includes('v0x0'), await js('store.get().notices')], [true, []]);
});

act('no errors in the page', async () => { assert.deepEqual(page.errors, []); });
