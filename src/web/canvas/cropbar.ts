/** The bar that stands in place of the box at the bottom while a part is cut out of a picture: the shape of the frame, how large the part is, and what comes of it. */
import type { Size } from '../../core/box.ts';
import { h, icon, setText } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import { isWhole, sizeOf } from './cropframe.ts';
import type { Framing } from './crophand.ts';

const SHAPES: [name: string, shape: Size | null][] = [['Tự do', null], ['1:1', { w: 1, h: 1 }], ['4:3', { w: 4, h: 3 }], ['3:4', { w: 3, h: 4 }]];
const nameOf = (shape: Size | null): string => SHAPES.find(([, one]) => one?.w === shape?.w && one?.h === shape?.h)![0];

export interface CropBar {
  el: HTMLElement;
  /** The first thing in it that the keyboard can go to. */
  first: HTMLElement;
  /** `framing`: null until the picture is open. */
  update(framing: Framing | null, isBusy: boolean): void;
}
interface Does { shape(next: Size | null): void; leave(): void; cut(): void }

export function createCropBar({ menus }: Desk, { shape: choose, leave, cut }: Does): CropBar {
  let now: Size | null = null;
  const name = h('span');
  const lines = () => SHAPES.map(([text, shape]) => ({ text, on: text === nameOf(now), act: () => choose(shape) }));
  const open = () => menus.open(shapes, lines(), { up: true, label: 'Tỉ lệ' });
  const shapes = h('button', { type: 'button', class: 'dd', 'aria-haspopup': 'menu', 'aria-expanded': 'false', onclick: open }, name, icon('down'));
  const size = h('span', { class: 'muted small grow', id: 'crop-size' });
  const back = h('button', { type: 'button', class: 'btn', title: 'Huỷ (Esc)', onclick: leave }, 'Huỷ');
  const go = h('button', { type: 'button', class: 'btn main', title: 'Cắt (Enter)', onclick: cut });
  const el = h('section', { class: 'crop-bar', 'aria-label': 'Cắt khung', hidden: true }, shapes, size, back, go);
  return {
    el, first: shapes,
    update(framing, isBusy) {
      now = framing?.shape ?? null;
      setText(name, `Tỉ lệ: ${nameOf(now)}`);
      const { w, h: high } = framing ? sizeOf(framing.frame) : { w: 0, h: 0 };
      const isAll = framing !== null && isWhole(framing.frame, framing.size);
      setText(size, framing ? `${w}×${high} px${isAll ? ' · cả ảnh' : ''}` : '');
      setText(go, isBusy ? 'Đang cắt' : 'Cắt');
      go.setAttribute('aria-busy', String(isBusy));
      shapes.disabled = !framing || isBusy;
      back.disabled = isBusy;
      go.disabled = !framing || isAll || isBusy;
    },
  };
}
