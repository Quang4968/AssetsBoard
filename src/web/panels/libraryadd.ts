/** Adds pictures to the library of a style, from the card or from the window. It takes a while, and can be stopped from either. */
import { nameFor } from '../../core/library.ts';
import type { Id } from '../../shared/types.ts';
import { h, icon, type Child } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import { named, type Brought } from '../app/dropped.ts';
import { attempt } from './kit.ts';

export interface Adder {
  /** One handful after the other. */
  add(style: Id, files: Brought[]): void;
  isAt(): boolean;
  /** What has come until then stays. */
  stop(): void;
}
const adders = new WeakMap<Desk, Adder>();
/** The same one for the whole page. */
export function adderOf(desk: Desk): Adder {
  const known = adders.get(desk);
  if (known) return known;
  const { store } = desk;
  const doing = new Set<AbortController>();
  const adder: Adder = {
    add(style, files) {
      const mine = new AbortController();
      doing.add(mine);
      // Whoever shows a button to stop it draws again.
      store.setView({});
      void attempt(store, () => store.addSamples(style, files, mine.signal)).finally(() => { doing.delete(mine); store.setView({}); });
    },
    isAt: () => doing.size > 0,
    stop() { for (const one of doing) one.abort(); },
  };
  adders.set(desk, adder);
  return adder;
}

/** Two buttons that ask for files: a whole folder, or some pictures. */
export function fileButtons(look: string, take: (files: Brought[]) => void): { all: HTMLButtonElement[]; inputs: HTMLElement[] } {
  const input = (label: string, more: object) => {
    const el: HTMLInputElement = h('input', { type: 'file', hidden: true, multiple: true, 'aria-label': label, onchange: () => { if (el.files?.length) take(named(el.files)); el.value = ''; }, ...more });
    return el;
  };
  const folder = input('Chọn thư mục ảnh cho kho', { class: 'library-folder', webkitdirectory: true });
  const files = input('Chọn ảnh cho kho', { class: 'library-files', accept: 'image/*' });
  const button = (from: HTMLInputElement, ...inside: Child[]) => h('button', { type: 'button', class: `btn ${look}`, onclick: () => from.click() }, ...inside);
  return { all: [button(folder, icon('folder'), 'Thêm cả thư mục…'), button(files, 'Chọn ảnh…')], inputs: [folder, files] };
}
/** What a base does. */
export const KEEPS = 'Mọi món mới trên board này giữ nguyên hình này, chỉ đổi những gì bạn tả.';
/** Of a picture without a name of its own the file has to do. */
export const calledIn = ({ name, file }: { name: string; file: string }): string => name.trim() || nameFor(file);
