/** What the parts of the canvas share: the surface that moves, and the tiles on it. */
import type { Tile } from '../../core/places.ts';
import type { Id, Spot } from '../../shared/types.ts';

/** x and y: where the corner [0, 0] of the canvas is, in px of the page. */
export interface Camera { x: number; y: number; scale: number }

export interface Surface {
  /** `.canvas`, fills the page and takes the keyboard. */
  el: HTMLElement;
  /** `.world`, moves and grows with the camera. Whatever is put in it is measured in px of the canvas. */
  world: HTMLElement;
  at(): Camera;
  /** `fly`: glides there, for a way the person did not go by hand. */
  go(camera: Camera, fly?: boolean): void;
  /** The point of the canvas under a point of the window. */
  spotAt(point: { clientX: number; clientY: number }): Spot;
  /** The hand that moves the canvas is at work, or the space bar is held for it: nothing else may react to the pointer. */
  isHeld(): boolean;
}

export interface Tiles {
  /** What is shown now: also what is out of sight, but nothing that is hidden. */
  list(): Tile[];
  tile(id: Id): Tile | undefined;
  /** While pictures are carried they are drawn at these places, with their arrows. The store is not told. Null: where the store has them. */
  carry(places: Record<Id, Spot> | null): void;
}
