/** Moves and zooms the canvas with wheel, trackpad, fingers, middle button and space bar, the way Figma does. */
import { h, isWindowOpen, isWriting } from '../app/dom.ts';
import { zoomed, type Point } from './camera.ts';
import type { Camera } from './parts.ts';
import type { Ground } from './surface.ts';

/** Px a press may wander before it is a drag. */
const SLACK = 4;
/** A step of a wheel or a pinch makes the canvas at most about a fifth larger or smaller. */
const STEP = 0.2;

interface Hold {
  id: number;
  last: Point;
  moving: boolean;
  /** With space or the middle button: it moves from the first px, and nothing else happens. */
  tool: boolean;
}

/** `tapped`: a finger touched the empty ground and went again. Returns whether the canvas is held, see `Surface.isHeld`. */
export function listenToGestures(ground: Ground, tapped: () => void): () => boolean {
  const { el } = ground;
  // Lies over the canvas while it is held, so that nothing on it reacts.
  const shield = h('div', { class: 'canvas-shield', hidden: true });
  el.append(shield);
  let space = false;
  let used = false;
  let hold: Hold | null = null;
  /** A pointer that is down for something else. */
  let other: number | null = null;
  const fingers = new Map<number, Point>();

  const cover = () => { shield.hidden = !space && !hold?.moving; shield.classList.toggle('moving', Boolean(hold?.moving)); };
  const move = (dx: number, dy: number, from: Camera = ground.at()) => ground.go({ ...from, x: from.x + dx, y: from.y + dy });
  const zoom = (by: number, at: Point): Camera => zoomed(ground.at(), ground.at().scale * by, at);

  el.addEventListener('wheel', (event) => {
    event.preventDefault();
    const unit = [1, 16, ground.page().h][event.deltaMode] ?? 1;
    const [dx, dy] = [event.deltaX * unit, event.deltaY * unit];
    if (event.ctrlKey || event.metaKey) {
      // A trackpad pinch arrives as small steps with ctrl; a notch of a mouse wheel is one large step.
      const speed = event.ctrlKey ? 0.01 : 0.005;
      ground.go(zoom(Math.exp(-Math.max(-STEP, Math.min(STEP, dy * speed))), ground.point(event)));
    } else if (event.shiftKey && !dx) ground.pan(-dy, 0);
    else ground.pan(-dx, -dy);
  }, { passive: false });

  el.addEventListener('pointerdown', (event) => {
    const isTouch = event.pointerType === 'touch';
    // What the person presses on stands still from then on.
    ground.stay();
    if (isTouch) {
      fingers.set(event.pointerId, ground.point(event));
      if (fingers.size > 1) { hold = null; cover(); return; }
    }
    const tool = event.button === 1 || (event.button === 0 && space);
    const on = (what: string) => event.target instanceof Element && event.target.closest(what) !== null;
    if (hold) return;
    if (!tool && !(isTouch && !on('.tile, button, input'))) { if (event.button === 0) other = event.pointerId; return; }
    hold = { id: event.pointerId, last: ground.point(event), moving: false, tool };
    if (tool) take();
  });
  // Keeps the keyboard where it is, and stops the scroll mark of the middle button on Windows.
  el.addEventListener('mousedown', (event) => { if (hold?.tool) event.preventDefault(); });

  const take = () => {
    if (!hold) return;
    hold.moving = used = true;
    el.setPointerCapture(hold.id);
    cover();
  };

  window.addEventListener('pointermove', (event) => {
    const now = ground.point(event);
    const before = fingers.get(event.pointerId);
    if (before) {
      const second = [...fingers].find(([id]) => id !== event.pointerId)?.[1];
      fingers.set(event.pointerId, now);
      if (second) { spread(before, now, second); return; }
    }
    if (hold?.id !== event.pointerId) return;
    if (!hold.moving && Math.hypot(now.x - hold.last.x, now.y - hold.last.y) < SLACK) return;
    if (!hold.moving) take();
    move(now.x - hold.last.x, now.y - hold.last.y);
    hold.last = now;
  });

  /** One of two fingers moved: the canvas follows both. */
  const spread = (before: Point, now: Point, second: Point) => {
    const middle = (point: Point) => ({ x: (point.x + second.x) / 2, y: (point.y + second.y) / 2 });
    const wide = (point: Point) => Math.max(1, Math.hypot(point.x - second.x, point.y - second.y));
    const [from, to] = [middle(before), middle(now)];
    move(to.x - from.x, to.y - from.y, zoom(wide(now) / wide(before), from));
  };

  const release = (event: PointerEvent) => {
    fingers.delete(event.pointerId);
    if (other === event.pointerId) other = null;
    if (hold?.id !== event.pointerId) return;
    const isTap = !hold.tool && !hold.moving && event.type === 'pointerup';
    hold = null;
    cover();
    if (isTap) tapped();
  };
  for (const name of ['pointerup', 'pointercancel'] as const) window.addEventListener(name, release);

  window.addEventListener('keydown', (event) => {
    if (event.key !== ' ' || event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey) return;
    if (isWriting(event.target) || isWindowOpen() || el.inert) return;
    // A button that has the keyboard is still pressed with space, unless the canvas was moved in between.
    if (!(event.target instanceof Element && event.target.closest('button, input, summary'))) event.preventDefault();
    if (space || other !== null) return;
    space = true;
    used = false;
    cover();
  });
  window.addEventListener('keyup', (event) => {
    if (event.key !== ' ' || !space) return;
    if (used) event.preventDefault();
    space = false;
    cover();
  });
  window.addEventListener('blur', () => { space = false; hold = null; other = null; fingers.clear(); cover(); });

  return () => space || hold !== null || fingers.size > 1;
}
