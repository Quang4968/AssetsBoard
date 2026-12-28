/** Everything that floats over the canvas: bars, cards, the box for what shall be drawn, notices, and the pages that stand in for a board. */
import type { AppState } from '../../shared/types.ts';
import { h } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import { barsPanel } from './bars.ts';
import { boardsCard } from './boards.ts';
import { cardsAt } from './cards.ts';
import { exportPanel } from './export.ts';
import { itemsCard } from './items.ts';
import { noticesPanel } from './notices.ts';
import { pageOf, pagesPanel } from './pages.ts';
import { pasteWindow } from './paste.ts';
import { promptBox } from './prompt.ts';
import { reportsAsker } from './reports.ts';
import { createRooms } from './room.ts';
import { stripsPanel } from './strips.ts';
import { stylePanel } from './style.ts';
import { waitingPanel } from './waiting.ts';

export function mountPanels(desk: Desk): void {
  const { root, store, menus } = desk;
  const layer = h('div', { class: 'panels' });
  const prompt = promptBox(desk);
  desk.prompt = prompt;
  const bars = barsPanel(desk);
  const left = cardsAt(desk, 'left', { items: itemsCard(desk), boards: boardsCard(desk) });
  const right = cardsAt(desk, 'right', { style: stylePanel(desk), export: exportPanel(desk), waiting: waitingPanel(desk) });
  const strips = stripsPanel(desk);
  const notices = noticesPanel(desk);
  const pages = pagesPanel(desk);
  const paste = pasteWindow(desk);
  layer.append(bars.el, h('div', { class: 'news' }, strips.el, notices.el), left.el, right.el, desk.crop.bar, prompt.el, pages.el, paste.el);
  // Under the menu, which was there first.
  root.querySelector('.menu')!.before(layer);

  // A pinch over a panel would zoom the whole page.
  layer.addEventListener('wheel', (event) => { if (event.ctrlKey) event.preventDefault(); }, { passive: false });

  const page = {
    update(state: AppState) {
      const now = pageOf(state);
      layer.dataset.page = now ?? 'board';
      if (now) menus.close();
    },
  };
  const rooms = createRooms(desk, layer, { top: bars.el, strips: strips.el, left: left.el, right: right.el, bottom: [desk.crop.bar, prompt.el] });
  // Each listens for itself, so that one that breaks does not keep the others from the news.
  for (const part of [page, left, right, bars, strips, notices, prompt, pages, paste, rooms, reportsAsker(desk)]) {
    part.update(store.get());
    store.subscribe((state) => part.update(state));
  }
}
