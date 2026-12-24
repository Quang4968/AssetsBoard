/** The right side of the window with a table and no tools, on a picture of the test: here an area is there without a hand that draws it. */
import { js, open, page, see } from '../page.ts';

/** Four colours side by side, 40 px each, above a line of the first, with 20 px of nothing around. The last one is glass where `glass` says so. */
const PICTURE = (glass: boolean) => `(() => {
  const picture = { data: new Uint8ClampedArray(200 * 140 * 4), width: 200, height: 140 };
  const colours = [[196, 121, 74, 255], [60, 90, 160, 255], [240, 210, 170, 255], [120, 160, 190, ${glass ? 120 : 255}]];
  for (let y = 20; y < 120; y++) for (let x = 20; x < 180; x++) picture.data.set(colours[y < 110 ? Math.floor((x - 20) / 40) : 0], (y * 200 + x) * 4);
  return picture;
})()`;

/** Puts it on the page. `stage` there has the parts: work, table, studio, heard (what was told), pixel(x, y) as the table shows it, area(left, right, share). */
export async function stage({ glass = false, query = '' } = {}): Promise<void> {
  await open(query);
  await js(`await (async () => {
    const [{ createWork }, { createTable }, { sidePart }] = await Promise.all(['work', 'table', 'side'].map((name) => import('/web/edit/' + name + '.js')));
    const picture = ${PICTURE(glass)};
    const heard = [];
    const listeners = [];
    let [colour, name] = ['#000000', 'eraser'];
    const tell = (what) => { heard.push(what); for (const on of listeners) on(what); if (what !== 'live') side.update(); };
    const tool = { pointer: () => ({ cursor: 'default' }), press: () => null };
    const work = createWork({ picture, area: null, words: [], sources: [], piece: null, adjust: null, tilt: null }, () => { table.update(); tell('look'); });
    const table = createTable({ work, tool: () => tool, tell });
    const studio = {
      desk, picture: 'v0x0', work, table, shown: table.shown, listen: (on) => { listeners.push(on); }, made() {}, say() {}, close() {},
      tool: () => name, use(next) { name = next; tell('tool'); }, colour: () => colour, paint(next) { colour = next; tell('colour'); },
    };
    const side = { update() {} };
    Object.assign(side, sidePart(studio));
    const middle = document.createElement('div');
    middle.className = 'edit-middle';
    middle.append(document.createElement('nav'), table.el, side.el);
    const dialog = document.createElement('dialog');
    dialog.className = 'edit';
    dialog.style.gridTemplateRows = 'minmax(0, 1fr)';
    dialog.append(middle);
    document.getElementById('app').append(dialog);
    dialog.showModal();
    table.update();
    table.fit();
    side.update();
    const pixel = (x, y) => [...document.querySelector('.edit-sheet canvas').getContext('2d').getImageData(x, y, 1, 1).data];
    const area = (left, right, share = 255) => {
      const data = Uint8ClampedArray.from({ length: 200 * 140 }, (_, p) => (p % 200 >= left && p % 200 < right ? share : 0));
      work.step({ area: { mask: { data, width: 200, height: 140 }, seeds: [], before: null } });
    };
    window.stage = { work, table, studio, heard, pixel, area, first: picture };
  })()`);
  await see(`document.querySelector('.edit-view canvas').width > 100`, 'the picture as in the game is drawn');
}

export const slider = (label: string) => `.edit-sliders input[aria-label="${label}"]`;
/** The mouse takes a slider in the middle, where it rests, and drags it so far to the right. It holds on until `letGo`. */
export async function drag(label: string, by: number): Promise<() => Promise<void>> {
  const [x, y] = await js<[number, number]>(`(() => { const r = document.querySelector(${JSON.stringify(slider(label))}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  const mouse = (type: string, at: number, buttons = 1) => page.send('Input.dispatchMouseEvent', { type: `mouse${type}`, x: at, y, button: 'left', buttons, clickCount: 1 });
  await mouse('Moved', x, 0);
  await mouse('Pressed', x);
  for (let step = 1; step <= 6; step++) await mouse('Moved', x + (by * step) / 6);
  await page.sleep(60);
  return async () => { await mouse('Released', x + by, 0); await page.sleep(60); };
}
export const valueOf = (label: string) => js<number>(`document.querySelector(${JSON.stringify(slider(label))}).valueAsNumber`);
export const pixel = (x: number, y = 70) => js<number[]>(`stage.pixel(${x}, ${y})`);
