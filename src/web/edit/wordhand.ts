/** The line of letters that is in hand. The tools that can take one share it: what is done to it, its colour, and the frame around it. */
import { arrowOf, carry } from './carry.ts';
import { frameOf, isBlank, isOnLine, turnAround } from './lettering.ts';
import type { Point, Words } from './look.ts';
import type { Hold, Studio } from './studio.ts';

export interface WordHand {
  /** As it is now, also while it has no letters: then it is not in the picture any more. */
  line(): Words | null;
  isAt(at: Point): boolean;
  /** Takes the uppermost line that lies there. False: there is none. */
  take(at: Point): boolean;
  letGo(): void;
  /** Puts new letters there and takes them. */
  add(at: Point): void;
  /** Changes with the same word that follow each other are one step. */
  change(patch: Partial<Words>, joins?: string): void;
  type(text: string): void;
  /** The keyboard has left its field: what is typed from now on is another step. */
  rest(): void;
  remove(): void;
  /** Goes along with a hand that was put on it at this point. */
  carry(from: Point): Hold;
  hears(event: KeyboardEvent): boolean;
  draw(g: CanvasRenderingContext2D, px: number): void;
  /** Hears when another line is in hand, or none. */
  listen(on: () => void): void;
}

/** Of a new line, as long as nobody has chosen another size: a part of the height of the picture. */
const SIZE = 1 / 11;
export const [LEAST, MOST] = [8, 200];
const FRAME = [['#ffffff', 3.5], ['#0a72d8', 1.5]] as const;

const hands = new WeakMap<Studio, WordHand>();
export function wordHand(studio: Studio): WordHand {
  const known = hands.get(studio);
  if (known) return known;
  const { work, table } = studio;
  /** `at`: its place among the others. `born`: the word of the step that put it there. */
  let held: { at: number; line: Words; born: string | null } | null = null;
  /** The lines as they were left here. */
  let mine = work.now().words;
  /** Without any the picture is again as it was opened, and there is nothing to save. */
  const none = mine.length ? [] : mine;
  /** The colour that the hand and the line have in common. */
  let shared = '';
  /** Counts how often something new begins: another line, another visit in the field, another drag. */
  let turns = 0;
  /** What a new line begins with, once somebody has chosen it. */
  let usual: Partial<Words> = {};
  const listeners: (() => void)[] = [];

  const tell = () => { for (const listen of listeners) listen(); table.redraw(); };
  /** The colour in hand goes with the line, and the line with the colour. */
  const paint = () => { if (held) { shared = held.line.colour; studio.paint(shared); } };
  /** Letters leave the pixels alone: work that goes on there can go on. */
  const step = (words: readonly Words[], joins?: string) => {
    const { piece, adjust } = work.now();
    mine = words.length ? words : none;
    work.step({ words: mine, piece, adjust }, joins);
  };
  /** Somebody else changed the letters: an undo, or the whole picture was turned. */
  const follow = () => {
    const { words } = work.now();
    if (words === mine) return;
    const line = held && !isBlank(held.line) && words.length === mine.length ? words[held.at] : undefined;
    mine = words;
    held = held && line ? { ...held, line } : null;
    paint();
    tell();
  };
  /** The line in hand as it shall be. Without letters it is not among the others until it has some again. */
  const put = (line: Words, joins?: string) => {
    if (!held) return;
    const others = isBlank(held.line) ? mine : mine.toSpliced(held.at, 1);
    held = { ...held, line };
    if (!isBlank(line)) step(others.toSpliced(held.at, 0, line), joins); else if (others !== mine) step(others, joins); else tell();
  };
  const hold = (at: number, line: Words, born: string | null = null) => { held = { at, line, born }; turns++; paint(); };
  const find = (at: Point): number => work.now().words.findLastIndex((line) => isOnLine(line, at));

  const it: WordHand = {
    line() { follow(); return held?.line ?? null; },
    isAt: (at) => find(at) >= 0,
    take(at) {
      follow();
      const n = find(at);
      if (n < 0) return false;
      if (held?.line !== mine[n]) { it.letGo(); hold(n, mine[n]!); tell(); }
      return true;
    },
    letGo() {
      if (!held) return;
      const { line, born } = held;
      held = null;
      // When it was only just put there it is as if nothing had been.
      if (isBlank(line) && born) work.drop(born);
      mine = work.now().words;
      tell();
    },
    add({ x, y }) {
      it.letGo();
      const size = Math.min(MOST, Math.max(LEAST, Math.round(work.now().picture.height * SIZE)));
      const line: Words = { text: '', x, y, size, outline: true, turn: 0, ...usual, colour: studio.colour() };
      hold(mine.length, line, `type ${turns + 1}`);
      put({ ...line, text: 'Chữ' }, held!.born!);
    },
    change(patch, joins) {
      follow();
      if (!held) return;
      const { size, outline } = { ...held.line, ...patch };
      if ('size' in patch || 'outline' in patch) usual = { size, outline };
      put({ ...held.line, ...patch }, joins);
    },
    type: (text) => it.change({ text }, `type ${turns}`),
    rest() { turns++; },
    remove() {
      follow();
      if (!held) return;
      const others = isBlank(held.line) ? mine : mine.toSpliced(held.at, 1);
      if (others === mine) { it.letGo(); return; }
      held = null;
      step(others);
      tell();
    },
    carry(from) {
      const { line, born } = held!;
      const word = born === `type ${turns}` ? born : `carry ${++turns}`;
      const back = () => { work.drop(word); follow(); };
      return carry(from, ({ x, y }) => { if (x || y || word === born) it.change({ x: line.x + x, y: line.y + y }, word); else back(); }, back);
    },
    hears(event) {
      const isRemoving = event.key === 'Delete' || event.key === 'Backspace';
      // Held down it removes the letters, not what comes after them too.
      if (event.repeat && isRemoving) return true;
      const line = it.line();
      const by = arrowOf(event);
      if (!line) return false;
      if (by) it.change({ x: line.x + by.x, y: line.y + by.y }, `nudge ${turns}`);
      else if (isRemoving) it.remove();
      else if (event.key === 'Escape') { it.letGo(); table.el.focus({ preventScroll: true }); } else return false;
      return true;
    },
    draw(g, px) {
      const line = it.line();
      if (!line) return;
      const { left, top, right, bottom } = frameOf(line);
      g.save();
      turnAround(g, line, line.turn);
      for (const [colour, wide] of FRAME) { g.strokeStyle = colour; g.lineWidth = wide * px; g.strokeRect(left, top, right - left, bottom - top); }
      g.restore();
    },
    listen(on) { listeners.push(on); },
  };
  studio.listen((what) => {
    if (what === 'look') follow();
    if (what === 'tool' && studio.tool() !== 'text' && studio.tool() !== 'move') it.letGo();
    if (what === 'colour' && held && studio.colour() !== shared) { shared = studio.colour(); it.change({ colour: shared }, `colour ${turns}`); }
  });
  hands.set(studio, it);
  return it;
}
