/** A window with the tools that move things and put letters, on a picture of the test: here an area is there without a hand that draws it. */
import type { Look } from '../../../src/web/edit/look.ts';
import { js, middle, open, page, see } from '../page.ts';

type Spot = [x: number, y: number];
export interface Stage { width?: number; height?: number; query?: string; tool?: 'move' | 'text' }

/**
 * Four fields of colour, red, green, blue and gold, with 20 px of nothing around them. On the page `stage` has the parts of the window; `choose` makes
 * an area, `pixel` reads the picture as the look has it and `shown` as the table shows it.
 */
export async function stage({ width = 240, height = 160, query = '', tool = 'move' }: Stage = {}): Promise<void> {
  await open(query);
  await js(`(async () => {
    const load = (name) => import('/web/edit/' + name + '.js');
    const [{ createWork }, { createTable }, { moveTool }, { wordTool, flat }, { madeSource }] = await Promise.all(['work', 'table', 'move', 'letters', 'look'].map(load));
    const [width, height] = [${width}, ${height}];
    const picture = { data: new Uint8ClampedArray(width * height * 4), width, height };
    const colours = [[200, 40, 40, 255], [40, 160, 60, 255], [50, 70, 200, 255], [210, 160, 40, 255]];
    for (let y = 20; y < height - 20; y++) for (let x = 20; x < width - 20; x++) {
      picture.data.set(colours[(x < width / 2 ? 0 : 1) + (y < height / 2 ? 0 : 2)], (y * width + x) * 4);
    }
    const [listeners, said, news] = [[], [], new Set()];
    let [colour, name, frame] = ['#336699', '${tool}', 0];
    const tell = (what) => { news.add(what); frame ||= requestAnimationFrame(() => {
      frame = 0; const all = [...news]; news.clear();
      for (const one of all) { for (const on of listeners) on(one); if (one !== 'live') update(); }
    }); };
    const other = { data: picture.data.slice().reverse(), width, height };
    const sources = [madeSource('Ảnh lúc mở', picture), madeSource('Bản 2', other)];
    const first = { picture, area: null, words: [], sources, piece: null, adjust: null, tilt: null };
    const inHand = () => tools.find((one) => one.name === name);
    const work = createWork(first, () => { table.update(); tell('look'); });
    const table = createTable({ work, tool: inHand, tell });
    const studio = {
      desk, picture: 'v0x0', work, table, shown: table.shown, listen(on) { listeners.push(on); }, made() {}, say(text) { said.push(text); }, close() {},
      tool: () => name, use(next) { if (next === name) return; table.letGo(); inHand().leave?.(); name = next; table.redraw(); tell('tool'); },
      colour: () => colour, paint(next) { if (next !== colour) { colour = next; tell('colour'); } },
    };
    const brush = { name: 'brush', key: 'B', label: 'Cọ', bar: document.createElement('div'), pointer: () => ({ cursor: 'default' }), press: () => null, update() {} };
    const tools = [moveTool(studio), wordTool(studio), brush];
    const bar = document.createElement('div');
    bar.className = 'edit-bar';
    for (const one of tools) {
      const own = Object.assign(document.createElement('div'), { className: 'edit-own' });
      own.dataset.tool = one.name;
      own.append(one.bar);
      bar.append(own);
    }
    const update = () => { for (const one of bar.children) one.hidden = one.dataset.tool !== name; for (const one of tools) one.update(); };
    const dialog = document.createElement('dialog');
    dialog.className = 'edit';
    dialog.style.gridTemplateRows = '46px minmax(0, 1fr)';
    dialog.append(bar, table.el);
    document.getElementById('app').append(dialog);
    // What a tool gets to hear of the keyboard, as in the real window.
    dialog.addEventListener('keydown', (event) => {
      const { key, target, isComposing } = event;
      if (isComposing || (target.matches('input') && key !== 'Escape')) return;
      if (key === 'Escape' && table.letGo()) { event.preventDefault(); return; }
      if (inHand().hears?.(event)) { event.preventDefault(); return; }
      const next = tools.find((one) => one.key.toLowerCase() === key);
      if (next) studio.use(next.name);
    });
    dialog.showModal();
    table.update(); table.fit(); table.el.focus(); update();
    const at = ({ data, width }, x, y) => [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];
    window.stage = {
      work, table, studio, tools, flat, said, first,
      now: () => work.now(), pixel: (x, y) => at(work.now().picture, x, y),
      shown: (x, y) => [...document.querySelector('.edit-sheet canvas').getContext('2d').getImageData(x, y, 1, 1).data],
      choose(left, top, right, bottom) {
        const isIn = (i) => i % width >= left && i % width < right && i >= top * width && i < bottom * width;
        const data = Uint8ClampedArray.from({ length: width * height }, (_, i) => (isIn(i) ? 255 : 0));
        work.step({ area: { mask: { data, width, height }, seeds: [], before: null } });
      },
      /** The box around the area: left, top, right and bottom. */
      box() {
        const { data, width } = work.now().area.mask;
        const hit = [...data.keys()].filter((i) => data[i] > 127);
        const [x, y] = [hit.map((i) => i % width), hit.map((i) => Math.floor(i / width))];
        const [least, most] = [(all) => all.reduce((a, b) => Math.min(a, b)), (all) => all.reduce((a, b) => Math.max(a, b))];
        return hit.length ? [least(x), least(y), most(x) + 1, most(y) + 1] : null;
      },
    };
  })()`);
  await see('Boolean(window.stage)', 'the stage stands');
  await page.sleep(60);
}

