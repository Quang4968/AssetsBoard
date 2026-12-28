/** All pictures of the board: which of their frames are in the page, where they are, and the arrows between them. */
import { grown, holds, meets, type Box } from '../../core/box.ts';
import { PAD, TILE, type Tile } from '../../core/places.ts';
import type { AppState, Id, Spot } from '../../shared/types.ts';
import type { Desk } from '../app/desk.ts';
import { h } from '../app/dom.ts';
import { createArrows, linksOf } from './arrows.ts';
import { shownIn } from './camera.ts';
import { createMoves } from './moves.ts';
import type { Tiles } from './parts.ts';
import { watchPointer } from './pointer.ts';
import { saysTheSame, shownOf, type Shown } from './shown.ts';
import type { Ground } from './surface.ts';
import { makeTile, type TileView } from './tile.ts';
import { createZoom } from './zoom.ts';

export interface Layer extends Tiles {
  update(state: AppState): void;
  /** The surface was drawn in another place or size. */
  follow(): void;
  /** Where a picture is drawn now, also on its way to another place. */
  drawn(id: Id): Box | undefined;
}

/** Frames so many px of the screen beside the page are there before it gets to them: fewer from afar, where each px has more of them. */
const ahead = (scale: number): number => Math.max(160, Math.min(320, 480 * scale));
/** So many frames are added at once, so that no step takes long: ones that show, and ones that are only near. */
const [MOST, SPARE] = [120, 24];
/** Longest side of a small file. Shown larger than that, in px of the screen, a picture needs its whole one. */
const SMALL_FILE = 256;
/** ms between two looks at which pictures are seen closely, and at what is under the pointer. */
const PAUSE = 100;

/** A picture of the board, and its frame once the page has come near it. */
interface Entry extends Shown { view: TileView | null; isOn: boolean }

