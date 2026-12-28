/** Above the notices, for what holds as long as it is so: the board only shows, nothing new comes in, or some of its files could not be read. */
import { coming } from '../../core/request.ts';
import type { AppState } from '../../shared/types.ts';
import { h, icon, keyed, setText } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import { wayOf } from '../app/way.ts';
import type { Panel } from './kit.ts';
import { again } from './words.ts';

export function stripsPanel({ store, act }: Desk): Panel {
  const reading = h('div', { class: 'strip', role: 'status' }, icon('eye'),
    h('p', null, h('strong', null, 'Chỉ xem.'), ' Asset Board khác đang mở project này. Đóng nó, kể cả cửa sổ dòng lệnh (Terminal) nếu có, để sửa ở đây.'));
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
  const count = h('p', { class: 'grow' });
  const goOn = h('button', { type: 'button', class: 'btn small', onclick: () => void act.askAgain(store.get().left) });
  const unfinished = h('div', { class: 'strip', role: 'status' }, icon('clock'), count, goOn);
  const el = h('div', { class: 'strips' }, reading, away, broken, unfinished);
  return {
    el,
    update(state: AppState) {
      const { project, open, connected, left } = state;
      const problems = open?.problems ?? [];
      reading.hidden = !project || project.writer;
      away.hidden = connected;
      broken.hidden = !problems.length;
      setText(title, `${problems.length} file của board không đọc được`);
      keyed(list, problems.map((text, n) => ({ text, n })), ({ text, n }) => `${n}/${text}`, ({ text }) => ({ el: h('li', null, text), update() {} }));
      all.hidden = problems.length < 2;
      unfinished.hidden = !left.length || !project?.writer;
      if (!unfinished.hidden) {
        setText(count, `ChatGPT đã dừng, còn ${coming(open!).filter(({ request, failed }) => !failed && left.includes(request.id)).length} ảnh chưa vẽ.`);
        setText(goOn, again(wayOf(state)));
      }
      el.hidden = reading.hidden && away.hidden && broken.hidden && unfinished.hidden;
    },
  };
}
