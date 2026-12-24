/** The tools that work with strokes: brush, stamp, eraser, bringing back what was lost. And the one that takes up a colour. */
import { OPTION } from '../app/shortcuts.ts';
import { brushes } from './brushes.ts';
import { rgbOf } from './colour.ts';
import { choice, colourField, hint, tick } from './controls.ts';
import { colourInk, eraseInk, restoreInk, stampInk, tintInk } from './ink.ts';
import type { Point } from './look.ts';
import { createPainters, drawCross, type Painter } from './painter.ts';
import { pickTool, takeColour } from './pick.ts';
import type { Studio, Tool } from './studio.ts';
import { usualLight } from './under.ts';

/** Colours of the crosses that show where the stamp takes from. */
const SOURCE = ['#ffffff', '#1477d4'] as const;

export function strokeTools(studio: Studio): Tool[] {
  const painter = createPainters(studio);
  const eraser: Painter = { name: 'eraser', label: 'Tẩy', key: 'E', icon: 'eraser', ink: () => eraseInk };
  return [...[brushTool(studio), stampTool(studio), eraser, restoreTool(studio)].map(painter), pickTool(studio)];
}

const LOCK = 'Khoá vùng trong suốt';
const lockTick = (brush: { isLocked: boolean }) => tick(LOCK, (isOn) => { brush.isLocked = isOn; });
const onLocked = ({ isLocked }: { isLocked: boolean }) => (isLocked ? `Chỗ này trong suốt. Bỏ dấu ở ${LOCK} thì tô lên được.` : null);

function brushTool(studio: Studio): Painter {
  const { brush } = brushes;
  const field = colourField(studio.paint);
  const light = tick('Chỉ đổi màu, giữ sáng tối', (isOn) => { brush.keepsLight = isOn; });
  const lock = lockTick(brush);
  return {
    name: 'brush', label: 'Cọ', key: 'B', icon: 'brush', first: [field.el], more: [light.el, lock.el],
    update() { field.set(studio.colour()); light.set(brush.keepsLight); lock.set(brush.isLocked); },
    ink({ picture, area }, at) {
      const colour = rgbOf(studio.colour());
      return brush.keepsLight ? tintInk(colour, usualLight(picture, area?.mask ?? null, at, brush.size / 2)) : colourInk(colour, brush.isLocked);
    },
    onEmpty: () => (brush.keepsLight ? 'Chỗ này trong suốt, không có màu để đổi.' : onLocked(brush)),
    take: (at) => takeColour(studio, at),
  };
}

function stampTool({ work, table, say }: Studio): Painter {
  const { stamp } = brushes;
  /** Where it takes from. */
  let from: Point | null = null;
  /** The stroke at work lies so far to the right and below of there. */
  let away: Point | null = null;
  /** So do all further ones, once the first has come to its end. */
  let kept: Point | null = null;
  const lock = lockTick(stamp);
  const todo = hint();
  /** How large the picture is. It grows and shrinks around its middle, and the place goes along. */
  let [wide, high] = [work.now().picture.width, work.now().picture.height];
  const update = () => {
    const { width, height } = work.now().picture;
    if (from && (width !== wide || height !== high)) {
      from = { x: from.x + (width - wide) / 2, y: from.y + (height - high) / 2 };
      table.redraw();
    }
    [wide, high] = [width, height];
    lock.set(stamp.isLocked);
    todo.set(from ? 'Tô để chép vân từ chỗ đã lấy' : `Giữ ${OPTION} bấm vào chỗ muốn chép vân, rồi tô`);
  };
  return {
    name: 'stamp', label: 'Đóng dấu', key: 'S', icon: 'stamp', more: [lock.el, todo.el], update,
    ink({ picture }, at) {
      away = kept ?? { x: Math.round(at.x - from!.x), y: Math.round(at.y - from!.y) };
      return stampInk(away.x, away.y, picture, stamp.isLocked);
    },
    done() { kept = away; },
    onEmpty: () => onLocked(stamp),
    mustTake: () => !from,
    take(at) {
      const { width, height } = work.now().picture;
      if (at.x < 0 || at.y < 0 || at.x >= width || at.y >= height) return null;
      // Whoever presses for the first time wants to paint: without a word the spot would be painted over with itself, and nothing would change.
      if (!from) say(`Đã lấy vân ở chỗ này. Giờ tô lên chỗ cần che. Muốn lấy chỗ khác thì giữ ${OPTION} rồi bấm.`);
      [from, kept] = [at, null];
      update();
      table.redraw();
      return null;
    },
    draw(g, px, now) {
      if (from) drawCross(g, from, px, SOURCE);
      if (now && away) drawCross(g, { x: now.x - away.x, y: now.y - away.y }, px, SOURCE);
    },
  };
}

function restoreTool({ work }: Studio): Painter {
  let from = 0;
  const list = choice('Lấy từ', (at) => { from = at; });
  return {
    name: 'restore', label: 'Khôi phục', key: 'Y', icon: 'restore', more: [list.el],
    update() {
      const { sources } = work.now();
      // Work that was brought back can know of fewer versions than there are now.
      if (!sources[from]) from = 0;
      list.set(sources.map(({ name }) => name), from);
    },
    ink: ({ sources }) => restoreInk(sources[from]!.picture),
  };
}
