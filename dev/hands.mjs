// The eyes and hands of a person on a page of Asset Board: finds what can be seen and reached, presses buttons by their
// words, and takes, moves and drops pictures on the canvas. Whatever cannot be done says why.
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { SLOW } from './look.mjs';

export const COMMAND = process.platform === 'darwin' ? 'meta' : 'ctrl';

const OFF = 'it is disabled';

/** Runs in the page, as `window.eyes`. */
function look(OFF) {
  const STATES = ['new', 'picked', 'rejected', 'waiting', 'failed'];
  const PRESSED = 'button, a[href], [role^="menuitem"], [role="option"], [role="tab"]';
  const isShown = (el) => el.getClientRects().length > 0 && el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  const all = (selector, within = 'body') => [...document.querySelectorAll(within)].flatMap((root) => [...root.querySelectorAll(selector)]).filter(isShown);
  /** What is written on it, without its shortcut and its count. */
  const words = (el) => {
    const copy = el.cloneNode(true);
    for (const extra of copy.querySelectorAll('kbd, .badge, .menu-note, [hidden]')) extra.remove();
    return copy.textContent.replace(/\s+/g, ' ').trim();
  };
  /** How a person may call a button: by its words, or by the name of its sign, with or without the shortcut behind it. */
  const names = (el) => [words(el), el.getAttribute('aria-label') ?? '', el.title].flatMap((name) => [name, name.replace(/\s*\([^()]*\)$/, '')]);
  const tag = (el) => `<${el.localName}${el.id && `#${el.id}`}${[...el.classList].map((name) => `.${name}`).join('')}>`;

  /** A point of it that the pointer reaches, or why there is none. */
  const reach = (el) => {
    const { x, y, width, height } = el.getBoundingClientRect();
    let why = 'it is out of the window';
    for (const [a, b] of [[0.5, 0.5], [0.25, 0.5], [0.75, 0.5], [0.5, 0.25], [0.5, 0.75], [0.12, 0.12], [0.88, 0.12], [0.12, 0.88], [0.88, 0.88]]) {
      const at = [x + width * a, y + height * b];
      const top = document.elementFromPoint(...at);
      if (el.contains(top)) return { at };
      if (top) why = `${tag(top)} lies over it`;
    }
    return { why };
  };
  /** The canvas is never scrolled this way, only cards and lists. */
  const inSight = (el) => { if (!el.closest('.canvas')) el.scrollIntoView({ block: 'nearest' }); return reach(el); };

  return {
    isShown: (selector) => [...document.querySelectorAll(selector)].some(isShown),
    texts: (selector) => all(selector).map(words),
    /** `data-id` of what can be seen, in the order of the page. */
    ids: (selector) => all(selector).map((el) => el.dataset.id),
    boxes: (selector) => all(selector).map((el) => { const { x, y, width: w, height: h } = el.getBoundingClientRect(); return { x, y, w, h }; }),
    any: (selector) => { const [el] = all(selector); return el ? inSight(el) : { why: 'there is none' }; },
    button(name, within) {
      const there = all(PRESSED, within);
      // By all of its words, by its name, or by the words it begins with: "Thử lại" for "Thử lại 4 ảnh".
      const begins = (full) => full.startsWith(name) && !/[\p{L}\p{N}]/u.test(full[name.length]);
      const el = there.find((one) => names(one)[0] === name) ?? there.find((one) => names(one).includes(name)) ?? there.find((one) => names(one).some(begins));
      if (!el) return { why: `there is none, only: ${there.map((one) => names(one).find(Boolean) ?? tag(one)).join(' | ').slice(0, 600)}` };
      return el.disabled ? { why: OFF } : inSight(el);
    },
    /** A field, by the words beside it or the ones it shows while it is empty. */
    field(name, within) {
      const labelled = all('label', within).find((one) => words(one).startsWith(name))?.control;
      const el = labelled ?? all('input, textarea, select', within).find((one) => [one.getAttribute('aria-label'), one.placeholder].includes(name));
      return el ? inSight(el) : { why: 'there is none' };
    },
    /** `at`: its corner on the canvas. `box`: where it is in the window. */
    tiles() {
      const corner = document.querySelector('.world').getBoundingClientRect();
      return all('.tile').map((el) => {
        const { x, y, width: w, height: h } = el.getBoundingClientRect();
        const scale = w / el.offsetWidth;
        const state = STATES.find((name) => el.classList.contains(name)) ?? 'none of the known states';
        const at = [(x - corner.x) / scale, (y - corner.y) / scale].map(Math.round);
        return { id: el.dataset.id, state, chosen: el.classList.contains('chosen'), at, box: { x, y, w, h }, scale, text: words(el) };
      });
    },
    tile: (id) => { const el = document.querySelector(`.tile[data-id="${id}"]`); return el ? reach(el) : { why: 'it is not on the canvas' }; },
    /** A point of the canvas with nothing near it. */
    bare() {
      const isBare = (x, y) => document.elementFromPoint(x, y)?.closest('.tile, .canvas-hint, button, .canvas')?.matches('.canvas');
      const { left, right, top, bottom } = document.querySelector('.canvas').getBoundingClientRect();
      for (let y = bottom - 40; y > top + 40; y -= 24) for (let x = left + 40; x < right - 40; x += 24) {
        if ([[0, 0], [-16, 0], [16, 0], [0, -16], [0, 16]].every(([a, b]) => isBare(x + a, y + b))) return { at: [x, y] };
      }
      return { why: 'pictures and cards cover all of it' };
    },
    /** The two ends of every arrow, in the window. */
    arrows() {
      const isLine = (path) => !path.closest('.tile, button') && getComputedStyle(path).fill === 'none';
      return [...document.querySelectorAll('.canvas svg path')].filter(isLine).flatMap((path) => (path.getAttribute('d') ?? '').split(/(?=M)/).filter((d) => d.trim()).map((d) => {
        const line = path.cloneNode();
        line.setAttribute('d', d);
        return [0, line.getTotalLength()].map((n) => { const { x, y } = line.getPointAtLength(n).matrixTransform(path.getScreenCTM()); return [x, y]; });
      }));
    },
  };
}
export const EYES = `window.eyes = (${look})(${JSON.stringify(OFF)});`;

