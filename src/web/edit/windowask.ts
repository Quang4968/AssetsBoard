/** The question when somebody closes the window and has not saved. It lies over the window, and going on with the work is always the way back. */
import { h } from '../app/dom.ts';

export interface Question { el: HTMLDialogElement; ask(): void; isOpen(): boolean; stay(): void }

export function question({ keep, drop }: { keep(): void; drop(): void }): Question {
  const answer = (run: () => void) => () => { el.close(); run(); };
  const button = (label: string, look: string, run: () => void) => h('button', { type: 'button', class: `btn big ${look}`, onclick: answer(run) }, label);
  const save = button('Lưu thành bản mới', 'main', keep);
  const beside = (event: Event) => { if (event.target === el) { event.preventDefault(); el.close(); } };
  const el = h('dialog', { class: 'edit-ask', 'aria-labelledby': 'edit-ask-title', 'aria-describedby': 'edit-ask-text', onpointerdown: beside },
    h('div', { class: 'edit-ask-body' },
      h('h2', { class: 'title', id: 'edit-ask-title' }, 'Đóng mà không lưu?'),
      h('p', { class: 'muted', id: 'edit-ask-text' }, 'Phần vừa sửa được giữ tạm: mở lại ảnh này trước khi đóng hoặc tải lại Asset Board thì lấy lại được.'),
      h('div', { class: 'edit-ask-ways' }, button('Sửa tiếp', '', () => {}), button('Không lưu', 'bad-text', drop), save)));
  return { el, ask() { el.showModal(); save.focus(); }, isOpen: () => el.open, stay: () => el.close() };
}
