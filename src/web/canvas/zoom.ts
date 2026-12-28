/** What the zoom means for the frames: the things that keep their size on the screen, and the words there is room for. */
import { TILE } from '../../core/places.ts';

/** Px on the screen: beside frames smaller than FAR there are no words, in those smaller than TIGHT no buttons, and below those larger than NEAR there is room for a line. */
const [FAR, TIGHT, NEAR] = [56, 96, 134];

/** From here on there are words beside the frames. */
export const READABLE = FAR / TILE;

export interface Zoom {
  /** 1 / scale */
  inv(): number;
  isFar(): boolean;
  /** False when it is the same as before. */
  turn(scale: number): boolean;
  /** Nothing moves, so there is time to be exact. */
  rest(): void;
}

/**
 * --inv is 1 / scale, for what keeps its size, and --cut the same for where names end. A new value dresses every frame anew: with a whole
 * board in sight it waits until lines are a fifth too thin or too thick.
 */
export function createZoom(world: HTMLElement): Zoom {
  let scale = 0;
  const told = { inv: 0, cut: 0 };
  const isFar = () => scale * TILE < FAR;
  const tell = (name: 'inv' | 'cut', most: number) => {
    const inv = 1 / scale;
    if (inv === told[name] || Math.abs(Math.log(inv / told[name])) < most) return;
    told[name] = inv;
    world.style.setProperty(`--${name}`, String(inv));
  };
  return {
    isFar, inv: () => 1 / scale,
    turn(next) {
      if (next === scale) return false;
      scale = next;
      world.classList.toggle('far', isFar());
      world.classList.toggle('tight', scale * TILE < TIGHT);
      world.classList.toggle('near', scale * TILE > NEAR);
      tell('inv', isFar() ? 0.2 : 0);
      tell('cut', 0.1);
      return true;
    },
    rest() { tell('inv', 0); tell('cut', 0); },
  };
}
