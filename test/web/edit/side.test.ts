/** The right side of the window: the picture as in the game, colours to take, and glass. The sliders have a file of their own. */
import assert from 'node:assert/strict';
import { act, js, open, page, press, see, visible, words } from '../page.ts';
import { drag, pixel, slider, stage, valueOf } from './sidestage.ts';

/** Opens the window on a drawn bear of 310x400 px. `before` runs on the page first. */
async function edit(before = '', size?: [number, number]): Promise<void> {
  await open('', size);
  await js(`${before}; desk.act.edit('v0x0')`);
  await see(`document.querySelector('.edit-view canvas')?.width > 50`, 'the picture as in the game is drawn');
}
const line = async () => (await words('.edit-parts h3'))[0];
/** How large the picture is on a plain ground, in px of the canvas. */
const seen = () => js<[width: number, height: number]>(`(() => {
  const { canvas, data } = ((c) => ({ canvas: c, data: c.getContext('2d').getImageData(0, 0, c.width, c.height).data }))(document.querySelector('.edit-view canvas'));
  const hit = [...Array(canvas.width * canvas.height).keys()].filter((p) => Math.abs(data[p * 4] - data[0]) + Math.abs(data[p * 4 + 1] - data[1]) + Math.abs(data[p * 4 + 2] - data[2]) > 60);
  const span = (list) => list.reduce((most, one) => Math.max(most, one), 0) - list.reduce((least, one) => Math.min(least, one), 1e9) + 1;
  return [span(hit.map((p) => p % canvas.width)), span(hit.map((p) => Math.floor(p / canvas.width)))];
})()`);
const near = (value: number, wanted: number, by: number, what: string) => assert.ok(Math.abs(value - wanted) <= by, `${what}: ${value}, not ${wanted}`);

act('the picture is as large on the screen as its item is in the game', async () => {
  await edit();
  assert.equal(await line(), 'Đúng cỡ trong game, 224 px');
  await press('Trắng', '.edit-side');
  const [width, height] = await seen();
  near(height, 224, 2, 'high');
  near(width / height, 292 / 384, 0.02, 'its shape');
});

act('what does not fit is shown smaller, and the line says so', async () => {
  await edit(`store.editItem('i0', { size: 320 })`);
  const said = /^Thu còn (\d+)%, trong game 320 px$/.exec((await line())!);
  assert.ok(said, await line());
  await press('Xám', '.edit-side');
  const [, height] = await seen();
  near(height / 320, Number(said[1]) / 100, 0.02, 'as much smaller as it says');
  assert.ok(height > 225, `it fills the room there is: ${height}`);
  // Without a size, and with one larger than the picture, the game shows the picture as it is.
  for (const size of [null, 2000]) {
    await edit(`store.editItem('i0', { size: ${size} })`);
    assert.match((await line())!, /^Thu còn \d+%, trong game 38\d px$/, `size ${size}`);
  }
});

act('it is as sharp as the screen', async () => {
  await edit();
  await press('Tối', '.edit-side');
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 2, mobile: false });
  await press('Trắng', '.edit-side');
  near((await seen())[1], 448, 3, 'two px of the screen for each');
});

act('on the floor of the game the picture has the outline of the game, on other grounds none', async () => {
  await edit();
  const brown = () => js<number>(`(() => { const c = document.querySelector('.edit-view canvas'); const { data } = c.getContext('2d').getImageData(0, 0, c.width, c.height); let n = 0;
    for (let i = 0; i < data.length; i += 4) if (Math.abs(data[i] - 0x6d) < 12 && Math.abs(data[i + 1] - 0x35) < 12 && Math.abs(data[i + 2] - 0x1a) < 12) n++; return n; })()`);
  const note = 'có viền như game tự vẽ';
  await see(`document.querySelector('.edit-grounds [aria-pressed="true"]').title === 'Sàn trong game'`, 'the floor comes first');
  // It is drawn once more when the picture of the floor has come.
  for (let n = 0; n < 60 && await brown() <= 400; n++) await page.sleep(50);
  assert.ok(await brown() > 400, `a line all around: ${await brown()}`);
  assert.deepEqual(await words('.edit-grounds span'), [note]);
  for (const ground of ['Trắng', 'Xám', 'Tối']) {
    await press(ground, '.edit-side');
    assert.deepEqual([await brown() < 40, await words('.edit-grounds span'), await js(`document.querySelector('.edit-grounds [aria-pressed="true"]').title`)], [true, [], ground]);
  }
  await edit(`store.editItem('i0', { size: null })`);
  assert.ok(await brown() > 400, 'also around an item that says no size');
});

