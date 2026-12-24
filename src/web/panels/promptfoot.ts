/** Last row of the open box: how it is drawn and how often, what that comes to, and the button that sends it. */
import type { AppState, Ask, RequestPlan, ShotMode } from '../../shared/types.ts';
import { h, icon, setText } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import type { MenuLine } from '../app/menu.ts';
import { sum } from './promptwords.ts';

export interface FootRow {
  el: HTMLElement;
  /**
   * `asked`: the person has typed something. `lacks`: a mark has no value yet. `busy`: the request is being written. `sent`: just this was asked
   * for already.
   */
  update(state: AppState, ask: Ask, plan: RequestPlan, now: { asked: boolean; lacks: boolean; busy: boolean; sent: boolean }): void;
}
interface Ways {
  send(): void;
  /** So many versions of each value. Only while the ask has a number of its own. */
  repeat(versions: number): void;
}

const MODES: Record<ShotMode, [short: string, whole: string]> = {
  sheet: ['Gộp nhiều món một tờ', 'Gộp nhiều món một tờ, board tự cắt'], single: ['Từng món', 'Từng món, chậm hơn'],
};
/** As many versions as the menu offers. The board may have been told more elsewhere. */
const VERSIONS = [1, 2, 3, 4];

export function footRow(desk: Desk, { send, repeat }: Ways): FootRow {
  const { store } = desk;
  const board = () => store.get().open!.board;
  /** The number of the ask itself. Null: that of the board holds. */
  let own: number | null = null;
  const modeLine = (mode: ShotMode): MenuLine => ({ text: MODES[mode][1], on: board().mode === mode, act: () => store.setBoard({ mode }) });
  const versionLine = (variants: number): MenuLine => ({
    text: `${variants} bản`, on: (own ?? board().variants) === variants,
    act: () => { if (own === null) store.setBoard({ variants }); else repeat(variants); },
  });
  const mode = picker(desk, () => (Object.keys(MODES) as ShotMode[]).map(modeLine));
  const versions = picker(desk, () => [...new Set([...VERSIONS, own ?? board().variants])].map(versionLine));
  const words = h('p', { class: 'muted prompt-sum', 'aria-live': 'polite' });
  const go = h('button', { type: 'button', class: 'btn big main prompt-go', onclick: ({ detail }: MouseEvent) => { if (detail < 2) send(); } });
  return {
    el: h('div', { class: 'prompt-foot' }, mode.el, versions.el, words, go),
    update({ project, can }, ask, plan, { asked, lacks, busy, sent }) {
      const writer = project?.writer === true;
      const { mode: now, variants } = board();
      const isMany = ask.kind === 'items';
      own = ask.versions ?? null;
      mode.el.hidden = !isMany;
      mode.say('Cách tạo', MODES[now][0], writer);
      versions.say(isMany ? 'Số bản mỗi món' : 'Số bản', `${own ?? variants} bản`, writer);
      setText(words, asked ? plan.problem ?? (sent ? 'Đã yêu cầu rồi, ảnh sẽ về trên canvas' : sum(ask, plan)) : '');
      // Nothing ticked or filled in yet is no trouble; something that cannot be drawn is.
      words.classList.toggle('warn-text', asked && plan.problem !== null && plan.shots > 0 && !lacks);
      setText(go, busy ? 'Đang soạn' : sent ? 'Tạo thêm lần nữa' : can.askAgent ? 'Gửi vào chat' : 'Chép yêu cầu');
      go.setAttribute('aria-busy', String(busy));
      go.disabled = !writer || !asked || plan.problem !== null;
    },
  };
}

/** A small title above a button that says what holds, and opens the menu to choose something else. */
function picker({ menus }: Desk, lines: () => MenuLine[]): { el: HTMLElement; say(title: string, value: string, on: boolean): void } {
  const [title, value] = [h('span', { class: 'muted' }), h('span')];
  const open = () => menus.open(button, lines(), { up: true, label: title.textContent! });
  const button = h('button', { type: 'button', class: 'dd', 'aria-haspopup': 'menu', onclick: open }, value, icon('down'));
  return {
    el: h('div', { class: 'prompt-pick' }, title, button),
    say(name, text, on) {
      setText(title, name);
      setText(value, text);
      button.setAttribute('aria-label', `${name}: ${text}`);
      button.disabled = !on;
    },
  };
}
