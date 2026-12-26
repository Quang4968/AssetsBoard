/** Above the notices, for what holds as long as it is so: the board only shows, nothing new comes in, or some of its files could not be read. */
import type { AppState } from '../../shared/types.ts';
import { h, icon, keyed, setText } from '../app/dom.ts';
import type { Panel } from './kit.ts';

export function stripsPanel(): Panel {
  const reading = h('div', { class: 'strip', role: 'status' }, icon('eye'),
    h('p', null, h('strong', null, 'Chỉ xem.'), ' Asset Board khác đang mở project này. Đóng nó, cả cửa sổ Terminal đã mở nó, để sửa ở đây.'));
  const away = h('div', { class: 'strip bad', role: 'alert' }, icon('alert'),
    h('p', null, h('strong', null, 'Mất kết nối với Asset Board'), ' nên ảnh mới chưa vào được. Mở lại Asset Board, trang này sẽ tự nối lại.'));
  const title = h('strong');
  const list = h('ul');
  const all = h('button', { type: 'button', class: 'btn small', 'aria-expanded': 'false', onclick: () => spread(!broken.hasAttribute('data-all')) }, 'Xem hết');
  const broken = h('div', { class: 'strip bad', role: 'alert' }, icon('alert'), h('div', { class: 'grow' }, title, list), all);
  const spread = (on: boolean) => {
    broken.toggleAttribute('data-all', on);
    all.setAttribute('aria-expanded', String(on));
    setText(all, on ? 'Thu gọn' : 'Xem hết');
  };
  const el = h('div', { class: 'strips' }, reading, away, broken);
  return {
    el,
    update({ project, open, connected }: AppState) {
      const problems = open?.problems ?? [];
      reading.hidden = !project || project.writer;
      away.hidden = connected;
      broken.hidden = !problems.length;
      setText(title, `${problems.length} file của board không đọc được`);
      keyed(list, problems.map((text, n) => ({ text, n })), ({ text, n }) => `${n}/${text}`, ({ text }) => ({ el: h('li', null, text), update() {} }));
      all.hidden = problems.length < 2;
      el.hidden = reading.hidden && away.hidden && broken.hidden;
    },
  };
}