/** `moved`: hears when pictures were drawn, maybe elsewhere. */
export function createTiles(desk: Desk, ground: Ground, moved: () => void): Layer {
  const layer = h('div', { class: 'tiles' });
  const arrows = createArrows();
  const moves = createMoves();
  const lookUnderPointer = watchPointer(layer, (id) => {
    if (hovered) entries.get(hovered)?.view?.hover(false);
    hovered = id;
    if (id) entries.get(id)?.view?.hover(true);
  });
  const { world } = ground;
  const zoom = createZoom(world);
  world.append(arrows.el, layer);

  let seen: AppState | null = null;
  let list: Tile[] = [];
  let entries = new Map<Id, Entry>();
  let chosen = new Set<Id>();
  let hovered: Id | null = null;
  /** The part of the canvas whose frames are in the page. */
  let region: Box | null = null;
  let isFull = false;
  let isNew = true;
  let areArrowsDue = true;
  let [frame, loading] = [0, 0];

  const ask = () => { frame ||= requestAnimationFrame(draw); };
  const boxOf = ({ tile }: Entry): Box => { const [x, y] = moves.spotOf(tile); return { x, y, w: tile.w, h: tile.h }; };
  const lay = ({ tile, view }: Entry) => { const [x, y] = moves.spotOf(tile); view!.lie(tile.x, tile.y, x - tile.x, y - tile.y); };

  const draw = (now: number) => {
    frame = 0;
    for (const id of moves.step(now)) {
      const entry = entries.get(id);
      if (!entry) continue;
      areArrowsDue = true;
      if (entry.isOn) lay(entry); else if (region && meets(boxOf(entry), region)) isFull = false;
    }
    follow();
    moved();
    if (moves.isBusy()) ask();
  };

  const follow = () => {
    const camera = ground.at();
    const view = shownIn(camera, ground.page());
    const spare = ahead(camera.scale) / camera.scale;
    const next = grown(view, spare);
    if (!region || !holds(region, grown(view, spare / 4)) || region.w > 1.15 * next.w) {
      region = next;
      isFull = false;
      areArrowsDue = true;
    }
    if (zoom.turn(camera.scale)) areArrowsDue = true;
    if (!isFull) fill(region, view);
    if (areArrowsDue) drawArrows(region);
    loading ||= window.setTimeout(load, PAUSE);
  };

  /** One pass over all pictures, the last one first, so that the frames stand in the page in the order of the list. */
  const fill = (near: Box, view: Box) => {
    let [now, later] = [isNew ? Infinity : MOST, SPARE];
    let next: Element | null = null;
    isFull = true;
    isNew = false;
    for (let n = list.length - 1; n >= 0; n--) {
      const entry = entries.get(list[n]!.id)!;
      const box = boxOf(entry);
      if (!meets(box, near)) { take(entry); if (!entry.isOn) continue; }
      if (!entry.isOn) {
        if (meets(box, view) ? now-- <= 0 : later-- <= 0) { isFull = false; continue; }
        add(entry);
      }
      const { el } = entry.view!;
      if (el.nextElementSibling !== next || el.parentNode !== layer) layer.insertBefore(el, next);
      next = el;
    }
    if (!isFull) ask();
  };
  const add = (entry: Entry) => {
    entry.view ??= makeTile(desk, entry.tile.id);
    entry.isOn = true;
    entry.view.update(entry);
    entry.view.choose(chosen.has(entry.tile.id));
    lay(entry);
    entry.view.load('thumbs');
  };
  const take = (entry: Entry) => {
    // Somebody may be typing another name in it.
    if (!entry.isOn || entry.view!.el.contains(document.activeElement)) return;
    entry.view!.el.remove();
    entry.view!.rest();
    entry.isOn = false;
  };

  const drawArrows = (near: Box) => {
    areArrowsDue = false;
    const boxAt = (id: Id) => { const entry = entries.get(id); return entry ? boxOf(entry) : null; };
    arrows.draw(seen?.view.arrows === false ? [] : linksOf(list, boxAt, chosen, near, (id) => entries.get(id)?.isFirst ?? false), zoom.inv(), !zoom.isFar());
  };

  /** Whole pictures for what somebody looks at closely. They stay until they are shown much smaller, or are far away. */
  const load = () => {
    loading = 0;
    zoom.rest();
    lookUnderPointer();
    const camera = ground.at();
    const size = (TILE - 2 * PAD) * camera.scale * devicePixelRatio;
    const view = grown(shownIn(camera, ground.page()), ahead(camera.scale) / 2 / camera.scale);
    for (const entry of entries.values()) {
      if (!entry.isOn) continue;
      if (size > SMALL_FILE && meets(boxOf(entry), view)) entry.view!.load('images'); else if (size < SMALL_FILE / 1.5) entry.view!.load('thumbs');
    }
  };

  const clear = () => {
    for (const { view } of entries.values()) view?.rest();
    layer.replaceChildren();
    moves.clear();
    entries = new Map();
    [region, isNew, hovered] = [null, true, null];
  };

  /** The board is another one than before. `isDue`: the frame of this picture has more to say again than its own news. */
  const relist = ({ open, painter, view: { rejected } }: AppState, isDue: (id: Id) => boolean) => {
    const before = entries;
    const from = new Map<Id, Spot>();
    entries = new Map(shownOf(open, rejected, painter?.drawing).map((shown) => {
      const { tile } = shown;
      const old = before.get(tile.id);
      if (!old) return [tile.id, { ...shown, view: null, isOn: false }];
      // One that nobody has seen yet comes out of what it is drawn from, wherever there was room for it first.
      const begins = old.view ? old : tile.from.map((id) => before.get(id)).find((one) => one?.view);
      const spot = begins && moves.spotOf(begins.tile);
      if (spot && (spot[0] !== tile.x || spot[1] !== tile.y || moves.isGliding(tile.id))) from.set(tile.id, spot);
      const isSame = saysTheSame(old, shown) && !isDue(tile.id);
      Object.assign(old, shown);
      if (old.isOn && !isSame) old.view!.update(old);
      return [tile.id, old];
    }));
    list = [...entries.values()].map(({ tile }) => tile);
    for (const [id, { view }] of before) if (!entries.has(id)) { view?.el.remove(); view?.rest(); }
    moves.send(from, list);
    for (const entry of entries.values()) if (entry.isOn) lay(entry);
    isFull = false;
    areArrowsDue = true;
  };

  const choose = (ids: Id[]) => {
    const next = new Set(ids);
    for (const id of new Set([...chosen, ...next])) entries.get(id)?.view?.choose(next.has(id));
    chosen = next;
    areArrowsDue = true;
  };

  const update = (state: AppState) => {
    if (state === seen) return;
    const before = seen;
    seen = state;
    const { open, view, project } = state;
    if (open?.slug !== before?.open?.slug) clear();
    // Who may write says whether buttons work, and the board how the files of the chosen ones will be called.
    const [isOther, isNamed] = [project?.writer !== before?.project?.writer, open?.board !== before?.open?.board];
    // What ChatGPT is at work on is nothing to ask for again.
    const isAtWork = state.painter !== before?.painter && state.painter?.drawing.join() !== before?.painter?.drawing.join();
    if (open !== before?.open || view.rejected !== before?.view.rejected || isOther || isAtWork) {
      relist(state, (id) => isOther || (isNamed && (chosen.has(id) || id === hovered)));
    }
    if (view.chosen !== before?.view.chosen) choose(view.chosen);
    if (view.arrows !== before?.view.arrows) areArrowsDue = true;
    world.classList.toggle('nameless', !view.names);
    ask();
  };
  /** Others may ask before the store has told of its last change. */
  const fresh = () => update(desk.store.get());

  return {
    update, follow,
    list() { fresh(); return list; },
    tile(id) { fresh(); return entries.get(id)?.tile; },
    drawn(id) { const entry = entries.get(id); return entry && boxOf(entry); },
    carry(places) { moves.carry(places); ask(); },
  };
}
