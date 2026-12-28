/** Putting the pictures on the canvas in order, when the person says so and whenever some are asked for, and where the view goes with that. */
import { arrange } from '../../core/arrange.ts';
import { around, meets, type Box } from '../../core/box.ts';
import { framed, withPlaces, type Tile } from '../../core/places.ts';
import type { Arrangement, BoardFull, Id, Spot } from '../../shared/types.ts';
import type { CanvasView, Desk } from '../app/desk.ts';
import { fitted, hasRoom, NEWS, revealed, shownIn } from './camera.ts';
import type { Camera, Tiles } from './parts.ts';
import type { Ground } from './surface.ts';
import { READABLE } from './zoom.ts';

export interface Order extends Pick<CanvasView, 'arrange' | 'makeRoom' | 'putBack' | 'mayPutBack'> {
  /** The board as it is now. Returns what was shown when everything lay as it does again: an undo takes the view along, and so does a redo. */
  follow(open: BoardFull | null): Camera | null;
}
interface Known {
  /** Where everything lay on this board when it was put in order the last time. What lies elsewhere by now, the person has moved. */
  last: ReadonlyMap<Id, Spot> | null;
  /** Where it lay before that was ever done by itself, as the person had it, and right before the last time. */
  own: Record<Id, Spot> | null;
  prior: Record<Id, Spot> | null;
}
const NOTHING: Known = { last: null, own: null, prior: null };
/** One time that everything was put in order: where one of the pictures lay before and after it, what was shown then, and what is known on the other side of it. */
interface Turn { id: Id; at: [before: string, after: string]; seen: [before: Camera, after: Camera | null]; had: Known }
interface Parts {
  ground: Ground;
  tiles: Tiles;
  /** Goes to where the function says, and once more when the free space changes right after. */
  show(to: () => Camera | null): void;
  /** Shows the whole board. */
  fit(): void;
  /** Something is in the person's hand: nothing may move under it. */
  isHeld(): boolean;
}

