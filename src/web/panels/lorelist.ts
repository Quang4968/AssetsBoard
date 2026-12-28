/** The list of skills and notes: groups with headings, a tick box in each line, and one line at a time in the way of the Tab key. */
import type { Id, Lore } from '../../shared/types.ts';
import { h, icon, keyed, setText, type Part } from '../app/dom.ts';
import { detailsOf, finder, groupsOf, isOfPictures, type Group } from './lorewords.ts';

/** Lines of a long group that are there at first, and how many more make it a long one. */
const [LEAST, FEW] = [5, 8];

export interface LoreList {
  el: HTMLElement;
  /** `before`: what was chosen when the window opened, it stands on top. Tells how many lines there are. */
  update(all: Lore[], before: ReadonlySet<Id>, search: string, reading: Id | null): number;
  /** Takes the keyboard to this line, or to the first one. */
  focus(id?: Id): void;
}
export interface LoreHands {
  isOn(one: Lore): boolean;
  tick(id: Id, isOn: boolean): void;
  read(id: Id): void;
  /** The keyboard came to this line. */
  pass(id: Id): void;
}

export function loreList({ isOn, tick, read, pass }: LoreHands): LoreList {
  /** Groups that are shown whole. */
  const open = new Set<string>();
  let shown = { all: [] as Lore[], before: new Set() as ReadonlySet<Id>, search: '', reading: null as Id | null };
  let groups: Group[] = [];
  /** The one line that the Tab key goes to. */
  let stop: HTMLElement | undefined;
  const stops = () => [...el.querySelectorAll<HTMLElement>('.lore-tick, .lore-more:not([hidden])')];
  const settle = (next: HTMLElement | undefined) => { if (stop) stop.tabIndex = -1; stop = next; if (stop) stop.tabIndex = 0; };

  const lineOf = ({ one: { id } }: { one: Lore }): Part<{ one: Lore; isMixed: boolean; isRead: boolean }> => {
    const box = h('input', { type: 'checkbox', class: 'lore-tick', tabindex: -1, 'aria-labelledby': `lore-name-${id} lore-kind-${id}`, 'aria-describedby': `lore-about-${id}`, onchange: () => tick(id, box.checked) });
    const name = h('span', { class: 'lore-name cut', id: `lore-name-${id}` });
    const about = h('span', { class: 'lore-about small', id: `lore-about-${id}` });
    const details = h('span', { class: 'lore-kind muted small cut', id: `lore-kind-${id}` });
    // The keyboard stays with the box: the space bar ticks, also after a look at the text.
    const words = h('button', { type: 'button', class: 'lore-words', tabindex: -1, 'aria-describedby': 'lore-read-hint', onclick: () => { box.focus({ preventScroll: true }); read(id); } }, name, about, details);
    const el = h('li', { class: 'lore-line', dataset: { id } }, h('label', { class: 'lore-box' }, box), words);
    return {
      el,
      update({ one, isMixed, isRead }) {
        box.checked = isOn(one);
        setText(name, one.name);
        name.title = one.name;
        setText(about, one.about);
        about.hidden = !one.about;
        setText(details, detailsOf(one, isMixed));
        details.title = details.textContent;
        el.classList.toggle('on', isRead);
        words.setAttribute('aria-current', String(isRead));
      },
    };
  };

  const groupOf = ({ id }: Group): Part<Group & { lines: Lore[]; reading: Id | null; canFold: boolean }> => {
    const title = h('h3', { id: `lore-group-${id}` });
    const count = h('span', { class: 'muted small grow' });
    const fold = h('button', { type: 'button', class: 'link', onclick: () => { open.delete(id); draw(); section.scrollIntoView({ block: 'nearest' }); section.querySelector<HTMLElement>('.lore-tick')?.focus(); } }, 'Thu gọn');
    const list = h('ul', { 'aria-labelledby': `lore-group-${id}` });
    const more = h('button', { type: 'button', class: 'lore-more', tabindex: -1, 'aria-expanded': 'false', onclick: () => {
      const { length } = list.children;
      open.add(id);
      draw();
      list.children[length]?.querySelector<HTMLElement>('.lore-tick')?.focus({ preventScroll: true });
    } }, icon('down'), h('span'));
    const section = h('section', { class: 'lore-group' }, h('header', null, title, count, fold), list, more);
    return {
      el: section,
      update({ title: words, all, lines, isMixed, reading, canFold }) {
        setText(title, words);
        const on = all.filter(isOn).length;
        setText(count, `${all.length}${on && on < all.length ? `, đang kèm ${on}` : ''}`);
        keyed(list, lines.map((one) => ({ one, isMixed, isRead: one.id === reading })), ({ one }) => one.id, lineOf);
        more.hidden = lines.length === all.length;
        setText(more.lastElementChild!, `Xem thêm ${all.length - lines.length} mục${isMixed ? '' : ` của nhóm ${words}`}`);
        fold.hidden = !canFold || !open.has(id);
      },
    };
  };

  const go = (event: KeyboardEvent) => {
    const step = { ArrowDown: 1, ArrowUp: -1, Home: -Infinity, End: Infinity }[event.key];
    if (step === undefined || event.isComposing) return;
    const all = stops();
    const now = all.indexOf(stop!);
    if (!all.length || !(event.target as HTMLElement).matches('.lore-tick, .lore-more, .lore-words')) return;
    event.preventDefault();
    all[Math.max(0, Math.min(all.length - 1, now + step))]!.focus();
  };
  const el = h('div', { class: 'lore-list', onkeydown: go, onfocusin: ({ target }: FocusEvent) => {
    if (!(target instanceof HTMLElement) || !target.matches('.lore-tick, .lore-more')) return;
    settle(target);
    const id = target.closest<HTMLElement>('.lore-line')?.dataset.id;
    if (id) pass(id);
  } });

  function draw(): number {
    const { all, before, search, reading } = shown;
    const isSearch = search.trim() !== '';
    groups = groupsOf(isSearch ? all.filter(finder(search)) : all, before);
    keyed(el, groups.map((group) => {
      const canFold = !isSearch && group.id !== 'before' && group.all.length > FEW + 2;
      const first = Math.max(LEAST, Math.min(FEW, group.all.filter(isOfPictures).length));
      return { ...group, reading, canFold, lines: !canFold || open.has(group.id) ? group.all : group.all.slice(0, first) };
    }), ({ id }) => id, groupOf);
    const now = stops();
    if (!stop || !now.includes(stop)) settle(now[0]);
    return groups.reduce((sum, group) => sum + group.all.length, 0);
  }

  return {
    el,
    update(all, before, search, reading) { shown = { all, before, search, reading }; return draw(); },
    focus(id) {
      const find = () => (id ? el.querySelector<HTMLElement>(`.lore-line[data-id="${CSS.escape(id)}"] .lore-tick`) : stop);
      // It may stand in the part of its group that is folded.
      const group = find() ? null : groups.find((one) => one.all.some((line) => line.id === id));
      if (group) { open.add(group.id); draw(); }
      find()?.focus();
    },
  };
}