/** From a point to a box in the window, 0 inside it. */
const away = ([px, py], { x, y, w, h }) => Math.hypot(Math.max(x - px, 0, px - x - w), Math.max(y - py, 0, py - y - h));

export function hands(page) {
  const eye = (what, ...rest) => page.eval(`eyes.${what}(${rest.map((one) => JSON.stringify(one) ?? 'undefined').join()})`);
  /** Asks until the answer is good and stays the same: what still moves, because something beside it came or went, is taken where it comes to rest. */
  async function rest(get, isGood, fail, ms = 5000) {
    for (let before = '', end = Date.now() + ms * SLOW; ;) {
      const now = await get();
      const text = JSON.stringify(now);
      if (isGood(now) && text === before) return now;
      if (Date.now() > end) throw new Error(`${fail}${now?.why ? `: ${now.why}` : ''}`);
      before = text;
      await page.sleep(50);
    }
  }
  const spot = async (what, ms, ...find) => (await rest(() => eye(...find), ({ at }) => at, what, ms)).at;
  const place = (within) => (within ? ` in ${within}` : '');

  const own = {
    /** What the page copied last. The clipboard of this machine is not touched. */
    copied: () => page.eval('window.copied.at(-1) ?? ""'),
    texts: (selector) => eye('texts', selector),
    ids: (selector) => eye('ids', selector),
    boxes: (selector) => eye('boxes', selector),
    isShown: (selector) => eye('isShown', selector),
    shown: (selector, ms) => rest(() => eye('isShown', selector), Boolean, `"${selector}" does not come up`, ms),
    gone: (selector, ms) => rest(() => eye('isShown', selector), (is) => !is, `"${selector}" does not go away`, ms),
    /** Presses the button with these words or this name. */
    async press(name, within, ms) { await page.click(...await spot(`cannot press "${name}"${place(within)}`, ms, 'button', name, within)); },
    /** Whether this button is there but cannot be pressed now. */
    async isOff(name, within) { return (await eye('button', name, within)).why === OFF; },
    /** The first one of these that can be seen. */
    middle: (selector, ms) => spot(`cannot reach "${selector}"`, ms, 'any', selector),
    async point(selector) { await page.move(...await own.middle(selector)); },
    async tap(selector) { await page.click(...await own.middle(selector)); },
    async selectAll() {
      const key = { key: 'a', code: 'KeyA', windowsVirtualKeyCode: 65, modifiers: COMMAND === 'meta' ? 4 : 2 };
      await page.send('Input.dispatchKeyEvent', { type: 'rawKeyDown', ...key, commands: ['selectAll'] });
      await page.send('Input.dispatchKeyEvent', { type: 'keyUp', ...key });
    },
    /** Puts this text into a field, in place of what stands there. */
    async fill(name, text, within) {
      await page.click(...await spot(`cannot write in "${name}"${place(within)}`, undefined, 'field', name, within));
      await own.selectAll();
      await page.type(text);
    },

    /** Everything on the canvas, once nothing moves there any more. */
    tiles: () => rest(() => eye('tiles'), Boolean, 'the canvas does not come to rest'),
    async inState(state) { return (await own.tiles()).filter((tile) => tile.state === state); },
    async chosen() { return (await own.tiles()).filter((tile) => tile.chosen).map(({ id }) => id); },
    /** How many pictures are drawn by now, not only their frames. */
    loaded: (within = '.tile:not(.waiting, .failed)') => page.eval(`[...document.querySelectorAll(${JSON.stringify(within)})]
      .flatMap((el) => [...el.querySelectorAll('img')]).filter((img) => img.naturalWidth > 0).length`),
    async tile(id) { const found = (await own.tiles()).find((one) => one.id === id); if (!found) throw new Error(`${id} is not on the canvas`); return found; },
    bare: () => spot('no free point on the canvas', undefined, 'bare'),
    /** A point of a picture that the pointer reaches. One that is out of sight or under a card is brought to the middle first, by scrolling. */
    async on(id) {
      for (let left = 3; ; left--) {
        const { box: { x, y, w, h } } = await own.tile(id);
        const { at, why } = await eye('tile', id);
        if (at) return at;
        if (!left) throw new Error(`cannot reach picture ${id}: ${why}`);
        const [width, height] = await page.eval('[innerWidth, innerHeight]');
        await page.wheel(...await own.bare(), x + w / 2 - width / 2, y + h / 2 - height * 0.4);
      }
    },
    /** Clicks on these pictures, on all but the first with Shift. */
    async choose(...ids) { for (const [n, id] of ids.entries()) await page.click(...await own.on(id), n ? { mods: 'shift' } : {}); },
    /** A line of the menu under the right button, on a picture or, without one, on the free canvas. */
    async menu(id, line) {
      await page.click(...await (id ? own.on(id) : own.bare()), { button: 'right' });
      await own.press(line, '.menu');
    },
    async carry(id, dx, dy, how) { const [x, y] = await own.on(id); await page.drag(x, y, x + dx, y + dy, how); },
    /** Whether an arrow runs from one picture to the other. */
    async arrow(from, to) {
      const [a, b] = [await own.tile(from), await own.tile(to)];
      return (await eye('arrows')).some(([start, end]) => away(start, a.box) < 32 && away(end, b.box) < 32);
    },

    /** Lets go of files from Finder or Explorer at a point of the window. */
    async drop(paths, [x, y]) {
      const data = { items: [], files: paths, dragOperationsMask: 1 };
      for (const type of ['dragEnter', 'dragOver', 'drop']) await page.send('Input.dispatchDragEvent', { type, x, y, data });
      await page.sleep(60);
    },
    /** What ⌘V brings: a text, or a picture that lies at this path. */
    async paste({ text = '', path }) {
      const file = path && { name: basename(path), bytes: readFileSync(path).toString('base64') };
      await page.eval(`(() => {
        const data = new DataTransfer(); const file = ${JSON.stringify(file ?? null)};
        if (${JSON.stringify(text)}) data.setData('text/plain', ${JSON.stringify(text)});
        if (file) data.items.add(new File([Uint8Array.from(atob(file.bytes), (c) => c.charCodeAt(0))], file.name, { type: 'image/png' }));
        document.activeElement.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: data }));
      })()`);
      await page.sleep(60);
    },
  };
  return Object.assign(page, own);
}
