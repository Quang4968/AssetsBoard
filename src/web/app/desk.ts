/** What the parts of the page can ask of each other: canvas, box, cards and bars. Each puts itself in when it is mounted. */
import type { Arrangement, Ask, Id, Pixels, Spot, Store } from '../../shared/types.ts';
import { createActions } from './actions.ts';
import { createMenus, type Menus } from './menu.ts';

/** wide: cards stand beside the free canvas. narrow: they lie over it, one at a time. small: bars and the box shrink too. */
export type Room = 'wide' | 'narrow' | 'small';
const WIDE = 1100;
const SMALL = 760;

export interface CanvasView {
  /** Everything that lies there, whole in the free space, at most at its own size. */
  fit(): void;
  /** These pictures whole in the free space, as large as that allows but at most `most` times their size (1). */
  look(pictures: Id[], most?: number): void;
  /** Moves only as far as needed to show these pictures. */
  reveal(pictures: Id[]): void;
  zoomTo(scale: number): void;
  /** One step in (1) or out (-1), around the middle of the free space. */
  zoomBy(steps: 1 | -1): void;
  scale(): number;
  onScale(listen: (scale: number) => void): void;
  /** Puts the chosen pictures in order, or all of them when fewer than two are chosen. Without a kind: straightened, or the way the board is kept in order. */
  arrange(kind?: Arrangement): void;
  /**
   * New pictures were asked for: everything is put in order around them the way this board is kept, and these are shown with what they are drawn from. That stays
   * where it is on the screen when there is room for all of them. False when nothing may move here now: then somebody else has to show them.
   */
  makeRoom(made: Id[]): boolean;
  /** Puts everything back where the person had it before it was put in order by itself, or where it lay right before the last time, and leaves it there from now on. */
  putBack(isLast?: boolean): void;
  mayPutBack(): boolean;
  /** The point of the canvas in the middle of the free space. */
  middle(): Spot;
  /** The point of the canvas under a point of the window. */
  spotAt(point: { clientX: number; clientY: number }): Spot;
  /** The keyboard goes back to the canvas. */
  focus(): void;
}

/** The frame around the part of a picture that shall be cut out. While it is there, nothing else on the page listens to the keyboard. */
export interface CropView {
  start(picture: Id): void;
  isOn(): boolean;
  /** As if it had never begun. */
  leave(): void;
  /** Stands in place of the box at the bottom while the frame is there. */
  readonly bar: HTMLElement;
}

/** The box at the bottom that says what shall be drawn. */
export interface PromptView {
  isOpen(): boolean;
  /** It is open, or there are words in it that were not sent. The sentence of a batch is saved with the board. */
  isInUse(): boolean;
  /**
   * Opens it with the keyboard in the text. `text` takes the place of what stands there; pictures it names stand in it as `@[id]`. `how` it is about the chosen
   * pictures: one new picture out of all of them, only a part of the only one, see Ask.area, or something new that shall be like them. What is not said stays as it is.
   */
  open(text?: string, how?: { together?: boolean; area?: string | null; isNew?: boolean }): void;
  /** Opens it for the one chosen picture, of which only the outlined part shall be drawn anew. `file`: see Ask.area. */
  openFor(area: { picture: Id; file: string }): void;
  fold(): void;
  /** Opens it with the table of items: of these, or of those that have no picture yet. */
  many(items?: Id[]): void;
}

/** What a person does with pictures, items and requests, from wherever. Each says what came of it where that cannot be seen. */
export interface Actions {
  /** Settles on these pictures, or frees them when they all are settled. */
  settle(pictures: Id[]): void;
  /** Turns these pictures down, or takes them back when they all are. */
  turnDown(pictures: Id[]): void;
  /** Chooses these pictures and opens the box, to say what shall be different. */
  again(pictures: Id[]): void;
  /** Chooses these pictures and opens the box for a new item that shall be like them. */
  newLike(pictures: Id[]): void;
  /** Opens the table with the items of these pictures, for more versions. */
  more(pictures: Id[]): void;
  /** Puts the words this picture was asked for with into the box. */
  words(picture: Id): void;
  /** Makes these pictures reference pictures of the board's style. */
  asModel(pictures: Id[]): Promise<void>;
  /** Everything new on this board is drawn from this picture from now on. */
  asBase(picture: Id): Promise<void>;
  /** Brings back the files of these pictures that are missing, where that can be done, and says what came of it. */
  restore(pictures: Id[]): Promise<void>;
  /** Opens the window where this picture is touched up by hand. `ready`: with the lasso in hand, to outline the part that shall be drawn anew. */
  edit(picture: Id, ready?: 'area'): void;
  /** Cuts a part out of this picture, right on the canvas. */
  crop(picture: Id): void;
  /** Lays two pictures over each other: these two, or the only one and the picture it was drawn from. */
  compare(pictures: Id[]): void;
  /** Saves these pictures as files and says where. */
  savePngs(pictures: Id[]): Promise<void>;
  /** The same for a picture that is on no board, see Store.saveFile. It fails with a sentence. */
  saveFile(slug: string, name: string, picture: Pixels): Promise<void>;
  /** Gives these pictures to an item. Without `to` it asks which one. */
  give(pictures: Id[], to?: Id): void;
  /** All pictures that arrows tie to this one, itself among them. */
  family(picture: Id): Id[];
  /** Files a person brings, put down at a point of the canvas, or onto a picture: then they go to its item. */
  bring(files: File[], at: Spot, onto?: Id): Promise<void>;
  /** Makes the request and has ChatGPT draw it, or hands its line to the chat or the clipboard. False when nothing came of it; the person knows why. `stands`: the request is there. */
  ask(ask: Ask, stands?: (request: Id) => void): Promise<boolean>;
  /** The same for requests that are open: all of them at once. */
  askAgain(requests: Id[]): Promise<void>;
  /** Takes an item off the board. */
  remove(item: Id): void;
  /** Goes to an item: chooses its pictures and shows them, or opens its form while it has none. */
  show(item: Id): void;
}

export interface Desk {
  readonly store: Store;
  /** Holds the canvas, the bars and cards, every menu and window. */
  readonly root: HTMLElement;
  readonly menus: Menus;
  readonly act: Actions;
  canvas: CanvasView;
  prompt: PromptView;
  crop: CropView;
  room(): Room;
}

/** Somebody has something in hand that is in no file and would be gone with the page: words, a frame, or whatever is done in an open window. */
export const isInHand = ({ root, prompt, crop }: Desk): boolean => prompt.isInUse() || crop.isOn() || root.querySelector('dialog[open]') !== null;

export function createDesk(root: HTMLElement, store: Store): Desk {
  const absent = (part: string) => new Proxy({}, { get() { throw new Error(`the ${part} is not mounted yet`); } });
  let last: Room = 'wide';
  const desk: Desk = {
    store, root, menus: createMenus(root),
    canvas: absent('canvas') as CanvasView, prompt: absent('box') as PromptView, crop: absent('crop frame') as CropView,
    get act() { return act; },
    room() {
      const { clientWidth: width } = root;
      // The tab is hidden: as it was.
      if (width) last = width >= WIDE ? 'wide' : width >= SMALL ? 'narrow' : 'small';
      return last;
    },
  };
  const act = createActions(desk);
  return desk;
}
