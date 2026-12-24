/** Versions that people make by hand: where they lie, and what happens when somebody else asked for pictures of the same one meanwhile. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apply, bringVersion } from '../../src/core/board.ts';
import { covered, meets } from '../../src/core/box.ts';
import { joinItem, mergeBoard } from '../../src/core/merge.ts';
import { isAsFound, tilesOf, withPlaces, type Tile } from '../../src/core/places.ts';
import { byNumber, makeRequest } from '../../src/core/request.ts';
import type { Ask, BoardFull, Id, Spot } from '../../src/shared/types.ts';
import { board, chance, item, picked, variant } from './sample.ts';

const at = (minute: number) => `2026-12-23T09:${String(minute).padStart(2, '0')}:00.000Z`;
/** The board with a version of this picture that a person made, `width` x `height` px. */
const touched = (full: BoardFull, from: Id, id: Id, minute = 0, [width, height] = [400, 300], instead = false) =>
  withPlaces(apply(full, bringVersion(full, from, variant(id, { parent: from, width, height, createdAt: at(minute) }), instead)!));
/** The same with pictures that were asked for. The letters of the request tell who did. */
function asked(full: BoardFull, ask: Ask, who: string, minute = 0): BoardFull {
  const made = makeRequest(full, ask, null, at(minute));
  const id = made.id.slice(0, 4) + who;
  const shots = made.shots.map((shot) => ({ ...shot, file: shot.file.replace(made.id, id) }));
  return withPlaces({ ...full, requests: [...full.requests, { ...made, id, shots }] });
}
const tile = (full: BoardFull, id: Id) => tilesOf(full).find((one) => one.id === id)!;
const spot = (full: BoardFull, id: Id) => full.layout.places[id];
const lay = (full: BoardFull, places: Record<Id, Spot>): BoardFull => ({ ...full, layout: { ...full.layout, places: { ...full.layout.places, ...places } } });
const again = (picture: Id, versions = 1): Ask => ({ kind: 'again', pictures: [picture], wish: 'nơ <màu>', together: false, values: { màu: ['đỏ', 'vàng'] }, versions });

/** The files after both have shared their work, as they are read on the machine of the first one. */
function shared(own: BoardFull, other: BoardFull): BoardFull {
  const requests = [...new Map([...own.requests, ...other.requests].map((one) => [one.id, one])).values()].sort(byNumber);
  const items = own.items.map((one) => joinItem(one, other.items.find(({ id }) => id === one.id)!));
  const elsewhere = requests.map(({ id }) => id).filter((id) => !id.endsWith(own.board.name));
  return structuredClone({ ...own, items, requests, elsewhere, layout: { ...own.layout, places: { ...own.layout.places, ...other.layout.places } } });
}
const of = (name: string, full: BoardFull): BoardFull => ({ ...full, board: { ...full.board, name } });
/** What a page shows that was open meanwhile, and one that opens the board afterwards. */
const hears = (own: BoardFull, other: BoardFull) => withPlaces(mergeBoard(own, own, shared(own, other)));
const opens = (files: BoardFull) => withPlaces(mergeBoard(files, files, files));
/** Pairs of frames that cover each other by more than a corner. */
const hidden = (full: BoardFull) => {
  const all: Tile[] = tilesOf(full);
  return all.flatMap((a, n) => all.slice(n + 1).filter((b) => covered(a, b) > 0.25).map((b) => `${a.id} ${b.id}`));
};
const start = () => withPlaces(board([item('a', { variants: [picked('v1')] }), item('b', { variants: [variant('w1')] })], { variants: 1 }));

test('versions made by hand lie beside their picture, each where it can be seen, and an arrow comes from it', () => {
  let full = start();
  const source = tile(full, 'v1');
  for (const [n, size] of ([[400, 300], [900, 100], [100, 900], [400, 400]] as [number, number][]).entries()) full = touched(full, 'v1', `n${n}`, n, size, n === 1);
  const made = tilesOf(full).filter(({ id }) => id.startsWith('n'));
  assert.deepEqual(made.map(({ from, version }) => [from, version]), [[['v1'], 2], [['v1'], 3], [['v1'], 4], [['v1'], 5]]);
  assert.ok(made.every((one) => one.x > source.x + source.w && Math.hypot(one.x - source.x, one.y - source.y) < 900), 'to the right, and near');
  const all = tilesOf(full);
  assert.deepEqual(all.flatMap((a, n) => all.slice(n + 1).filter((b) => meets(a, b))), []);
  const chain = touched(full, 'n0', 'm');
  assert.ok(tile(chain, 'm').x > tile(chain, 'n0').x && !hidden(chain).length, 'a version of a version stands behind that one');
  const given = { ...full, items: full.items.map((one) => (one.id === 'a' ? { ...one, variants: one.variants.filter(({ id }) => id !== 'n0') } : { ...one, variants: [...one.variants, variant('n0', { parent: 'v1' })] })) };
  assert.deepEqual(tile(given, 'n0').from, ['v1'], 'also after it was given to another item');
});

