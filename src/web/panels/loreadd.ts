/** The ways to bring skills and notes that are not on this machine: a text that was copied, and how to get them out of the makers' web pages. */
import { h, icon, setText } from '../app/dom.ts';

/** The menus are called as in the help pages of the makers, in December 2026. */
const WAYS: [whose: string, lines: string[]][] = [
  ['Claude', [
    'Ghi nhớ: vào Settings > Your Claude, bấm Export để tải về một file .zip.',
    'Skill: mở claude.ai/customize/skills/yours, bấm vào skill, bấm nút ba chấm cạnh công tắc rồi chọn Download.',
    'Thêm file vừa tải bằng nút Thêm file…',
  ]],
  ['ChatGPT', [
    'Ghi nhớ: vào Settings > Personalization > Memory, chép chữ trong đó rồi bấm Dán chữ…',
    'Không thấy mục đó thì hỏi ChatGPT “Bạn nhớ gì về mình?” rồi chép câu trả lời.',
    'Skill: thường chỉ người quản lý tài khoản công ty tải được. Nhờ họ mở trang Skills, bấm nút ba chấm rồi chọn Download.',
  ]],
  ['Gemini', [
    'Ghi nhớ: vào Settings > Personal Intelligence > Memory summary, chép chữ trong đó rồi bấm Dán chữ…',
    'Skill: bấm Customize ở cột bên trái, chọn Skills, rê chuột lên skill, bấm More rồi chọn Download để tải file .zip.',
  ]],
];
export const webHelp = (): HTMLDetailsElement => h('details', { class: 'lore-web' },
  h('summary', null, icon('right'), 'Lấy từ bản web của Claude, ChatGPT, Gemini'),
  h('div', { class: 'small' },
    h('p', { class: 'muted' }, 'Skill và ghi nhớ bạn có trên web không nằm trên máy này. Tên menu có thể hơi khác, tuỳ gói và ngôn ngữ.'),
    WAYS.map(([whose, lines]) => h('div', null, h('h4', null, whose), h('ul', null, lines.map((line) => h('li', null, line)))))));

/** What was typed stays with the page while the window around it is open. */
export interface Draft { name: string; text: string }

/** Asks for a name and a text. `add` tells why it did not work, or nothing. */
export function pasteText(layer: HTMLElement, draft: Draft, add: (file: File) => Promise<string[]>): void {
  const name = h('input', {
    class: 'field', id: 'lore-paste-name', type: 'text', value: draft.name, maxlength: 80, autocomplete: 'off', spellcheck: 'false', placeholder: 'Ví dụ: Khách thích nét tròn',
    oninput: () => { draft.name = name.value; },
  });
  const text = h('textarea', { class: 'field', id: 'lore-paste-text', rows: 9, value: draft.text, spellcheck: 'false', oninput: () => { draft.text = text.value; } });
  const problem = h('p', { class: 'bad-text small', role: 'alert', hidden: true });
  const go = h('button', { type: 'submit', class: 'btn big main' }, 'Thêm và cho đi kèm');
  const say = (why: string, at?: HTMLElement) => { setText(problem, why); problem.hidden = false; at?.focus(); };
  const submit = async (event: Event) => {
    event.preventDefault();
    if (go.disabled) return;
    if (!name.value.trim()) { say('Cần có tên.', name); return; }
    if (!text.value.trim()) { say('Chưa có chữ nào.', text); return; }
    go.disabled = true;
    const [why] = await add(new File([text.value], `${name.value.trim()}.md`, { type: 'text/markdown' }));
    go.disabled = false;
    if (why) { say(why); return; }
    Object.assign(draft, { name: '', text: '' });
    dialog.close();
  };
  const dialog = h('dialog', { class: 'ask lore-paste', 'aria-labelledby': 'lore-paste-title', onclose: () => dialog.remove() },
    h('form', { onsubmit: submit },
      h('h2', { class: 'title', id: 'lore-paste-title' }, 'Dán chữ để AI dựa vào'),
      h('div', null, h('label', { class: 'label', for: 'lore-paste-name' }, 'Tên'), name),
      h('div', null, h('label', { class: 'label', for: 'lore-paste-text' }, 'Ghi nhớ, quy ước hay cách tả đồ vật'), text),
      problem,
      h('div', { class: 'ask-buttons' }, h('button', { type: 'button', class: 'btn big', onclick: () => dialog.close() }, 'Thôi'), go)));
  layer.append(dialog);
  dialog.showModal();
  (draft.name ? text : name).focus();
}