export function createOrder({ store }: Desk, { ground, tiles, show, fit, isHeld }: Parts): Order {
  let slug: string | undefined;
  let known = NOTHING;
  let turns: Turn[] = [];
  let places: Record<Id, Spot> = {};

  const isAt = (at: ReadonlyMap<Id, Spot> | null, { id, x, y }: Tile) => !at?.has(id) || String(at.get(id)) === `${x},${y}`;
  /** What it offers has come to nothing. */
  const hush = (offer: 'putsBack' | 'staysPut') => { for (const one of store.get().notices) if (one[offer]) store.dismiss(one.id); };
  /** Another board is open. What a notice offers was meant for the one before. */
  const turned = (next: string | undefined) => {
    [slug, known, turns] = [next, NOTHING, []];
    hush('putsBack');
    hush('staysPut');
  };

  /** `fresh`: pictures that were just asked for, and then all of it is one step with that. False when everything lies like that already, or may not be changed. */
  const put = (way: Arrangement, list: Tile[], isAll: boolean, fresh?: ReadonlySet<Id>): boolean => {
    const { open } = store.get();
    const next = arrange(way, list.map((tile) => ({ ...framed(tile), isNew: fresh?.has(tile.id) ?? false })), isAll, fresh !== undefined);
    const moved = list.find((tile) => !isAt(next, tile));
    const camera = ground.aim();
    if (fresh) store.placeAround(Object.fromEntries(next)); else store.place(Object.fromEntries(next));
    if (!moved || store.get().open === open) return false;
    if (isAll) {
      turns.push({ id: moved.id, at: [`${moved.x},${moved.y}`, String(next.get(moved.id))], seen: [camera, null], had: known });
      known = { ...known, last: next };
    }
    return true;
  };

  return {
    arrange(next) {
      const all = tiles.list();
      const { view: { chosen }, project, open } = store.get();
      const mine = new Set(chosen);
      const some = all.filter(({ id }) => mine.has(id));
      const areSome = some.length > 1;
      const kept = open?.board.order ?? 'item';
      const way = next ?? (areSome ? 'tidy' : kept === 'own' ? 'item' : kept);
      const isMoved = put(way, areSome ? some : all, !areSome);
      if (areSome || !project?.writer) return;
      known = { ...known, own: null, prior: null };
      hush('putsBack');
      // The key puts it in order this once: whoever wants the board to stay as it is still does.
      if (next) store.setBoard({ order: next });
      fit();
      if (isMoved) store.notify('info', `Đã xếp lại ${all.length} ảnh.`, { undoes: true });
    },
    makeRoom(made) {
      const { open } = store.get();
      const way = open?.board.order ?? 'own';
      // Of a file that cannot be read nobody knows where the pictures lie.
      if (!open || way === 'own' || isHeld() || open.unreadable.includes(open.board.id)) return false;
      const before = tiles.list();
      const ours = new Set(made);
      const [old, fresh] = [before.filter(({ id }) => !ours.has(id)), before.filter(({ id }) => ours.has(id))];
      const [source] = fresh[0]?.from.flatMap((id) => tiles.tile(id) ?? []) ?? [];
      const camera = ground.aim();
      // Whoever has seen it happen on this board knows about it, as long as it takes nothing from where they have put it themselves.
      const { last, own } = known;
      const isNews = !last || !old.every((tile) => isAt(last, tile));
      // What they have moved since the last time lies where they want it. What has come since then has no place from before.
      const was = Object.fromEntries(old.flatMap((tile): [Id, Spot][] => {
        const at: Spot | undefined = own && isAt(last, tile) ? own[tile.id] : [tile.x, tile.y];
        return at ? [[tile.id, at]] : [];
      }));
      const isMoved = put(way, before, true, ours) && !old.every((tile) => isAt(known.last, tile));
      const tells = isMoved && isNews;

      const boxOf = (these: Tile[]): Box | null => { const ids = new Set(these.flatMap(({ id, from }) => [id, ...from])); return around(tiles.list().filter(({ id }) => ids.has(id))); };
      const now = source && tiles.tile(source.id);
      // What they are drawn from stays where it is on the screen, and everything else goes around it. From afar nobody could read a word beside them.
      const still = source && now && camera.scale >= READABLE && meets(source, shownIn(camera, ground.free()))
        ? { ...camera, x: camera.x + (source.x - now.x) * camera.scale, y: camera.y + (source.y - now.y) * camera.scale } : null;
      const [whole, first] = [boxOf(fresh), boxOf(fresh.filter(({ from }) => from.join() === fresh[0]!.from.join()))];
      show(() => {
        const free = ground.free();
        if (!whole || !first) return null;
        const box = fitted(whole, free).scale < READABLE ? first : whole;
        // So far down that nothing which is told lies over it.
        return revealed(still && hasRoom(box, still.scale, free) ? still : fitted(box, free), box, free, tells ? 2 * NEWS : NEWS);
      });
      if (isMoved) known = { ...known, own: was, prior: Object.fromEntries(old.map(({ id, x, y }) => [id, [x, y]])) };
      if (tells) store.notify('info', 'Đã tự xếp lại canvas để dễ nhìn ảnh đang tạo.', { putsBack: true });
      return true;
    },
    mayPutBack: () => known.own !== null,
    putBack(isLast = false) {
      const { open } = store.get();
      const lay = isLast ? known.prior : known.own;
      if (!open || !lay) return;
      const { order } = open.board;
      const all = tiles.list();
      const now = { ...open.layout.places };
      // What has come since then was never there: it gets a place beside what it is drawn from. What the person has moved since lies where they want it.
      for (const { id } of all) if (!lay[id]) delete now[id];
      const moved = Object.fromEntries(all.filter((tile) => !isAt(known.last, tile)).map(({ id, x, y }): [Id, Spot] => [id, [x, y]]));
      const next = withPlaces({ ...open, layout: { ...open.layout, places: { ...now, ...lay, ...moved } } }).layout.places;
      store.place(Object.fromEntries(all.map(({ id }) => [id, next[id]!])));
      known = NOTHING;
      hush('putsBack');
      // They have their own idea of this board.
      store.setBoard({ order: 'own' });
      store.notify('info', 'Ảnh đã về chỗ cũ. Từ giờ board này không tự xếp nữa.', order === 'own' ? {} : { staysPut: order });
    },
    follow(open) {
      const before = places;
      places = open?.layout.places ?? {};
      if (open?.slug !== slug) { turned(open?.slug); return null; }
      // The same picture may have gone the same way more than once: the last time counts.
      const turn = turns.findLast(({ id, at }) => { const side = at.indexOf(String(places[id])); return side >= 0 && String(before[id]) === at[1 - side]; });
      if (!turn) return null;
      const side = turn.at.indexOf(String(places[turn.id]));
      const camera = turn.seen[side] ?? null;
      // It was only now put in order.
      if (!camera) return null;
      turn.seen[1 - side] = ground.aim();
      [known, turn.had] = [turn.had, known];
      if (!side) hush('putsBack');
      return camera;
    },
  };
}
