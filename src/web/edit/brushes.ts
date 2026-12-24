/** How each tool that paints is set, the keys that change it, and its sliders. It stays as it is while the page is open, also for the next picture. */
import { slider } from './controls.ts';
import type { Brush } from './stroke.ts';

/** What is see-through can stay as it is. */
interface Locked extends Brush { isLocked: boolean }
/** Only the colour can change: light and shade stay. */
interface Keeping extends Locked { keepsLight: boolean }

export const brushes: { brush: Keeping; stamp: Locked; eraser: Brush; restore: Brush } = {
  brush: { size: 22, hard: 60, strength: 100, isLocked: true, keepsLight: false },
  stamp: { size: 30, hard: 40, strength: 100, isLocked: true },
  eraser: { size: 24, hard: 80, strength: 100 },
  restore: { size: 34, hard: 50, strength: 100 },
};

const LARGEST = 200;
/** One press of a key makes a brush so much larger. */
const GROWS = 1.15;

/** Changes the brush as a key says: [ and ] its size, { and } how hard it is, digits its strength. False: the key says nothing about it. */
export function tune(brush: Brush, key: string): boolean {
  if (key === ']') brush.size = Math.min(LARGEST, Math.max(brush.size + 1, Math.round(brush.size * GROWS)));
  else if (key === '[') brush.size = Math.max(1, Math.min(brush.size - 1, Math.round(brush.size / GROWS)));
  else if (key === '}') brush.hard = Math.min(100, brush.hard + 10);
  else if (key === '{') brush.hard = Math.max(0, brush.hard - 10);
  else if (/^\d$/.test(key)) brush.strength = Number(key) * 10 || 100;
  else return false;
  return true;
}

/** The sliders that all of them have. */
export function brushSliders(brush: Brush): { all: HTMLElement[]; update(): void } {
  const size = slider({ label: 'Cỡ', min: 1, max: LARGEST }, (value) => { brush.size = value; });
  const hard = slider({ label: 'Độ cứng', min: 0, max: 100, unit: '%' }, (value) => { brush.hard = value; });
  const strength = slider({ label: 'Độ phủ', min: 5, max: 100, unit: '%' }, (value) => { brush.strength = value; });
  size.el.title = 'Phím [ và ]';
  hard.el.title = 'Phím { và }';
  strength.el.title = 'Phím 1 đến 9, phím 0 là 100%';
  return {
    all: [size.el, hard.el, strength.el],
    update() { size.set(brush.size); hard.set(brush.hard); strength.set(brush.strength); },
  };
}