act('it follows a hand at work, but not more often than every 80 ms', async () => {
  await stage();
  await page.sleep(200);
  await js(`(() => { const g = document.querySelector('.edit-view canvas').getContext('2d'); const was = g.fillRect; window.draws = []; g.fillRect = function (...a) { draws.push(performance.now()); return was.apply(this, a); }; })()`);
  const letGo = await drag('Tông màu', 40);
  await js(`await new Promise((done) => { const slider = document.querySelector('.edit-sliders input[aria-label="Tông màu"]'); let n = 0;
    const go = () => { slider.value = 20 + n % 60; slider.dispatchEvent(new Event('input')); if (n++ < 40) requestAnimationFrame(go); else done(); }; go(); })`);
  await letGo();
  await page.sleep(150);
  const times = await js<number[]>('draws');
  assert.ok(times.length >= 4, `it was drawn ${times.length} times`);
  for (const [n, time] of times.slice(1).entries()) assert.ok(time - times[n]! >= 79, `only ${time - times[n]!} ms between two`);
  await page.sleep(200);
  assert.equal(await js('draws.length'), times.length, 'and rests when the hand does');
});

act('colours of the picture and of the style can be taken, the one in hand has a ring', async () => {
  await stage();
  await see(`${visible('.edit-swatches')}.length === 2`, 'both rows');
  assert.deepEqual((await words('.edit-colours h3')), ['Màu trong ảnh', 'Màu của bộ phong cách']);
  const inHand = () => js<string[]>(`[...document.querySelectorAll('.edit-swatches [aria-pressed="true"]')].map((one) => one.title)`);
  const own = await js<string[]>(`[...document.querySelector('.edit-swatches').children].map((one) => one.title)`);
  assert.deepEqual(own.toSorted(), ['#3c5aa0', '#78a0be', '#c4794a', '#f0d2aa']);
  assert.deepEqual([await js('stage.studio.colour()'), await inHand()], ['#3c5aa0', ['#3c5aa0']], 'at first the one that differs most from the main colour');
  await press('Màu kem, #f0d2aa', '.edit-side');
  assert.deepEqual([await js('stage.studio.colour()'), await inHand(), await js('stage.studio.tool()')], ['#f0d2aa', ['#f0d2aa'], 'brush'], 'and the brush with it');
  await js(`stage.area(60, 100); stage.studio.use('wand')`);
  await page.click('.edit-swatches [title="#c4794a"]');
  assert.deepEqual([await js('stage.studio.colour()'), await js('stage.studio.tool()')], ['#c4794a', 'wand'], 'an area waits for the colour');
});

act('any other colour can be taken too, without letting go of the area or of the letters in hand', async () => {
  await stage();
  const pick = (colour: string) => js(`{ const field = ${visible('.edit-colours [type="color"]')}[0]; field.value = '${colour}'; field.dispatchEvent(new Event('input')); }`);
  const inHand = () => js<string[]>('[stage.studio.colour(), stage.studio.tool()]');
  await js(`stage.area(60, 100); stage.studio.use('wand')`);
  await pick('#c9302c');
  assert.deepEqual([await inHand(), await words('.edit-colours .edit-colour')], [['#c9302c', 'wand'], ['Màu khác']]);
  await js(`stage.work.step({ area: null }); stage.studio.use('move')`);
  await js(`const { wordHand } = await import('/web/edit/wordhand.js'); wordHand(stage.studio).add({ x: 100, y: 60 })`);
  await page.click('.edit-swatches [title="#c4794a"]');
  assert.deepEqual([await inHand(), await js('stage.work.now().words[0].colour')], [['#c4794a', 'move'], '#c4794a']);
  await js('wordHand(stage.studio).letGo()');
  await pick('#20a040');
  assert.deepEqual(await inHand(), ['#20a040', 'brush'], 'with nothing that waits for it the next thing is a stroke');
});

act('a picture that belongs to no style has only its own colours', async () => {
  await edit('store.setBoard({ styleId: null })');
  await page.sleep(200);
  assert.deepEqual(await words('.edit-colours h3'), ['Màu trong ảnh']);
});

act('a reference picture is read once for as long as the page is there', async () => {
  await edit(`window.reads = 0; const was = store.openRef; store.openRef = (...about) => { reads++; return was(...about); }`);
  await see(`${visible('.edit-swatches')}.length === 2`, 'the colours of the style');
  const first = await js<string>(`document.querySelectorAll('.edit-swatches')[1].innerHTML`);
  await page.key('Escape');
  await js(`desk.act.edit('v1x0')`);
  await see(`${visible('.edit-swatches')}.length === 2`, 'and again');
  assert.deepEqual([await js('reads'), await js(`document.querySelectorAll('.edit-swatches')[1].children.length`)], [3, (first.match(/<button/g) ?? []).length]);
});

act('the keys of the window work with a slider in hand as well, but those that move it are its own', async () => {
  await edit();
  await (await drag('Tông màu', 30))();
  const inHand = () => js<string>(`document.querySelector('.edit-rail [aria-pressed="true"]').title`);
  assert.ok(await valueOf('Tông màu') > 20);
  await page.key('z', { mods: 'meta' });
  await see(`document.querySelector(${JSON.stringify(slider('Tông màu'))}).value === '0'`, 'taken back');
  await page.key('v');
  await see(`document.querySelector('.edit-rail [aria-pressed="true"]').dataset.tool === 'move'`, 'another tool');
  await page.key('ArrowRight');
  assert.deepEqual([await valueOf('Tông màu'), await inHand()], [1, 'Di chuyển (V)']);
});

