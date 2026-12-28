/** The window that lists every key, and says how the canvas is kept in order and how an AI writes what is drawn. */
import { h, icon } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import { SHORTCUTS } from '../app/shortcuts.ts';
import { cardHead } from './kit.ts';
import { openReports } from './reports.ts';
import { openUpdate } from './update.ts';

const WRITING = 'Gõ ý ngắn vào khung mô tả, ví dụ “gấu bông đeo nơ”, rồi bấm “Nhờ ChatGPT viết rõ hơn”, nút ghi tên AI đang chọn. Đọc lại, sửa nếu cần, rồi bấm vẽ. Không ưng thì bấm '
  + '“Lấy lại câu của tôi”. Bấm mũi tên cạnh nút đó để đổi sang Gemini, Claude hoặc ChatGPT, chọn skill và ghi nhớ dùng kèm, đổi cách nối, và bật “Viết xong vẽ luôn”.';

export function openHelp(desk: Desk): void {
  const { root, store } = desk;
  const { project, update } = store.get();
  const outside = (event: Event) => { if (event.target === dialog) { event.preventDefault(); dialog.close(); } };
  const dialog = h('dialog', { class: 'help', 'aria-labelledby': 'help-title', onclose: () => dialog.remove(), onpointerdown: outside },
    h('div', { class: 'help-body' },
      cardHead(h('h2', { class: 'title', id: 'help-title' }, 'Phím tắt'), () => dialog.close()),
      h('dl', { class: 'help-keys' }, SHORTCUTS.map(([what, keys]) => h('div', null, h('dt', null, what), h('dd', null, h('kbd', null, keys))))),
      h('p', { class: 'help-order small' }, 'Mỗi lần tạo ảnh, canvas tự xếp lại. Muốn trả ảnh về chỗ cũ, đổi cách xếp, hoặc tắt cho riêng board này thì bấm nút Tự xếp ', icon('flow'), ' ở góc phải trên.'),
      project?.writes && h('section', { class: 'help-writing' }, h('h3', null, 'Nhờ AI viết mô tả'), h('p', null, WRITING)),
      (update || project?.reports) && h('div', { class: 'help-more' },
        update && h('button', { type: 'button', class: 'btn help-update', onclick: () => { dialog.close(); openUpdate(desk, true); } }, 'Kiểm tra bản mới…'),
        project?.reports && h('button', { type: 'button', class: 'btn help-reports', onclick: () => { dialog.close(); openReports(desk); } }, 'Dữ liệu gửi về nhóm làm app…'))));
  root.append(dialog);
  dialog.showModal();
}
