/** The canvas: puts its parts together, and shows what others ask it to show. */
import { arrange, type Arrangement, type Frame } from '../../core/arrange.ts';
import { around, meets, type Box } from '../../core/box.ts';
import type { AppState, Id } from '../../shared/types.ts';
import type { CanvasView, Desk } from '../app/desk.ts';
import { recall, remember } from '../app/prefs.ts';
import { centred, DROP, fitted, NEWS, nextStep, revealed, shownIn, zoomed } from './camera.ts';
import { listenToClicks } from './clicks.ts';
import { createCrop } from './crop.ts';
import { listenToDrops } from './drops.ts';
import { listenToGestures } from './gestures.ts';
import { listenToHands } from './hands.ts';
import { createHint } from './hint.ts';
import { listenToKeys } from './keys.ts';
import type { Camera, Surface, Tiles } from './parts.ts';
import { createSurface, type Ground } from './surface.ts';
import { createTiles } from './tiles.ts';

/** ms in which a card or the box may still open or close because of what was asked for. */
const SETTLING = 600;
/** ms the canvas has to be still before what it shows is remembered. */
const STILL = 400;

export function mountCanvas(desk: Desk): void {
  const { store, root } = desk;
  const listeners: ((scale: number) => void)[] = [];
  /** What was shown last. When other parts of the page become free right after, it is shown anew in there; the whole board always. */
  let last: { show(): void; began: number; until: number } | null = null;
  let kind: Arrangement = 'item';
  let told = 0;
  let slug: string | undefined;
  let resting = 0;
  /** A card came or went while the box was open. */
  let isDue = false;

  const ground = createSurface(root, {
    drawn() {
      tiles.follow();
      crop.follow();
      const { scale } = ground.aim();
      if (scale !== told) { told = scale; for (const listen of listeners) listen(scale); }
      clearTimeout(resting);
      resting = window.setTimeout(keepView, STILL);
    },
    room(isBox) {
      const now = performance.now();
      if (!last || now >= last.until) { last = null; return; }
      const isAnswer = now < last.began + SETTLING;
      // Whoever has the box open wants to type, not to see every picture shrink. What a card has changed meanwhile is made up for when it folds.
      if (desk.prompt.isOpen() && !isAnswer) { isDue ||= !isBox; return; }
      if (isBox && !isAnswer && !isDue) return;
      isDue = false;
      last.show();
    },
  });
  const { el } = ground;
  const tiles = createTiles(desk, ground, () => crop.follow());
  const crop = createCrop(desk, ground, tiles);
  const hint = createHint(desk);
  el.append(hint.el);

  /** What the person does by hand stays as it is. */
  const byHand: Ground = { ...ground, go(camera, fly) { last = null; ground.go(camera, fly); } };
  const isHeld = listenToGestures(byHand, () => { if (!crop.isOn()) store.setView({ chosen: [] }); });
  /** While a part is cut out of a picture, presses are for the frame alone. */
  const surface: Surface = { ...byHand, isHeld: () => isHeld() || crop.isOn() };
  const carried: Tiles = { ...tiles, carry(places) { last = null; tiles.carry(places); } };

  const show = (to: () => Camera | null, fly = true, lasts = SETTLING) => {
    const now = performance.now();
    const go = (flies: boolean) => { const next = to(); if (next) ground.go(next, flies); };
    // A board that has been open for a while has been looked at: it glides.
    last = { show: () => go(fly || performance.now() > now + SETTLING), began: now, until: now + lasts };
    go(fly);
  };
  const boxOf = (ids: Id[]): Box | null => { const some = new Set(ids); return around(tiles.list().filter(({ id }) => some.has(id))); };
  const whole = (): Camera => fitted(around(tiles.list()) ?? { x: 0, y: 0, w: 1, h: 1 }, ground.free(), 1, DROP);
  const middle = () => { const { x, y, w, h } = ground.free(); return { x: x + w / 2, y: y + h / 2 }; };

  /** Each board is found again as it was left, by the point in the middle of the page: the window may have another size by then, and bars and cards come and go. */
  const viewOf = (board: string) => `view ${store.get().project?.root} ${board}`;
  /** One that nobody has moved since it was opened is still where it was found. */
  const keepView = () => {
    clearTimeout(resting);
    if (!slug || last?.until === Infinity) return;
    const { x, y, w, h } = shownIn(ground.aim(), ground.page());
    remember(viewOf(slug), [x + w / 2, y + h / 2, ground.aim().scale].map((one) => one.toFixed(3)).join(' '));
  };
  /** Whole when it was never moved, or nothing would be seen in it: the pictures may lie elsewhere by now. */
  const lastView = (board: string): () => Camera => {
    const [x = NaN, y = NaN, scale = NaN] = (recall(viewOf(board)) ?? '').split(' ').map(Number);
    return () => {
      const camera = centred([x, y], scale, ground.page());
      const seen = shownIn(camera, ground.page());
      return tiles.list().some((tile) => meets(tile, seen)) ? camera : whole();
    };
  };

  const view: CanvasView = {
    // As when a board is opened: until the person moves the view, all of it stays in sight beside a card that opens.
    fit() { if (slug) remember(viewOf(slug), ''); show(whole, true, Infinity); },
    look: (pictures, most = 1) => show(() => { const box = boxOf(pictures); return box && fitted(box, ground.free(), most); }),
    reveal: (pictures) => show(() => { const box = boxOf(pictures); return box && revealed(ground.aim(), box, ground.free(), NEWS); }),
    zoomTo: (scale) => show(() => zoomed(ground.aim(), scale, middle())),
    zoomBy: (steps) => view.zoomTo(nextStep(ground.aim().scale, steps)),
    scale: () => ground.aim().scale,
    onScale(listen) { listeners.push(listen); },
    arrange(next) {
      const all = tiles.list();
      const { view: { chosen }, project } = store.get();
      const mine = new Set(chosen);
      const some = all.filter(({ id }) => mine.has(id));
      const areSome = some.length > 1;
      const way = next ?? (areSome ? 'tidy' : kind);
      const frames = (areSome ? some : all).map(({ id, row, version, from, x, y, w, h }): Frame => ({ id, group: row, version, from: from[0] ?? null, x, y, w, h }));
      const before = store.get().open;
      store.place(Object.fromEntries(arrange(way, frames, !areSome && way !== 'tidy')));
      if (areSome || !project?.writer) return;
      kind = way;
      view.fit();
      if (store.get().open !== before) store.notify('info', `Đã xếp lại ${frames.length} ảnh.`, { undoes: true });
    },
    arranged: () => kind,
    middle() { const { x, y } = middle(); const { x: left, y: top, scale } = ground.aim(); return [(x - left) / scale, (y - top) / scale]; },
    spotAt: ground.spotAt,
    focus: () => el.focus({ preventScroll: true }),
  };
  desk.canvas = view;
  desk.crop = crop;
  listenToClicks(desk, surface, tiles);
  listenToHands(desk, surface, carried);
  listenToKeys(desk);
  listenToDrops(desk, el);

  const update = (state: AppState) => {
    const { open, view: { backdrop, dots, chosen } } = state;
    tiles.update(state);
    const isEmpty = !tiles.list().length;
    el.inert = !open;
    el.dataset.backdrop = backdrop;
    el.role = isEmpty ? 'group' : 'listbox';
    el.ariaMultiSelectable = isEmpty ? null : 'true';
    el.ariaLabel = open ? `Canvas của board ${open.board.name}` : 'Canvas';
    const at = chosen.at(-1);
    if (at) el.setAttribute('aria-activedescendant', `tile-${at}`); else el.removeAttribute('aria-activedescendant');
    ground.showDots(dots);
    hint.update(state, isEmpty);
    if (open?.slug === slug) return;
    keepView();
    slug = open?.slug;
    if (open) show(lastView(open.slug), false, Infinity);
  };
  store.subscribe(update);
  update(store.get());
}
