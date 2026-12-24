/** The wand: a press chooses everything that looks like the place it was put on. */
import type { Pixels } from '../../shared/types.ts';
import { areaBar, choose, KEYS, wayOf } from './choosing.ts';
import { slider, tick } from './controls.ts';
import { isNothing, look, type How } from './flood.ts';
import type { Area, Mask, Seed } from './look.ts';
import type { Studio, Tool } from './studio.ts';

export function wandTool(studio: Studio): Tool {
  const { work, table } = studio;
  let how: How = { tolerance: 26, isNear: true };
  /** In which picture each area was looked for, and how. */
  const sights = new WeakMap<Area, How & { picture: Pixels }>();
  /** The area as it was when a hand took the slider: what gets lost on the way is there again when the hand goes back. */
  let held: Area | null = null;
  let frame = 0;

  const put = (picture: Pixels, seeds: readonly Seed[], before: Mask | null, joins?: string) => {
    const area = { mask: look(picture, seeds, before, how), seeds, before };
    sights.set(area, { ...how, picture });
    choose(studio, area, joins);
  };
  /** From every place once more, in the picture as it was then: the area may have another colour by now. */
  const again = (joins?: string) => {
    cancelAnimationFrame(frame);
    frame = 0;
    const from = held ?? work.now().area;
    const sight = from && sights.get(from);
    if (sight) put(sight.picture, from.seeds, from.before, joins);
  };
  const tolerance = slider({ label: 'Dung sai', min: 2, max: 90 }, (value) => {
    how = { ...how, tolerance: value };
    held ??= work.now().area;
    frame ||= requestAnimationFrame(() => again('wand'));
  }, () => { if (frame) again('wand'); held = null; });
  // The next key is meant for the picture again, unless the slider is moved with the keyboard.
  tolerance.input.addEventListener('pointerup', () => table.el.focus({ preventScroll: true }));
  const near = tick('Chỉ vùng liền nhau', (isNear) => { how = { ...how, isNear }; again(); });
  const bar = areaBar(studio, `Bấm vào một mảng màu. ${KEYS}`, [tolerance.el, near.el]);

  return {
    name: 'wand', label: 'Đũa thần', key: 'W', icon: 'wand', bar: bar.el, pointer: () => ({ cursor: 'crosshair' }),
    press(at, event) {
      const { picture, area } = work.now();
      const way = wayOf(event, area);
      const places = [{ ...at, way }];
      if (isNothing(picture, at)) studio.say('Chỗ này trong suốt, không có gì để chọn. Bấm vào chỗ có hình.');
      else if (!area || way === 'new') put(picture, places, null);
      else if (sights.get(area)?.picture === picture) put(picture, [...area.seeds, ...places], area.before);
      else put(picture, places, area.mask);
      return null;
    },
    update() {
      const { area } = work.now();
      const sight = area && sights.get(area);
      // An undo brings back how it was looked for as well.
      if (sight && !held && !frame) how = { tolerance: sight.tolerance, isNear: sight.isNear };
      tolerance.set(how.tolerance);
      near.set(how.isNear);
      bar.update();
    },
  };
}
