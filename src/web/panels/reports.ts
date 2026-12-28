/** The window that asks whether this app may tell its makers what is decided in it and what goes wrong. The same one changes that later. */
import type { AppState, Reports } from '../../shared/types.ts';
import { h, setText } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import { sentence } from '../app/state.ts';
import { cardHead } from './kit.ts';

const WHY = 'Nhóm làm app xem mọi người chốt, loại hay sửa ảnh nào và app hỏng ở đâu, để sửa app cho đúng chỗ.';
const SENT = [
  ['Gửi', 'Bạn mở app lúc nào; nhờ vẽ, chốt, loại, sửa, xuất ảnh nào, lúc nào và sau bao lâu; nhờ AI nào viết, trên máy hay bằng khoá, kèm mấy skill và ghi nhớ, không kèm tên hay nội dung của chúng. Tên dự án, board, món, phong cách, cùng mô tả và quy tắc vẽ, kể cả của người làm chung. '
    + 'Lỗi gặp phải, ChatGPT có nối được không, bản app và bản hệ điều hành.'],
  ['Không gửi', 'Ảnh, tài khoản, e-mail, đường dẫn trên máy.'],
] as const;
/** In each state: what holds now, and the buttons. */
const WAYS = {
  asked: { title: 'Gửi lựa chọn và lỗi về cho nhóm làm Asset Board?', yes: 'Đồng ý gửi', no: 'Không gửi' },
  on: { title: 'Đang gửi lựa chọn và lỗi về cho nhóm làm app', yes: 'Tiếp tục gửi', no: 'Ngừng gửi' },
  off: { title: 'Không gửi gì về cho nhóm làm app', yes: 'Bật gửi', no: 'Để tắt' },
};
const wayOf = ({ isOn }: Reports) => WAYS[isOn === null ? 'asked' : isOn ? 'on' : 'off'];

export function openReports({ root, store }: Desk): void {
  const { reports } = store.get().project ?? {};
  if (!reports || root.querySelector('dialog.reports')) return;
  const { title, yes, no } = wayOf(reports);
  const problem = h('p', { class: 'bad-text small', role: 'alert', hidden: true });
  const choose = (isOn: boolean) => () => {
    store.agree(isOn).then(() => dialog.close(), (error: unknown) => { setText(problem, sentence(error)); problem.hidden = false; });
  };
  const outside = (event: Event) => { if (event.target === dialog) { event.preventDefault(); dialog.close(); } };
  const dialog = h('dialog', { class: 'connect reports', 'aria-labelledby': 'reports-title', onclose: () => dialog.remove(), onpointerdown: outside },
    cardHead(h('h2', { class: 'title', id: 'reports-title' }, title), () => dialog.close()),
    h('div', { class: 'connect-body' },
      h('p', null, WHY),
      h('dl', { class: 'reports-what' }, SENT.map(([what, words]) => h('div', null, h('dt', null, what), h('dd', null, words)))),
      problem,
      h('div', { class: 'connect-ways' },
        h('button', { type: 'button', class: 'btn big main', onclick: choose(true) }, yes),
        h('button', { type: 'button', class: 'btn big', onclick: choose(false) }, no)),
      h('p', { class: 'muted small' }, `Máy này ghi là ${reports.machine}, không kèm tên bạn. Đổi lại lúc nào cũng được trong cửa sổ Phím tắt.`)));
  root.append(dialog);
  dialog.showModal();
}

/** Asks once, as soon as the page is there. Whoever puts the window away without an answer is asked again the next time the app starts. */
export function reportsAsker(desk: Desk): { update(state: AppState): void } {
  let isDone = false;
  return {
    update({ ready, project }) {
      if (isDone || !ready || !project) return;
      isDone = true;
      if (project.reports?.isOn === null) openReports(desk);
    },
  };
}
