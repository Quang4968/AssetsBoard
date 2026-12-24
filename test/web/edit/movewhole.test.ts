/** The move tool without an area: the picture leans, turns and is flipped as a whole. */
import assert from 'node:assert/strict';
import { beforeEach } from 'node:test';
import { act, js, open, page, press, see, visible, words } from '../page.ts';
import { clickNumber, isAsFirst, isFirst, now, pixel, slide, stage, stepsBack, valueOf } from './movestage.ts';

const [RED, GREEN, BLUE, GOLD] = [[200, 40, 40, 255], [40, 160, 60, 255], [50, 70, 200, 255], [210, 160, 40, 255]];
const BAR = '.edit-own:not([hidden])';
const size = () => js<[number, number]>('[stage.now().picture.width, stage.now().picture.height]');
/** Of the pictures to bring lost parts back from. */
const sizes = () => js<[number, number][]>('stage.now().sources.map(({ picture }) => [picture.width, picture.height])');
beforeEach(async () => { if (page) await stage(); });

act('the bar has what is done to the whole picture, and with an area what is done to that', async () => {
  const labels = () => words(`${BAR} button, ${BAR} .edit-range > span`);
  assert.deepEqual(await labels(), ['Nghiêng', 'Xoay 90°', 'Lật ngang', 'Lật dọc']);
  await js('stage.choose(40, 30, 80, 60)');
  await page.sleep(40);
  assert.deepEqual(await labels(), ['Phóng', 'Xoay', 'Lật ngang', 'Lật dọc']);
});

act('a quarter turn goes clockwise and is exact, four of them are the picture again', async () => {
  await press('Xoay 90°', BAR);
  assert.deepEqual([await size(), await pixel(30, 30), await pixel(130, 30), await pixel(130, 210), await pixel(30, 210)], [[160, 240], BLUE, RED, GREEN, GOLD]);
  assert.deepEqual([await sizes(), await now('sources[0].picture === stage.now().picture')], [[[160, 240], [160, 240]], true]);
  for (let n = 0; n < 3; n++) await press('Xoay 90°', BAR);
  assert.ok(await isAsFirst());
  assert.ok(await js(`stage.now().sources[1].picture.data.every((one, i) => one === stage.first.sources[1].picture.data[i])`), 'and so are the others');
  assert.equal(await stepsBack(), 4);
});

act('flips are exact', async () => {
  await press('Lật ngang', BAR);
  assert.deepEqual([await pixel(30, 30), await pixel(210, 130)], [GREEN, BLUE]);
  await press('Lật dọc', BAR);
  assert.deepEqual([await pixel(30, 30), await pixel(210, 130), await size()], [GOLD, RED, [240, 160]]);
});

act('it leans by the slider, always from how it was, on a sheet that grows', async () => {
  await slide('Nghiêng', -30);
  await slide('Nghiêng', 20);
  const degrees = await valueOf('Nghiêng');
  const [cos, sin] = [Math.cos(degrees * Math.PI / 180), Math.sin(degrees * Math.PI / 180)];
  const [width, height] = await size();
  assert.ok(Math.abs(width - 240 * cos - 160 * sin) <= 2 && Math.abs(height - 240 * sin - 160 * cos) <= 2, `${width} x ${height} at ${degrees}`);
  assert.ok(await now('tilt.from.picture === stage.first.picture'));
  assert.deepEqual(await sizes(), [[width, height], [width, height]], 'the pictures to bring back from follow');
  await js('stage.work.undo()');
  assert.ok(await now('tilt.degrees < -25'), 'each time the mouse takes the slider is one step');
  assert.equal(await stepsBack(), 1);
  assert.ok(await isFirst());
});

act('back where the slider was taken, the pictures to bring back from have followed too', async () => {
  await slide('Nghiêng', 12);
  const degrees = await valueOf('Nghiêng');
  await slide('Nghiêng', 30, degrees);
  assert.equal(await now('tilt.degrees'), degrees);
  assert.deepEqual(await sizes(), [await size(), await size()]);
});

act('two clicks on the number put it upright again, just as it was', async () => {
  await slide('Nghiêng', 25);
  await clickNumber('Nghiêng', { count: 2 });
  await page.sleep(40);
  assert.equal(await valueOf('Nghiêng'), 0);
  assert.ok(await js('stage.now().picture === stage.first.picture && stage.now().sources === stage.first.sources'));
});

act('lines help to see what is upright, as long as it leans', async () => {
  /** So many px of the sheet over the picture have something on them. */
  const seen = () => js<number>(`(() => {
    const { data } = ((c) => c.getContext('2d').getImageData(0, 0, c.width, c.height))(document.querySelector('.edit-over'));
    let n = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i]) n++;
    return n;
  })()`);
  assert.equal(await seen(), 0);
  await slide('Nghiêng', 12);
  assert.ok(await seen() > 5000, `${await seen()}`);
  await js(`stage.studio.use('brush')`);
  await page.sleep(60);
  assert.equal(await seen(), 0, 'they are not in the way of other tools');
});

act('letters keep their place on the picture when it turns', async () => {
  await js(`stage.work.step({ words: [{ text: 'Bé', x: 40, y: 30, size: 16, colour: '#ffffff', outline: true, turn: 0 }] })`);
  const lines = () => now('words.map(({ text, x, y, turn }) => [text, x, y, turn])');
  await press('Xoay 90°', BAR);
  assert.deepEqual(await lines(), [['Bé', 130, 40, 90]], 'and turn with it');
  await press('Lật ngang', BAR);
  assert.deepEqual(await lines(), [['Bé', 30, 40, -90]], 'a flip makes no mirror writing');
  for (let n = 0; n < 4; n++) await press('Xoay 90°', BAR);
  assert.deepEqual(await lines(), [['Bé', 30, 40, -90]]);
});

act('in the real window: leaned, turned and saved it is a new version', async () => {
  await open();
  await js(`desk.act.edit('v2x0')`);
  await see(`document.querySelector('.edit-sheet canvas')?.width === 400`, 'the picture is there');
  await page.key('v');
  await see(`${visible('.edit-own button')}.some((one) => one.innerText === 'Xoay 90°')`, 'the bar of the tool');
  await press('Xoay 90°', '.edit-bar');
  await see(`document.querySelector('.edit-foot').innerText.includes('300×400 px')`, 'it says how large it is now');
  await press('Lưu thành bản mới');
  await see(`!document.querySelector('dialog.edit') && store.get().view.chosen[0] !== 'v2x0'`, 'the window closes');
  const { width, height } = await js<{ width: number; height: number }>(`store.get().open.items[2].variants.find(({ id }) => id === store.get().view.chosen[0])`);
  assert.ok(height > width, `${width} x ${height}`);
});
