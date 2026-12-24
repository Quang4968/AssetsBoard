/** The lasso: a line around something, drawn in one go or pressed point by point. */
import { areaBar, byHand, choose, KEYS, wayOf } from './choosing.ts';
import type { Point, Way } from './look.ts';
import { changed, isEmpty, joined, within } from './mask.ts';
import type { Studio, Tool } from './studio.ts';

/** In px of the screen: a hand that moves less has only pressed, and this near to the first point a press closes the line. */
const [STILL, NEAR] = [5, 9];
const GOES_ON = 'Bấm tiếp từng điểm. Bấm lại điểm đầu, bấm đúp hoặc Enter để khép vùng. Backspace bỏ điểm vừa đặt.';

export function lassoTool(studio: Studio): Tool {
  const { work, table } = studio;
  // The window opens with the lasso in hand only for somebody who wants a part drawn anew.
  const isForAi = studio.tool() === 'lasso';
  const bar = areaBar(studio, isForAi ? 'Khoanh chỗ cần sửa rồi bấm Nhờ AI vẽ lại vùng này' : `Kéo một vòng, hoặc bấm từng điểm. ${KEYS}`);
  /** What was put down so far: single points, and stretches drawn between them. */
  let parts: Point[][] = [];
  let way: Way = 'new';
  /** What the hand draws right now. */
  let stretch: Point[] = [];
  /** Where the next point would lie. */
  let ahead: Point | null = null;

  const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y) * table.scale();
  const isAtStart = (at: Point) => parts.flat().length > 2 && far(at, parts[0]![0]!) < NEAR;
  const show = () => { bar.tell(parts.length ? GOES_ON : null); table.redraw(); };
  const drop = () => { [parts, stretch, ahead] = [[], [], null]; show(); };
  const close = (line: Point[]) => {
    drop();
    const { area, picture } = work.now();
    const mask = within(line, picture);
    // A line around nothing leaves everything as it is.
    if (!isEmpty(mask)) choose(studio, byHand(area && way !== 'new' ? changed(area.mask, (old) => joined(old, mask, way), true) : mask));
  };
  table.el.addEventListener('dblclick', ({ target }) => {
    if (studio.tool() === 'lasso' && parts.length && !(target as Element).closest('button')) close(parts.flat());
  });

  return {
    name: 'lasso', label: 'Khoanh vùng', key: 'L', icon: 'lasso', bar: bar.el, update: bar.update, leave: drop,
    pointer: () => ({ cursor: 'crosshair' }),
    press(at, event) {
      if (!parts.length) way = wayOf(event, work.now().area);
      else if (isAtStart(at)) { close(parts.flat()); return null; }
      stretch = [at];
      table.redraw();
      return {
        move(to) { stretch.push(to); table.redraw(); },
        up() {
          const line = stretch.some((point) => far(point, at) > STILL) ? stretch : [at];
          if (line.length > 1 && !parts.length) { close(line); return; }
          [parts, stretch, ahead] = [[...parts, line], [], null];
          if (line.length > 1 && isAtStart(line.at(-1)!)) close(parts.flat()); else show();
        },
        cancel() { stretch = []; table.redraw(); },
      };
    },
    hover(at) { ahead = at; if (parts.length) table.redraw(); },
    hears({ key, metaKey, ctrlKey, shiftKey }) {
      if (!parts.length) return false;
      if (key === 'Escape') drop();
      else if (key === 'Enter') close(parts.flat());
      else if (key === 'Backspace' || ((metaKey || ctrlKey) && !shiftKey && key.toLowerCase() === 'z')) { parts = parts.slice(0, -1); show(); }
      else return false;
      return true;
    },
    draw(g, px) {
      const line = [...parts.flat(), ...stretch];
      if (!line.length) return;
      const path = new Path2D();
      for (const { x, y } of ahead && !stretch.length ? [...line, ahead] : line) path.lineTo(x, y);
      const [{ x, y }] = line as [Point];
      const start = new Path2D();
      // The place to come back to is larger when a press would close the line there.
      if (parts.length) start.arc(x, y, (ahead && isAtStart(ahead) ? 6 : 3.5) * px, 0, 7);
      g.lineJoin = 'round';
      for (const [colour, wide] of [['#0a63c2', 3], ['#ffffff', 1.4]] as const) {
        Object.assign(g, { strokeStyle: colour, lineWidth: wide * px });
        g.stroke(path);
        g.stroke(start);
      }
    },
  };
}
