/** What the parts of the window for touching up know of each other: the work, the table, the tool and the colour in hand. */
import type { Frame, Id, Pixels } from '../../shared/types.ts';
import type { Desk } from '../app/desk.ts';
import type { IconName } from '../app/dom.ts';
import type { Point } from './look.ts';
import type { Work } from './work.ts';

export type ToolName = 'move' | 'lasso' | 'wand' | 'brush' | 'stamp' | 'eraser' | 'restore' | 'text' | 'pick';

/** A hand that holds something on the table, until it lets go. */
export interface Hold {
  move(at: Point, event: PointerEvent): void;
  /** Let go: now it is a step. */
  up(event: PointerEvent): void;
  /** As if it had never been pressed: Escape, or the browser took the pointer away. */
  cancel(): void;
}

export interface Tool {
  name: ToolName;
  /** As a person reads it. */
  label: string;
  /** Its letter. */
  key: string;
  icon: IconName;
  /** Its own settings, in the bar over the table while it is in hand. */
  bar: HTMLElement;
  /** How it looks over the table: a ring of so many px of the picture, or a cursor of the browser. */
  pointer(): { ring: number } | { cursor: string };
  /** A press on the table. Null: there is nothing to hold. */
  press(at: Point, event: PointerEvent): Hold | null;
  /** The look, the tool or the colour is another one. Also called while another tool is in hand. */
  update(): void;
  /** Hears every key while it is in hand, before the window does. True: that was for it. */
  hears?(event: KeyboardEvent): boolean;
  /** The pointer moves over the table and holds nothing. */
  hover?(at: Point | null, event: PointerEvent | null): void;
  /** Draws over the picture. `g` counts in px of the picture; `px`: so many of them are one px of the screen. */
  draw?(g: CanvasRenderingContext2D, px: number): void;
  /** Taken in hand, and put away: what was begun and not finished goes. */
  take?(): void;
  leave?(): void;
}

export interface Table {
  el: HTMLElement;
  /** Px of the screen for one px of the picture. */
  scale(): number;
  /** The whole picture, as large as there is room for. */
  fit(): void;
  /** 1 is its own size. Around a point of the window, otherwise around the middle of the table. */
  zoomTo(scale: number, around?: { clientX: number; clientY: number }): void;
  /** One step in (1) or out (-1). */
  zoomBy(steps: 1 | -1): void;
  /** Shows this picture while a hand is at work, until the next step. `part`: only there it differs from what was shown last. */
  show(picture: Pixels, part?: Frame): void;
  /** What lies over the picture is drawn anew with the next frame: the edge of the area, letters, what the tool in hand draws. */
  redraw(): void;
  /** While it is on, the edge of the area is not to be seen: with a line around them colours are hard to judge. */
  quiet(on: boolean): void;
}

/** The row of buttons for the area. It hears a key right behind the tool in hand, whichever that is. */
export interface Row { el: HTMLElement; update(): void; hears?(event: KeyboardEvent): boolean }

/** look: a step, undo or redo. live: another picture is shown while a hand is at work. */
export type News = 'look' | 'live' | 'tool' | 'colour' | 'scale';

export interface Studio {
  readonly desk: Desk;
  /** The picture that was opened. */
  readonly picture: Id;
  /** The person came to outline a part that shall be drawn anew: everything else can wait. */
  readonly isForArea: boolean;
  readonly work: Work;
  readonly table: Table;
  tool(): ToolName;
  use(name: ToolName): void;
  /** The colour in hand, as #rrggbb. */
  colour(): string;
  paint(colour: string): void;
  /** The picture as it is shown, also while a hand is at work. */
  shown(): Pixels;
  /** Hears of everything, at most once per frame for each kind. */
  listen(on: (what: News) => void): void;
  /** This picture came out of the window while it stays open: it is chosen on the canvas once the window closes. */
  made(picture: Id): void;
  /** Says something in the window, for a few seconds. */
  say(text: string): void;
  /** Says what went wrong. It stays until it is closed, or until something is saved. */
  fail(error: unknown): void;
  /** Closes the window at once, whatever was done in it. */
  close(): void;
}
