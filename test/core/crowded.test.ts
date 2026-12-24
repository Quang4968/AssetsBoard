/**
 * Two people ask for pictures before they share their work, so both find the same free room: afterwards every picture can be seen, and
 * what a hand has laid somewhere stays.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { covered, type Box } from '../../src/core/box.ts';
import { mergeBoard } from '../../src/core/merge.ts';
import { tilesOf, withPlaces } from '../../src/core/places.ts';
import { byNumber } from '../../src/core/request.ts';
import type { BoardFull, Id, Request, Spot } from '../../src/shared/types.ts';
import { board, chance, item, request, shot, variant } from './sample.ts';

const at = (hour: number) => `2026-12-23T${String(hour).padStart(2, '0')}:00:00.000Z`;
/** A request for so many pictures of each of these items. */
const asks = (id: Id, items: Id[], pictures: number, hour: number, from: Id | null = null): Request => {
  const each = items.flatMap((one) => Array.from({ length: pictures }, () => one));
  const shots = each.map((one, n) => shot(`${id}-s${String(n + 1).padStart(2, '0')}`, [one], 'waiting', { from }));
  return { ...request(id, shots), createdAt: at(hour) };
};
const plus = (full: BoardFull, ...requests: Request[]) => withPlaces({ ...full, requests: [...full.requests, ...requests] });
const lay = (full: BoardFull, places: Record<Id, Spot>): BoardFull => ({ ...full, layout: { ...full.layout, places: { ...full.layout.places, ...places } } });
const start = () => withPlaces(board([item('a', { variants: [variant('v1')] }), ...['b', 'c', 'd', 'e'].map((id) => item(id))]));

/** The files after both have shared their work, as they are read on the machine that made `own`: requests and places of either. */
function shared(own: BoardFull, other: BoardFull): BoardFull {
  const requests = [...new Map([...own.requests, ...other.requests].map((one) => [one.id, one])).values()].sort(byNumber);
  const elsewhere = requests.map(({ id }) => id).filter((id) => !id.endsWith(own.board.name));
  return structuredClone({ ...own, requests, elsewhere, layout: { ...own.layout, places: { ...own.layout.places, ...other.layout.places } } });
}
/** The board on the machine of this person: its requests end with the name. */
const of = (name: string, full: BoardFull): BoardFull => ({ ...full, board: { ...full.board, name } });
/** What the page shows that was open meanwhile, and one that opens the board afterwards. */
const hears = (own: BoardFull, other: BoardFull) => withPlaces(mergeBoard(own, own, shared(own, other)));
const opens = (files: BoardFull) => withPlaces(mergeBoard(files, files, files));
const placesOf = ({ layout }: BoardFull) => layout.places;
const tilesBy = (full: BoardFull, id: Id) => tilesOf(full).filter(({ coming }) => coming?.request.id === id);
/** Pairs of frames that cover each other by more than a corner. */
const hidden = (full: BoardFull) => {
  const all: (Box & { id: Id })[] = tilesOf(full);
  return all.flatMap((a, n) => all.slice(n + 1).filter((b) => covered(a, b) > 0.25).map((b) => `${a.id} ${b.id}`));
};

test('the later pictures make way, whoever hears of the others, and also when the board is opened afterwards', () => {
  const base = start();
  const an = of('an', plus(base, asks('R001an', ['b', 'c'], 2, 9)));
  const binh = of('binh', plus(base, asks('R001binh', ['d'], 4, 10)));
  assert.ok(hidden(shared(an, binh)).length > 2, 'they lie on each other in the files');
  const seen = [hears(an, binh), hears(binh, an), opens(shared(an, binh)), opens(shared(binh, an))];
  for (const one of seen) {
    assert.deepEqual([hidden(one), placesOf(one)], [[], placesOf(seen[0]!)]);
    for (const { id, x, y } of tilesBy(an, 'R001an')) assert.deepEqual(placesOf(one)[id], [x, y], 'the ones asked for first stay');
  }
  // It is saved like that: nothing moves a second time.
  const [files] = seen as [BoardFull];
  assert.deepEqual([placesOf(opens(files)), placesOf(withPlaces(mergeBoard(files, files, structuredClone(files))))], [placesOf(files), placesOf(files)]);
});

test('also those that come with a higher number, as long as nobody can have known of the others', () => {
  const base = start();
  const an = of('an', plus(base, asks('R001an', ['b'], 1, 9), asks('R002an', ['c'], 3, 11)));
  const binh = of('binh', plus(base, asks('R001binh', ['d'], 2, 10), asks('R002binh', ['e'], 2, 12)));
  const [here, there] = [hears(an, binh), hears(binh, an)];
  assert.deepEqual([hidden(here), placesOf(here)], [[], placesOf(there)]);
});