/** A point of the picture as a point of the window. */
export const spot = async (x: number, y: number): Promise<Spot> => {
  const [left, top, scale] = await js<[number, number, number]>(`((r) => [r.x, r.y, stage.table.scale()])(document.querySelector('.edit-sheet').getBoundingClientRect())`);
  return [left + x * scale, top + y * scale];
};
/** The mouse goes over these points of the picture with its button down, and lets go at the last one unless it `holds`. */
export async function drag(points: Spot[], { mods = 0, holds = false } = {}): Promise<void> {
  const mouse = async (type: string, [x, y]: Spot, buttons = 1) => {
    const [clientX, clientY] = await spot(x, y);
    await page.send('Input.dispatchMouseEvent', { type: `mouse${type}`, x: clientX, y: clientY, button: 'left', buttons, clickCount: 1, modifiers: mods });
  };
  await mouse('Moved', points[0]!, 0);
  await mouse('Pressed', points[0]!);
  for (const point of points.slice(1)) await mouse('Moved', point);
  if (!holds) await mouse('Released', points.at(-1)!, 0);
  await page.sleep(50);
}
export const ALT = 1;
export const SHIFT = 8;

export const pixel = (x: number, y: number) => js<number[]>(`stage.pixel(${x}, ${y})`);
export const box = () => js<number[] | null>('stage.box()');
export const now = <T>(what: string) => js<T>(`stage.now().${what}`);
/** Takes back steps until there is none, and says how many there were. */
export const stepsBack = () => js<number>(`(() => { let n = 0; while (stage.work.canUndo()) { stage.work.undo(); n++; } return n; })()`);
export const isFirst = () => js<boolean>('stage.now() === stage.first');
/** The picture has the very same pixels as at the beginning. */
export const isAsFirst = () => js<boolean>('stage.now().picture.data.every((one, i) => one === stage.first.picture.data[i])');
export const lines = () => js<Look['words']>('stage.now().words');

/** The bar has a part for letters and one for what is chosen, and only one of them is to be seen. */
const row = (label: string) => `.edit-own:not([hidden]) .tool-set:not([hidden] *, [hidden]) > .edit-range:has([aria-label="${label}"])`;
export const range = (label: string) => `${row(label)} input`;
/** The mouse takes a slider where it stands and drags it to these values, one after the other. */
export async function slide(label: string, ...values: number[]): Promise<void> {
  const [y, places] = await js<[number, number[]]>(`(() => {
    const one = document.querySelector(${JSON.stringify(range(label))});
    const { left, top, width, height } = one.getBoundingClientRect();
    // The knob is 16 px wide and never leaves the track.
    const place = (value) => left + 8 + (width - 16) * (value - one.min) / (one.max - one.min);
    return [top + height / 2, [one.valueAsNumber, (one.valueAsNumber + ${values[0]}) / 2, ...${JSON.stringify(values)}].map(place)];
  })()`);
  const mouse = (type: string, x: number, buttons = 1) => page.send('Input.dispatchMouseEvent', { type: `mouse${type}`, x, y, button: 'left', buttons, clickCount: 1 });
  await mouse('Moved', places[0]!, 0);
  await mouse('Pressed', places[0]!);
  for (const x of places.slice(1)) await mouse('Moved', x);
  await mouse('Released', places.at(-1)!, 0);
  await page.sleep(50);
}
export const valueOf = (label: string) => js<number>(`document.querySelector(${JSON.stringify(range(label))}).valueAsNumber`);
/** Two clicks on the number beside a slider. */
export async function clickNumber(label: string, more: object): Promise<void> {
  await page.click(...await middle(`${row(label)} output`), more);
}