act('glass is offered to be made solid, where there is some', async () => {
  const label = 'Làm đặc chỗ nhìn xuyên qua';
  const offered = async () => (await words('.edit-parts .btn')).includes(label);
  await stage();
  assert.equal(await offered(), false);
  await stage({ glass: true });
  assert.equal(await offered(), true);
  await js('stage.area(60, 100)');
  assert.equal(await offered(), false, 'none in this part');
  await js('stage.area(140, 160)');
  await press(label, '.edit-side');
  assert.deepEqual([await pixel(150), (await pixel(170))[3]], [[176, 200, 218, 255], 120], 'only in the area');
  assert.deepEqual([await offered(), await js(`document.activeElement.className`)], [false, 'edit-table'], 'done here, and the keyboard is on the table');
  await js(`stage.work.step({ area: null })`);
  await press(label, '.edit-side');
  assert.deepEqual([(await pixel(170))[3], await offered()], [255, false]);
  await js('stage.work.undo()');
  await see(`stage.pixel(170, 70)[3] === 120`, 'it can be taken back');
  assert.equal(await offered(), true);
});

act('glass shows the floor in the game, not the outline behind it', async () => {
  await stage({ glass: true });
  const at = () => js<number[]>(`(() => { const c = document.querySelector('.edit-view canvas'); return [...c.getContext('2d').getImageData(Math.round(c.width * 0.75), Math.round(c.height / 2), 1, 1).data]; })()`);
  await see(`document.querySelector('.edit-view canvas').width > 200`, 'drawn');
  await page.sleep(200);
  const [red, green] = await at();
  assert.ok(red! > 150 && green! > 130, `light wood behind blue glass, not brown: ${await at()}`);
});

act('each slider does what the filter of the browser with this name does', async () => {
  await open();
  const far = await js<Record<string, number>>(`await (async () => {
    const { recolour } = await import('/web/edit/adjust.js');
    const from = { data: new Uint8ClampedArray(4096 * 4), width: 64, height: 64 };
    for (let n = 0; n < 4096; n++) from.data.set([(n >> 8) * 17, ((n >> 4) & 15) * 17, (n & 15) * 17, 255], n * 4);
    const sheet = () => new OffscreenCanvas(64, 64).getContext('2d');
    const source = sheet();
    source.putImageData(new ImageData(from.data, 64, 64), 0, 0);
    const compare = (filter, shift) => {
      const g = sheet();
      g.filter = filter;
      g.drawImage(source.canvas, 0, 0);
      const mine = from.data.slice();
      recolour(from, mine, { light: 0, contrast: 0, colour: 0, hue: 0, ...shift }, null, { left: 0, top: 0, right: 64, bottom: 64 });
      return g.getImageData(0, 0, 64, 64).data.reduce((most, value, i) => Math.max(most, Math.abs(value - mine[i])), 0);
    };
    return { light: compare('brightness(1.35)', { light: 35 }), dark: compare('brightness(0.4)', { light: -60 }), contrast: compare('contrast(1.6)', { contrast: 60 }), flat: compare('contrast(0.5)', { contrast: -50 }),
      colour: compare('saturate(2)', { colour: 100 }), grey: compare('saturate(0.3)', { colour: -70 }), hue: compare('hue-rotate(75deg)', { hue: 75 }), back: compare('hue-rotate(-150deg)', { hue: -150 }),
      several: compare('brightness(0.8) contrast(0.7) saturate(0.6) hue-rotate(40deg)', { light: -20, contrast: -30, colour: -40, hue: 40 }) };
  })()`);
  assert.deepEqual([Object.keys(far).length, Object.entries(far).filter(([, most]) => most > 2)], [9, []]);
});

act('in a low side the parts stand beside each other, and none is higher than there is room', async () => {
  await edit('', [560, 800]);
  await js(`(() => { const sheet = document.createElement('style');
    sheet.textContent = '.edit-middle { grid-template: minmax(0, 1fr) auto / 44px minmax(0, 1fr) !important; } .edit-side { grid-column: 1 / -1; max-height: 158px; }'; document.head.append(sheet); })()`);
  await page.sleep(150);
  const rects = await js<{ x: number; right: number; bottom: number }[]>(`${visible('.edit-parts > *')}.map((one) => { const { x, right, bottom } = one.getBoundingClientRect(); return { x, right, bottom }; })`);
  assert.equal(rects.length, 3);
  for (const [n, { x }] of rects.slice(1).entries()) assert.ok(x >= rects[n]!.right, `part ${n + 2} begins behind the one before`);
  const { bottom, high, wide } = await js<{ bottom: number; high: number; wide: number }>(`(() => { const side = document.querySelector('.edit-side'); return { bottom: side.getBoundingClientRect().bottom, high: side.scrollHeight - side.clientHeight, wide: side.scrollWidth - side.clientWidth }; })()`);
  assert.ok(rects.every((one) => one.bottom <= bottom), 'all of them can be seen');
  assert.deepEqual([high, wide > 0], [0, true], 'it scrolls sideways only');
  assert.match((await line())!, /^Thu còn 4\d%, trong game 224 px$/);
});
