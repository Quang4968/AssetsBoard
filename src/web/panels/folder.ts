/** Where the exported pictures are: a button that opens the folder, or its path to copy where nothing can open one. */
import { copy } from '../app/chat.ts';
import { h, icon, setText } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import { toCopy } from './kit.ts';

export function folderLine({ store }: Desk): { el: HTMLElement; update(folder: string): void } {
  let relative = '';
  let whole = '';
  const path = toCopy();
  const open = h('button', { type: 'button', class: 'btn small', title: 'Mở thư mục này', onclick: () => store.reveal(relative) }, icon('folder'), 'Mở');
  const label = h('span');
  const copyPath = async () => setText(label, (await copy(whole)) ? 'Đã chép' : 'Bấm vào đường dẫn rồi chép');
  const copyIt = h('button', { type: 'button', class: 'btn small', onclick: copyPath }, icon('copy'), label);
  return {
    el: h('div', { class: 'folder' }, path, open, copyIt),
    update(folder) {
      const { can, project } = store.get();
      const opens = can.reveal || Boolean(project?.opens);
      const next = `${project?.root}/${folder}`;
      const typed = /^(?:[A-Za-z]:|\/\/)/.test(next) ? next.replaceAll('/', '\\') : next;
      if (typed !== whole) { whole = typed; relative = folder; setText(label, 'Chép đường dẫn'); }
      setText(path, opens ? relative : whole);
      path.title = whole;
      open.hidden = !opens;
      copyIt.hidden = opens;
    },
  };
}