test('whoever knew the others laid the own pictures on them: they stay there, on both machines', () => {
  const an = of('an', plus(start(), asks('R001an', ['b'], 2, 9)));
  const [first] = tilesBy(an, 'R001an');
  const later = plus(an, asks('R002binh', ['c'], 1, 10));
  const [own] = tilesBy(later, 'R002binh');
  const binh = of('binh', lay(later, { [own!.id]: [first!.x + 30, first!.y + 40] }));
  for (const one of [hears(an, binh), hears(binh, an), opens(shared(an, binh)), opens(shared(binh, an))]) assert.deepEqual(placesOf(one), placesOf(binh));
});

test('what one person laid on each other stays, whatever comes from the other machine', () => {
  const an = plus(start(), asks('R001an', ['b'], 1, 9), asks('R002an', ['c'], 1, 10));
  const [[one], [two]] = [tilesBy(an, 'R001an'), tilesBy(an, 'R002an')];
  const spot: Spot = [one!.x + 20, one!.y + 20];
  const laid = of('an', lay(an, { [two!.id]: spot }));
  const binh = of('binh', plus(start(), asks('R001binh', ['d'], 2, 11)));
  for (const next of [hears(laid, binh), hears(binh, laid), opens(shared(laid, binh))]) {
    assert.deepEqual([placesOf(next)[one!.id], placesOf(next)[two!.id]], [[one!.x, one!.y], spot]);
    assert.deepEqual(hidden(next), [`${one!.id} ${two!.id}`]);
  }
});

test('a corner of a frame may be covered, and what was turned down is in nobody\'s way', () => {
  const an = plus(start(), asks('R001an', ['b'], 1, 9));
  const [first] = tilesBy(an, 'R001an');
  const far = (by: number) => {
    const binh = plus(start(), asks('R001binh', ['c'], 1, 10));
    const [own] = tilesBy(binh, 'R001binh');
    const spot: Spot = [first!.x + by, first!.y + by];
    const next = hears(of('an', an), of('binh', lay(binh, { [own!.id]: spot })));
    return String(placesOf(next)[own!.id]) === String(spot);
  };
  // 84 px of 168 on either side are a quarter.
  assert.deepEqual([far(83), far(84), far(200)], [false, true, true]);

  const came = (full: BoardFull, id: Id, state: 'new' | 'rejected'): BoardFull => {
    const { id: picture, item: row } = tilesBy(full, id)[0]!;
    return { ...full, items: full.items.map((one) => (one === row ? { ...one, variants: [variant(picture, { requestId: id, state })] } : one)) };
  };
  const [an1, an2] = (['rejected', 'new'] as const).map((state) => of('an', came(an, 'R001an', state)));
  const later = plus(start(), asks('R001binh', ['c'], 1, 10));
  const [own] = tilesBy(later, 'R001binh');
  const spot: Spot = [first!.x + 30, first!.y];
  const stays = (one: BoardFull) => String(placesOf(hears(one, of('binh', lay(later, { [own!.id]: spot }))))[own!.id]) === String(spot);
  assert.deepEqual([stays(an1!), stays(an2!)], [true, false]);
});

test('whatever two people ask for at the same time: both machines end with the same places, and nothing lies on anything', () => {
  const random = chance(41);
  let moved = 0;
  for (let round = 0; round < 300; round++) {
    const base = start();
    const some = (name: string, hour: number) => {
      let full = base;
      for (let n = 1; n <= 1 + random(3); n++) {
        const items = ['b', 'c', 'd', 'e'].filter(() => random(2));
        const [on, from] = random(3) ? [items.length ? items : ['e'], null] : [['a'], 'v1'];
        full = plus(full, asks(`R00${n}${name}`, on, 1 + random(4), hour + 2 * n, from));
      }
      return of(name, full);
    };
    const [an, binh] = [some('an', 1), some('binh', random(6))];
    const [here, there] = [hears(an, binh), hears(binh, an)];
    assert.deepEqual(placesOf(here), placesOf(there), `round ${round}`);
    assert.deepEqual(hidden(here), [], `round ${round}`);
    // Saved, shared and read again it stays.
    assert.deepEqual([placesOf(opens(structuredClone(here))), placesOf(withPlaces(mergeBoard(here, here, shared(here, there))))], [placesOf(here), placesOf(here)]);
    moved += Object.keys(placesOf(here)).filter((id) => String(placesOf(here)[id]) !== String(placesOf(shared(an, binh))[id])).length;
  }
  assert.ok(moved > 500, `${moved}`);
});
