/** The tool that moves things: the chosen part of the picture, letters, or the picture as a whole. */
import { h } from '../app/dom.ts';
import { OPTION } from '../app/shortcuts.ts';
import { arrowOf, carry } from './carry.ts';
import { button, hint, slider, type Range } from './controls.ts';
import { sourcesIn, turned } from './lean.ts';
import { laid, lift, widened } from './lift.ts';
import type { Piece, Point, Tilt } from './look.ts';
import type { Hold, Studio, Tool } from './studio.ts';
import type { Pose } from './warp.ts';
import { wordBar } from './wordbar.ts';
import { wordHand } from './wordhand.ts';

/** So many lines help to see what is upright and level, from side to side of a picture that leans. */
const LINES = 12;

export function moveTool(studio: Studio): Tool {
  const { work, table } = studio;
  const hand = wordHand(studio);
  const letters = wordBar(studio, hand);
  const toTable = () => table.el.focus({ preventScroll: true });
  /** Counts what is one step: a drag, or as long as the mouse has a slider. */
  let turns = 0;
  let isOverWords = false;
  let isCopying = false;

  // ---------------------------------------------------------------- the chosen part

  /** What was lifted already, or the chosen part, lifted now. */
  const taken = (isCopy = false): Piece | null => {
    const look = work.now();
    const piece = look.piece && isCopy ? { ...look.piece, ground: look.picture, isCopy } : look.piece ?? lift(look, isCopy);
    if (!piece) studio.say('Trong vùng này không có gì để dời.');
    return piece;
  };
  const change = (patch: (piece: Piece) => Partial<Piece>, joins?: string) => {
    const piece = taken();
    if (piece) work.step(laid({ ...piece, ...patch(piece) }), joins);
  };
  /** When the hand lets go, and in the same step. Before that the picture stays as large as it is: the hand counts from its corner. */
  const makeRoom = (joins: string) => { const next = widened(work.now()); if (next) work.step(next, joins); };
  const flip = (patch: (piece: Piece) => Partial<Piece>) => {
    const word = `flip ${++turns}`;
    change(patch, word);
    makeRoom(word);
  };
  const drag = (from: Point, isCopy: boolean): Hold | null => {
    const piece = taken(isCopy);
    if (!piece) return null;
    const word = `drag ${++turns}`;
    const back = () => work.drop(word);
    const hold = carry(from, ({ x, y }) => { if (x || y) work.step(laid({ ...piece, dx: piece.dx + x, dy: piece.dy + y }), word); else back(); }, back);
    return { ...hold, up: () => makeRoom(word) };
  };

  // ---------------------------------------------------------------- the whole picture

  const all = (from: Tilt['from'], pose: Partial<Pose>): Tilt['from'] => {
    const next = turned(from, pose);
    return { ...next, sources: sourcesIn(from, pose, next.picture) };
  };
  const lean = (degrees: number) => {
    const { picture, words, sources, area, tilt } = work.now();
    const from = tilt?.from ?? { picture, words, sources, area };
    work.step({ ...(degrees ? all(from, { turn: degrees }) : from), tilt: { from, degrees } }, `lean ${turns}`);
  };
  const turnAll = (pose: Partial<Pose>) => work.step(all(work.now(), pose));

  // ---------------------------------------------------------------- the bar

  /** A slider whose number brings it back to where it changes nothing. */
  const range = (about: Range, still: number, on: (value: number) => void, done = () => {}) => {
    let isByMouse = false;
    const control = slider(about, on, () => { done(); if (isByMouse) toTable(); isByMouse = false; });
    control.input.addEventListener('pointerdown', () => { turns++; isByMouse = true; });
    const number = control.el.querySelector('output')!;
    number.title = `Bấm đúp để về ${still}${about.unit}`;
    number.addEventListener('click', (event) => {
      event.preventDefault();
      if (control.input.valueAsNumber === still || (event.detail < 2 && !event.shiftKey)) return;
      turns++;
      on(still);
      done();
    });
    return control;
  };
  /** One for the part. It gets its room when the slider is let go. */
  const partRange = (about: Range, still: number, patch: (value: number) => Partial<Piece>) => {
    const word = () => `${about.label} ${turns}`;
    return range(about, still, (value) => change(() => patch(value), word()), () => makeRoom(word()));
  };
  const scaleRange = partRange({ label: 'Phóng', min: 20, max: 250, unit: '%' }, 100, (value) => ({ scale: value / 100 }));
  const turnRange = partRange({ label: 'Xoay', min: -180, max: 180, unit: '°' }, 0, (value) => ({ turn: value }));
  const leanRange = range({ label: 'Nghiêng', min: -45, max: 45, unit: '°' }, 0, lean);
  const forPart = h('div', { class: 'tool-set' }, scaleRange.el, turnRange.el,
    button('Lật ngang', () => flip(({ isFlippedX }) => ({ isFlippedX: !isFlippedX }))),
    button('Lật dọc', () => flip(({ isFlippedY }) => ({ isFlippedY: !isFlippedY }))),
    hint(`Kéo để dời, giữ ${OPTION} để chép`).el);
  const forAll = h('div', { class: 'tool-set' }, leanRange.el, button('Xoay 90°', () => turnAll({ turn: 90 })),
    button('Lật ngang', () => turnAll({ isFlippedX: true })), button('Lật dọc', () => turnAll({ isFlippedY: true })));

  const update = () => {
    const { area, piece, tilt } = work.now();
    const isWords = hand.line() !== null;
    letters.el.hidden = !isWords;
    forPart.hidden = isWords || !area;
    forAll.hidden = isWords || Boolean(area);
    letters.update();
    scaleRange.set(Math.round((piece?.scale ?? 1) * 100));
    turnRange.set(piece?.turn ?? 0);
    leanRange.set(tilt?.degrees ?? 0);
  };
  hand.listen(update);
  table.el.addEventListener('dblclick', ({ target }) => {
    if (studio.tool() === 'move' && hand.line() && !(target as Element).closest('button')) letters.write();
  });

  return {
    name: 'move', label: 'Di chuyển', key: 'V', icon: 'cursor', bar: h('div', { class: 'tool-set' }, letters.el, forPart, forAll), update,
    pointer: () => ({ cursor: isOverWords ? 'move' : !work.now().area ? 'default' : isCopying ? 'copy' : 'move' }),
    hover(at, event) { isOverWords = at !== null && hand.isAt(at); isCopying = event?.altKey ?? false; },
    press(at, event) {
      if (hand.take(at)) return hand.carry(at);
      const wasBusy = hand.line() !== null;
      hand.letGo();
      if (work.now().area) return drag(at, event.altKey);
      if (!wasBusy) studio.say('Chưa có vùng nào để dời. Khoanh vùng (L) trước rồi kéo.');
      return null;
    },
    hears(event) {
      if (hand.hears(event)) return true;
      const by = arrowOf(event);
      if (!by || !work.now().area) return false;
      change(({ dx, dy }) => ({ dx: dx + by.x, dy: dy + by.y }), 'nudge');
      makeRoom('nudge');
      return true;
    },
    draw(g, px) {
      hand.draw(g, px);
      const { tilt, picture: { width, height } } = work.now();
      if (!tilt?.degrees) return;
      const gap = Math.max(width, height) / LINES;
      const path = new Path2D();
      for (let x = (width / 2) % gap; x < width; x += gap) { path.moveTo(x, 0); path.lineTo(x, height); }
      for (let y = (height / 2) % gap; y < height; y += gap) { path.moveTo(0, y); path.lineTo(width, y); }
      for (const [colour, wide] of [['#0000002e', 2.5], ['#ffffff66', 1]] as const) { g.strokeStyle = colour; g.lineWidth = wide * px; g.stroke(path); }
    },
  };
}
