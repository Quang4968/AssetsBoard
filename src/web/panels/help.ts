/** The window that lists every key. */
import { h } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import { SHORTCUTS } from '../app/shortcuts.ts';
import { cardHead } from './kit.ts';
import { openReports } from './reports.ts';

export function openHelp(desk: Desk): void {
  const { root, store } = desk;
  const outside = (event: Event) => { if (event.target === dialog) { event.preventDefault(); dialog.close(); } };
  const dialog = h('dialog', { class: 'help', 'aria-labelledby': 'help-title', onclose: () => dialog.remove(), onpointerdown: outside },
    h('div', { class: 'help-body' },
      cardHead(h('h2', { class: 'title', id: 'help-title' }, 'Phím tắt'), () => dialog.close()),
      h('dl', { class: 'help-keys' }, SHORTCUTS.map(([what, keys]) => h('div', null, h('dt', null, what), h('dd', null, h('kbd', null, keys))))),
      store.get().project?.reports && h('button', { type: 'button', class: 'btn help-reports', onclick: () => { dialog.close(); openReports(desk); } }, 'Dữ liệu gửi về nhóm làm app…')));
  root.append(dialog);
  dialog.showModal();
}
