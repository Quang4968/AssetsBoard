/** Taking a colour out of the picture: a tool of its own, and what the brush does while Option is down. */
import { h } from '../app/dom.ts';
import { OPTION } from '../app/shortcuts.ts';
import { hexOf } from './colour.ts';
import { colourField, hint } from './controls.ts';
import type { Point } from './look.ts';
import type { Hold, Studio, Tool, ToolName } from './studio.ts';
import { colourAt } from './under.ts';

/** The colour under the hand, as long as it is down. `done`: it lets go and has found one. */
export function takeColour(studio: Studio, at: Point, done?: () => void): Hold {
  const before = studio.colour();
  let isFound = false;
  const take = (point: Point) => {
    const colour = colourAt(studio.shown(), point);
    if (!colour) return;
    isFound = true;
    studio.paint(hexOf(colour));
  };
  take(at);
  return {
    move: take,
    up() { if (isFound) done?.(); else studio.say('Chỗ này không có màu để lấy.'); },
    cancel: () => studio.paint(before),
  };
}

export function pickTool(studio: Studio): Tool {
  /** What was in hand before this. */
  let before: ToolName = studio.tool();
  const field = colourField(studio.paint);
  return {
    name: 'pick', label: 'Hút màu', key: 'I', icon: 'drop', pointer: () => ({ cursor: 'crosshair' }),
    bar: h('div', { class: 'stroke-bar' }, field.el, hint(`Bấm vào ảnh để lấy màu. Đang cầm cọ thì giữ ${OPTION} là hút màu.`).el),
    press: (at) => takeColour(studio, at, () => { if (before === 'brush') studio.use('brush'); }),
    update() { if (studio.tool() !== 'pick') before = studio.tool(); field.set(studio.colour()); },
  };
}
