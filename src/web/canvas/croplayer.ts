/** What lies over a picture while a part is cut out of it: its whole file, the dark around the frame, and the frame with its handles. */
import type { Box, Size } from '../../core/box.ts';
import type { Frame, Spot } from '../../shared/types.ts';
import { h } from '../app/dom.ts';
import { OPTION } from '../app/shortcuts.ts';
import { pictureIn, type Grip } from './cropframe.ts';
import type { Ground } from './surface.ts';

/** Line by line, as they lie around the frame. */
const GRIPS = { nw: [-1, -1], n: [0, -1], ne: [1, -1], w: [-1, 0], all: [0, 0], e: [1, 0], sw: [-1, 1], s: [0, 1], se: [1, 1] } as const satisfies Record<string, Grip>;
const HOW = `Giữ Shift để giữ nguyên tỉ lệ, giữ ${OPTION} để kéo đều từ giữa`;

export interface CropLayer {
  /** Covers the canvas. It is measured in px of the page: lines and handles are the same at every zoom. */
  el: HTMLElement;
  image: HTMLImageElement;
  /** Puts it all over the picture. `tile`: where that is drawn on the canvas, `size`: of its file. */
  lay(tile: Box, size: Size, frame: Frame): void;
  /** The point of the picture under a point of the window, in px of the file. */
  spotAt(point: { clientX: number; clientY: number }): Spot;
  /** What a press takes hold of. Null beside the frame. */
  gripAt(event: Event): Grip | null;
  /** The keyboard goes to the frame. `isTold`: with a ring that says so, for whoever comes with Tab. */
  focus(isTold?: boolean): void;
  isFocused(): boolean;
}

export function createCropLayer(ground: Ground): CropLayer {
  const image = h('img', { alt: '', draggable: 'false' });
  const hole = h('div');
  const paper = h('div', { class: 'crop-paper' }, image, hole);
  // Buttons: a finger that presses one does not move the canvas, see gestures.ts.
  const hands = Object.entries(GRIPS).map(([name, grip]) =>
    h('button', { type: 'button', tabindex: -1, 'aria-hidden': 'true', title: grip[0] && grip[1] ? HOW : undefined, dataset: { grip: name } }));
  const frame = h('div', { class: 'crop-frame', role: 'application', tabindex: 0, 'aria-label': 'Khung cắt, dời bằng phím mũi tên', 'aria-describedby': 'crop-size' },
    h('div', { class: 'crop-marks', 'aria-hidden': 'true' }, hands.map(() => h('i'))), h('div', { class: 'crop-hands' }, hands));
  const el = h('div', { class: 'crop', hidden: true }, paper, frame);
  ground.el.append(el);
  /** Where the picture itself lies on the page. */
  let own: Box = { x: 0, y: 0, w: 1, h: 1 };
  /** Px of the page for one of the file. */
  let scale = 1;

  const put = (one: HTMLElement, { x, y, w, h: high }: Box) => { Object.assign(one.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${high}px` }); };
  return {
    el, image,
    lay(tile, size, { left, top, right, bottom }) {
      const camera = ground.at();
      const ratio = devicePixelRatio || 1;
      const whole = (value: number) => Math.round(value * ratio) / ratio;
      const at = pictureIn(tile, size);
      // The canvas is drawn from a whole pixel of the screen on, see surface.ts.
      own = { x: whole(camera.x) + at.x * camera.scale, y: whole(camera.y) + at.y * camera.scale, w: at.w * camera.scale, h: at.h * camera.scale };
      scale = own.w / size.w;
      put(paper, own);
      // Only on whole pixels of the screen thin lines are sharp.
      const [x, y] = [whole(own.x + left * scale), whole(own.y + top * scale)];
      const inside = { x, y, w: whole(own.x + right * scale) - x, h: whole(own.y + bottom * scale) - y };
      put(frame, inside);
      put(hole, { ...inside, x: x - own.x, y: y - own.y });
    },
    spotAt(point) { const { x, y } = ground.point(point); return [(x - own.x) / scale, (y - own.y) / scale]; },
    gripAt({ target }) {
      const name = target instanceof HTMLElement ? target.dataset.grip : undefined;
      return GRIPS[name as keyof typeof GRIPS] ?? null;
    },
    focus(isTold = false) { frame.focus({ preventScroll: true, focusVisible: isTold }); },
    isFocused: () => frame === document.activeElement,
  };
}
