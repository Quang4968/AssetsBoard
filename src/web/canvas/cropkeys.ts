/** The keys while a part is cut out of a picture. Nothing else on the page hears them then, see keys.ts. */
import type { Spot } from '../../shared/types.ts';
import type { Desk } from '../app/desk.ts';
import { isWindowOpen, isWriting } from '../app/dom.ts';
import type { CropBar } from './cropbar.ts';
import type { CropLayer } from './croplayer.ts';

type Act = () => void;
interface Parts {
  layer: CropLayer;
  bar: CropBar;
  isOn(): boolean;
  /** A hand is at the frame. */
  isHeld(): boolean;
  move(by: Spot): void;
  leave(): void;
  cut(): void;
}

/** A step with an arrow in px of the file, and one with Shift. */
const [NEAR, FAR] = [1, 10];
const ARROWS: Record<string, Spot> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

export function listenToCropKeys(desk: Desk, { layer, bar, isOn, isHeld, move, leave, cut }: Parts): void {
  /** The digit is found by its place, as in keys.ts. */
  const zoom = ({ key, code }: KeyboardEvent): Act | undefined =>
    (code === 'Digit0' ? () => desk.canvas.zoomTo(1) : '+='.includes(key) ? () => desk.canvas.zoomBy(1) : '-_'.includes(key) ? () => desk.canvas.zoomBy(-1) : undefined);
  /** What a key does right now. Undefined: nothing, it is the browser's. */
  function meant(event: KeyboardEvent): Act | undefined {
    const { key, target, shiftKey, altKey, metaKey, ctrlKey } = event;
    const isIn = (where: string) => target instanceof Element && target.closest(where) !== null;
    if (key === 'Escape') return isWriting(target) ? () => layer.focus() : leave;
    if (altKey) return undefined;
    if (metaKey || ctrlKey) return isWriting(target) ? undefined : zoom(event);
    // The bar comes right after the frame, although much of the page stands between them.
    if (key === 'Tab' && !shiftKey && layer.isFocused()) return () => bar.first.focus();
    if (key === 'Tab' && shiftKey && target === bar.first) return () => layer.focus(true);
    const isFree = target === document.body || isIn('.canvas');
    if (key === 'Enter') return isFree ? cut : undefined;
    const by = ARROWS[key];
    if (!by || !(isFree || isIn('.crop-bar'))) return undefined;
    const step = shiftKey ? FAR : NEAR;
    return () => { if (!isHeld()) move([by[0] * step, by[1] * step]); };
  }

  // A press on one of the bars leaves the keyboard with the frame, so that Enter cuts after it.
  desk.root.addEventListener('mousedown', (event) => {
    if (isOn() && event.target instanceof Element && event.target.closest('.bar, .crop-bar')) event.preventDefault();
  });
  window.addEventListener('keydown', (event) => {
    if (!isOn() || event.defaultPrevented || event.isComposing || event.key === 'Process' || isWindowOpen() || desk.menus.isOpen()) return;
    const run = meant(event);
    if (!run) return;
    event.preventDefault();
    // Held down an arrow and the zoom go on, everything else happens once.
    if (!event.repeat || event.key in ARROWS || event.metaKey || event.ctrlKey) run();
  });
}
