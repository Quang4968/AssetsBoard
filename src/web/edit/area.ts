/** The tools that choose a part of the picture, and what can be done with it: with the row of buttons over it, and with the keyboard. */
import { h } from '../app/dom.ts';
import { command } from '../app/shortcuts.ts';
import { sentence } from '../app/state.ts';
import { chooseAll, giveKeysBack, letGo, toggle, turnOver } from './choosing.ts';
import { rgbOf } from './colour.ts';
import { button } from './controls.ts';
import { cleared, recoloured, takenOut } from './inarea.ts';
import { lassoTool } from './lasso.ts';
import { askForArea } from './redraw.ts';
import { newVersion } from './save.ts';
import type { Row, Studio, Tool } from './studio.ts';
import { wandTool } from './wand.ts';

export const areaTools = (studio: Studio): Tool[] => [lassoTool(studio), wandTool(studio)];

function recolour({ work, colour, say }: Studio): void {
  const { picture, area } = work.now();
  const made = area && recoloured(picture, area.mask, rgbOf(colour()));
  if (made) work.step({ picture: made }); else say('Trong vùng không có gì để đổi màu.');
}
function clear({ work, say }: Studio): void {
  const { picture, area } = work.now();
  const made = area && cleared(picture, area.mask);
  if (made) work.step({ picture: made, area: null }); else say('Trong vùng không có gì để xoá.');
}
/** Puts the part beside the picture, as a version of its own. The window stays, and so does the picture in it. */
async function takeOut({ desk: { store }, picture: id, work, made, say }: Studio): Promise<void> {
  const { picture, area } = work.now();
  const part = area && takenOut(picture, area.mask);
  if (!part) { say('Trong vùng không có gì để tách.'); return; }
  const own = await store.addTouchedUp(id, part, false);
  made(own);
  say(`Đã tách thành ảnh riêng, nằm cạnh ảnh gốc trên canvas (${newVersion(store, own)}).`);
}

/** Lies over the lower edge of the table while there is an area, whatever tool is in hand. */
export function areaButtons(studio: Studio): Row {
  /** Cannot be pressed again until it is done. */
  const slow = (label: string, run: (studio: Studio) => Promise<void>, title: string) => {
    const go = async () => {
      giveKeysBack(studio, made);
      made.disabled = true;
      try { await run(studio); } catch (error) { studio.say(sentence(error)); } finally { made.disabled = false; }
    };
    const made = button(label, () => void go(), title);
    return made;
  };
  const inHand = h('i');
  const paint = button('Đổi sang màu này', () => recolour(studio), 'Đổi màu cả vùng, giữ nguyên chỗ sáng chỗ tối');
  paint.prepend(inHand);
  const anew = slow('Nhờ AI vẽ lại vùng này', askForArea, 'Chỉ vẽ lại phần trong vùng, phần còn lại giữ nguyên');
  anew.classList.toggle('main', studio.isForArea);
  const [first, later] = studio.isForArea ? [anew, null] : [null, anew];
  // A press with the mouse leaves the keyboard with the table.
  const el = h('div', { class: 'area-row', role: 'group', 'aria-label': 'Vùng đang chọn', hidden: true, onmousedown: (event: Event) => event.preventDefault() },
    first, paint, button('Xoá phần trong vùng', () => clear(studio), 'Phím Delete'),
    slow('Tách thành ảnh riêng', takeOut, 'Phần trong vùng thành một bản mới nằm cạnh ảnh này'),
    later,
    button('Bỏ chọn', () => letGo(studio), command('D')));
  return {
    el, hears: (event) => hears(studio, event),
    update() { inHand.style.background = studio.colour(); toggle(studio, el, Boolean(studio.work.now().area)); },
  };
}

/** What the keyboard does with the area. True: that was for it. */
function hears(studio: Studio, { key, metaKey, ctrlKey, shiftKey, altKey }: KeyboardEvent): boolean {
  if (altKey) return false;
  const letter = key.toLowerCase();
  if (metaKey || ctrlKey) {
    const run = shiftKey ? { i: turnOver }[letter] : { a: chooseAll, d: letGo }[letter];
    run?.(studio);
    return Boolean(run);
  }
  if (!studio.work.now().area) return false;
  const run = { Escape: letGo, Delete: clear, Backspace: clear }[key];
  run?.(studio);
  return Boolean(run);
}