test('one asks for two colours of a picture while the other one works on it by hand: the later one makes way', () => {
  const [an, binh] = [of('an', asked(start(), again('v1'), 'an', 1)), of('binh', touched(start(), 'v1', 'tay', 2, [400, 380]))];
  const [red, yellow] = tilesOf(an).filter(({ coming }) => coming).map(({ id }) => id) as [Id, Id];
  assert.deepEqual(hidden(shared(an, binh)), [`tay ${red}`], 'they lie on each other in the files');
  const seen = [hears(an, binh), hears(binh, an), opens(shared(an, binh)), opens(shared(binh, an))];
  for (const one of seen) {
    assert.deepEqual([hidden(one), one.layout.places], [[], seen[0]!.layout.places]);
    assert.deepEqual([spot(one, red), spot(one, yellow)], [spot(an, red), spot(an, yellow)], 'what was asked for first stays in line');
    assert.deepEqual(tile(one, 'tay').from, ['v1']);
  }
  const early = hears(an, of('binh', touched(start(), 'v1', 'tay', 0, [400, 380])));
  assert.deepEqual([hidden(early), spot(early, 'tay')], [[], spot(binh, 'tay')], 'this time the one made by hand was the first');
  assert.deepEqual(opens(structuredClone(early)).layout, early.layout, 'saved like that, nothing moves a second time');
});

test('what a person laid on others stays there, whoever made them', () => {
  const full = asked(touched(start(), 'v1', 'tay', 1), again('v1'), 'an', 2);
  const [first] = tilesOf(full).filter(({ coming }) => coming) as [Tile];
  const hand = tile(full, 'tay');
  const laid = lay(full, { tay: [first.x + 30, first.y + 40] });
  const other = lay(full, { [first.id]: [hand.x + 25, hand.y - 30] });
  for (const one of [laid, other]) {
    assert.equal(hidden(one).length, 1);
    assert.deepEqual([opens(one).layout, hears(of('an', one), of('binh', asked(one, { kind: 'items', items: ['b'] }, 'binh', 3))).layout.places[first.id]], [one.layout, spot(one, first.id)]);
  }
  const tiles = (one: BoardFull) => new Map(tilesOf(one).map((each) => [each.id, each]));
  const found = (one: BoardFull) => tilesOf(one).filter((each) => isAsFound(one, tiles(one), each)).map(({ id }) => id.replace(/-1-\w+$/, ''));
  assert.deepEqual([found(full), found(laid), found(other)], [['tay', 'R001an-s01', 'R001an-s02'], ['R001an-s01', 'R001an-s02'], ['tay', 'R001an-s02']]);
});

test('whoever works alone finds everything as it was laid, also a picture with its versions on top of others', () => {
  const random = chance(52);
  let laid = 0;
  for (let round = 0; round < 200; round++) {
    let full = start();
    for (let n = 0; n < 3; n++) full = random(2) ? touched(full, ['v1', 'w1'][random(2)]!, `n${n}`, n) : asked(full, again(['v1', 'w1'][random(2)]!), 'an', n);
    const family = tilesOf(full).filter(({ item: { id } }) => id === 'a');
    const [dx, dy] = [random(300) - 150, 150 + random(150)];
    const next = lay(full, Object.fromEntries(family.map(({ id, x, y }): [Id, Spot] => [id, [x + dx, y + dy]])));
    // Another window, or the same page that reads its files again.
    for (const one of [opens(structuredClone(next)), withPlaces(mergeBoard(next, next, structuredClone(next)))]) assert.deepEqual(one.layout, next.layout, `round ${round}`);
    laid += hidden(next).length;
  }
  assert.ok(laid > 100, `${laid}`);
});

test('whatever two people make and ask for at the same time: both see the same, and nothing lies on anything', () => {
  const random = chance(51);
  const any = <T>(list: T[]): T => list[random(list.length)]!;
  let blind = 0;
  for (let round = 0; round < 400; round++) {
    const size = (): [number, number] => [100 + random(900), 100 + random(900)];
    const rows = ['a', 'b', 'c'].map((id) => item(id, { variants: Array.from({ length: 1 + random(3) }, (_, n) => { const [width, height] = size(); return variant(`${id}${n}`, { width, height }); }) }));
    const base = withPlaces(board(rows, { variants: 1 }));
    const work = (who: string, from: number) => {
      let full = base;
      for (let n = 0; n <= random(3); n++) {
        const ids = full.items.flatMap(({ variants }) => variants.map(({ id }) => id));
        const minute = from + random(20);
        full = random(2) ? touched(full, any(ids), `${who}${n}`, minute, size(), Boolean(random(2)))
          : asked(full, random(3) ? again(any(ids), 1 + random(2)) : { kind: 'items', items: [any(['a', 'b', 'c'])], versions: 1 + random(3) }, who, minute);
      }
      return of(who, full);
    };
    const [an, binh] = [work('an', random(20)), work('binh', random(20))];
    blind += Number(hidden(shared(an, binh)).length > 0);
    const [here, there] = [hears(an, binh), hears(binh, an)];
    assert.deepEqual(hidden(here), [], `round ${round}`);
    // Who opens the board afterwards sees by the requests of the other one that two work on it.
    const late = [shared(an, binh), shared(binh, an)].filter(({ elsewhere }) => elsewhere.length).map(opens);
    for (const one of [there, ...late, opens(structuredClone(here))]) assert.deepEqual(one.layout.places, here.layout.places, `round ${round}`);
  }
  assert.ok(blind > 100, `${blind}`);
});
