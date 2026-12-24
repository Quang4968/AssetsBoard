/** The right button on the canvas, a double click on a name, and the keyboard that arrives with Tab. All other clicks are for the hands. */
import type { Desk } from '../app/desk.ts';
import { canvasMenu, pictureMenu } from './menus.ts';
import type { Surface, Tiles } from './parts.ts';
import { renameHere } from './rename.ts';

export function listenToClicks(desk: Desk, { el, isHeld }: Surface, tiles: Tiles): void {
  const { store, menus } = desk;
  /** After a press the canvas may have caught the pointer, and then it is the target itself. */
  const under = (event: MouseEvent, what: string): HTMLElement | null => {
    const target = event.target === el ? document.elementFromPoint(event.clientX, event.clientY) : event.target;
    return target instanceof Element && el.contains(target) ? target.closest<HTMLElement>(what) : null;
  };

  el.addEventListener('contextmenu', (event) => {
    event.preventDefault();
    if (isHeld()) return;
    const { chosen } = store.get().view;
    let at = { x: event.clientX, y: event.clientY };
    let id = under(event, '.tile')?.dataset.id;
    // The key for it names no button. It is about what is chosen, wherever the pointer is.
    if (event.button < 0) {
      id = chosen.at(-1);
      const frame = id && el.querySelector(`.tile[data-id="${CSS.escape(id)}"]`)?.getBoundingClientRect();
      if (frame) at = { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 };
    }
    if (!id) { canvasMenu(desk, at); return; }
    if (!chosen.includes(id)) store.setView({ chosen: [id] });
    pictureMenu(desk, at, store.get().view.chosen);
  });
  // It hangs at a point of the canvas that is about to move away.
  el.addEventListener('wheel', () => { menus.close(); }, { passive: true });

  el.addEventListener('dblclick', (event) => {
    const name = under(event, '.tile-name');
    const item = name && tiles.tile(name.closest<HTMLElement>('.tile')!.dataset.id!)?.item;
    if (!item) return;
    // Anywhere else on a picture two clicks bring it nearer.
    event.stopImmediatePropagation();
    if (store.get().project?.writer) renameHere(name, item.name, (next) => store.editItem(item.id, { name: next }), () => desk.canvas.focus());
  }, { capture: true });

  // After a key that closed something the canvas has the keyboard as before, and nobody needs to be told.
  let isTab = false;
  window.addEventListener('keydown', ({ key }) => { isTab = key === 'Tab'; }, { capture: true });
  window.addEventListener('pointerdown', () => { isTab = false; el.classList.remove('tabbed'); }, { capture: true });
  el.addEventListener('focus', () => el.classList.toggle('tabbed', isTab));
  el.addEventListener('blur', () => el.classList.remove('tabbed'));
}
