/** What all tools that paint have in common: a stroke under the hand, Shift for straight ones, Option to take something, the ring, and their keys. */
import { h, type IconName } from '../app/dom.ts';
import { brushes, brushSliders, tune } from './brushes.ts';
import type { Ink } from './ink.ts';
import type { Look, Point } from './look.ts';
import { createRuler, startStroke, type Brush } from './stroke.ts';
import type { Hold, Studio, Tool } from './studio.ts';

/** So many px of the screen a hand with Shift goes until it is clear which way it means. */
const SLACK = 4;
/** What is left of a brush when a pen hardly touches. */
const LIGHTEST = 0.3;

/** A cross that is seen on every picture. */
export function drawCross(g: CanvasRenderingContext2D, { x, y }: Point, px: number, [under, line]: readonly [under: string, line: string]): void {
  const far = 7 * px;
  g.beginPath();
  for (const [dx, dy] of [[1, 0], [0, 1]] as const) { g.moveTo(x - dx * far, y - dy * far); g.lineTo(x + dx * far, y + dy * far); }
  for (const [colour, wide] of [[under, 3], [line, 1.4]] as const) { g.strokeStyle = colour; g.lineWidth = wide * px; g.stroke(); }
}

export interface Painter {
  name: keyof typeof brushes;
  label: string;
  key: string;
  icon: IconName;
  /** What stands in its bar before and behind the sliders. */
  first?: HTMLElement[];
  more?: HTMLElement[];
  update?(): void;
  /** What its strokes make of the pixels. `at`: where the hand came down. */
  ink(look: Look, at: Point): Ink;
  /** The stroke has come to its end and was not given up. */
  done?(): void;
  /** What to say when it only went over empty ground. */
  onEmpty?(): string | null;
  /** What a press with Option takes. Without this Option changes nothing. */
  take?(at: Point): Hold | null;
  /** The next press takes something, with Option or not. */
  mustTake?(): boolean;
  /** Draws over the picture. `brush`: where it is just now, while it paints. */
  draw?(g: CanvasRenderingContext2D, px: number, brush: Point | null): void;
}

export function createPainters({ work, table, say }: Studio): (own: Painter) => Tool {
  /** Where the last stroke ended. With Shift the next one comes from there in a straight line. */
  let last: Point | null = null;
  /** The brush at work. With Shift it is not where the pointer is. */
  let painting: Point | null = null;
  /** What a hand holds. */
  let held: 'stroke' | 'taking' | null = null;
  let isOption = false;
  const option = (isDown: boolean) => { if (isDown !== isOption) { isOption = isDown; table.redraw(); } };

  function stroke({ name, ink, done, onEmpty }: Painter, at: Point, event: PointerEvent): Hold {
    const look = work.now();
    const { picture, area } = look;
    const line = startStroke(picture, brushes[name], ink(look, at), area?.mask ?? null);
    const ruler = createRuler(SLACK / table.scale());
    let frame = 0;
    const show = () => { frame = 0; const part = line.paint(); if (part) table.show(line.picture, part); };
    const go = (point: Point, { pointerType, pressure, shiftKey }: PointerEvent, isRuled = shiftKey) => {
      const next = ruler(point, isRuled);
      if (!next) return;
      painting = next;
      line.to(next, pointerType === 'pen' ? LIGHTEST + (1 - LIGHTEST) * pressure : 1);
      // A fast mouse tells of many points in one frame: they are painted at once.
      frame ||= requestAnimationFrame(show);
    };
    const end = () => { cancelAnimationFrame(frame); painting = null; };
    const back = () => { const part = line.frame(); if (part) table.show(picture, part); };
    if (event.shiftKey && last) go(last, event, false);
    go(at, event, false);
    return {
      move: (to, by) => go(to, by),
      up() {
        last = painting;
        end();
        show();
        done?.();
        const came = line.outcome();
        if (came === 'changed') { work.step({ picture: line.picture }); return; }
        back();
        const why = came === 'outside' ? 'Chỉ sửa được trong vùng đang chọn. Bấm Bỏ chọn để sửa chỗ khác.' : came === 'empty' ? onEmpty?.() : null;
        if (why) say(why);
      },
      cancel() { end(); back(); },
    };
  }

  return function painter(own) {
    const { name, label, key, icon, first = [], more = [], update, take, mustTake, draw } = own;
    const brush: Brush = brushes[name];
    const sliders = brushSliders(brush);
    const isTaking = () => (held ? held === 'taking' : take !== undefined && (isOption || mustTake?.() === true));
    const letGo = (how: () => void) => { held = null; how(); table.redraw(); };
    return {
      name, label, key, icon, bar: h('div', { class: 'stroke-bar' }, first, sliders.all, more),
      pointer: () => (isTaking() ? { cursor: 'crosshair' } : { ring: brush.size }),
      press(at, event) {
        option(event.altKey);
        const kind = isTaking() ? 'taking' : 'stroke';
        const hold = kind === 'taking' ? take!(at) : stroke(own, at, event);
        held = hold && kind;
        return hold && {
          move(to, by) { hold.move(to, by); table.redraw(); },
          up: (by) => letGo(() => hold.up(by)), cancel: () => letGo(hold.cancel),
        };
      },
      hover(_, event) { if (event) option(event.altKey); },
      hears(event) {
        // Nothing else happens to the picture as long as a hand is on it.
        if (held) return true;
        if (event.key === 'Alt') {
          if (!isOption) addEventListener('keyup', () => option(false), { once: true });
          option(true);
          return true;
        }
        if (event.metaKey || event.ctrlKey || !tune(brush, event.key)) return false;
        sliders.update();
        table.redraw();
        return true;
      },
      draw(g, px) { draw?.(g, px, painting); },
      update() { sliders.update(); update?.(); },
    };
  };
}
