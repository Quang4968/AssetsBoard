/** Whatever two people do on one board: what must hold when their work is joined. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { add, addVariants, apply, bring, bringVersion, carry, edit, invert, move, pick, reject, remove, shift, type Change } from '../../src/core/board.ts';
import { readItem, readLayout, readRequest } from '../../src/core/files.ts';
import { joinItem, joinLayout, joinRequest, mergeBoard } from '../../src/core/merge.ts';
import { tilesOf, withPlaces } from '../../src/core/places.ts';
import { byRank } from '../../src/core/rank.ts';
import { makeRequest } from '../../src/core/request.ts';
import type { Ask, Board, BoardFull, Id, Request, ShotState, Spot } from '../../src/shared/types.ts';
import { LATER, NOW, board, chance, item, picked, request, shot, variant } from './sample.ts';

const ITEMS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const STATES: ShotState[] = ['done', 'failed', 'cancelled'];
const TEXTS = ['name', 'code', 'note'] as const;

/** Eight items with none to three pictures, the third one settled, a waiting shot for each, and a place for everything. */
const start = () => withPlaces(board(
  ITEMS.map((id, i) => item(id, { variants: [variant(`${id}1`), variant(`${id}2`), picked(`${id}3`)].slice(0, i % 4) })), {},
  [request('R001', ITEMS.map((id, i) => shot(`R001-s0${i + 1}`, [id], 'waiting')))],
));

/**
 * Some steps of one person on these items, shown on the canvas after each: every kind of change, pictures that come in and that are moved,
 * requests, settings of the board.
 */
function work(from: BoardFull, random: (below: number) => number, who: 'An' | 'Binh', on: Id[]): BoardFull {
  let at = from;
  const step = (change: Change | null) => { if (change) at = apply(at, change); };
  const set = (patch: Partial<Board>) => { at = { ...at, board: { ...at.board, ...patch } }; };
  for (let n = 0; n < 6; n++) {
    const mine = at.items.filter(({ id }) => on.includes(id));
    const any = () => mine[random(mine.length || 1)];
    const { id = '', variants = [] } = any() ?? {};
    const some = random(3) ? [variants[random(variants.length || 1)]?.id ?? ''] : variants.map((one) => one.id);
    const text = `${who} ${random(1000)}`;
    const state = STATES[random(3)]!;
    [
      () => step(edit(at, id, { [TEXTS[random(3)] as string]: text })), () => step(pick(at, some)), () => step(reject(at, some)),
      () => step(random(2) ? remove(at, [id]) : null), () => step(move(at, id, random(at.items.length))), () => step(carry(at, some, any()?.id ?? '')),
      () => step(add(at, [{ code: '', name: text, note: '', wanted: 1, size: null, start: 1 }])),
      () => { at = addVariants(at, [{ itemId: id, variant: variant(`${who}${n}${random(1000)}`, { createdAt: random(2) ? NOW : LATER }) }]); },
      // An own picture, and one that is taken back after it was saved.
      () => step(bring(at, id, [variant(`${who}${n}own${random(1000)}`, { createdAt: LATER })])),
      () => { const [one] = variants; if (one) step(invert(bring({ ...at, items: [item(id)] }, id, [one])!)); },
      () => {
        const marked = (one: BoardFull['requests'][number]['shots'][number]) => (one.items[0] === id ? { ...one, state } : one);
        at = { ...at, requests: at.requests.map((made) => ({ ...made, shots: made.shots.map(marked) })) };
      },
      () => {
        const made = makeRequest(at, id ? { kind: 'items', items: [id] } : { kind: 'new', text: 'x' }, null, who === 'An' ? NOW : LATER, id);
        // Chance may give two people the same letters.
        const own = `R00${at.requests.length + 1}${who.toLowerCase()}`;
        at = { ...at, requests: [...at.requests, { ...made, id: own, shots: id ? made.shots.map((one, i) => ({ ...one, file: `${own}-s0${i + 1}.png` })) : [] }] };
      },
      () => {
        const moved = tilesOf(at).filter((tile) => tile.item.id === id && random(2));
        step(shift(at, Object.fromEntries(moved.map((tile): [Id, Spot] => [tile.id, [random(5000), random(5000)]]))));
      },
      () => set(who === 'An' ? { variants: 1 + random(8) } : { name: text }),
      () => set({ export: { ...at.board.export, ...(who === 'An' ? { margin: random(40) } : { pattern: text }) } }),
      // A version made by hand, and new ones in two colours that name another picture.
      () => step(bringVersion(at, some[0] ?? '', variant(`${who}${n}tay${random(1000)}`, { parent: some[0] ?? null, width: 100 + random(900), createdAt: who === 'An' ? NOW : LATER }), Boolean(random(2)))),
      () => {
        const [one] = variants;
        const other = at.items.flatMap((row) => row.variants).at(random(5));
        if (!one || !other) return;
        const ask: Ask = { kind: 'again', pictures: [one.id], wish: `nơ <màu> như @[${other.id}]`, together: false, values: { màu: ['đỏ', 'vàng'] } };
        const made = makeRequest(at, ask, null, who === 'An' ? NOW : LATER);
        const own = `R00${at.requests.length + 1}${who.toLowerCase()}`;
        at = { ...at, requests: [...at.requests, { ...made, id: own, shots: made.shots.map((shot, i) => ({ ...shot, file: `${own}-s0${i + 1}.png` })) }] };
      },
    ][random(17)]!();
    at = withPlaces(at);
  }
  return at;
}

/** As it comes from the files: not one object in common. */
const read = <T>(value: T): T => structuredClone(value);
const own = (full: BoardFull, id: Id) => full.items.find((one) => one.id === id);
const pictures = (at: BoardFull) => at.items.flatMap(({ variants }) => variants.map(({ id }) => id));

test('with a side that did nothing, the other side comes out', () => {
  const random = chance(11);
  for (let round = 0; round < 300; round++) {
    const base = start();
    const done = work(base, random, 'An', ITEMS);
    assert.deepEqual(mergeBoard(base, done, read(base)), done);
    const theirs = read(done);
    assert.equal(mergeBoard(base, read(base), theirs), theirs, 'their very object: nothing to save');
  }
});

test('changes of two people at different things come out the same, whoever joins them', () => {
  const random = chance(12);
  const [first, second] = [ITEMS.slice(0, 4), ITEMS.slice(4)];
  for (let round = 0; round < 300; round++) {
    const base = start();
    const [an, binh] = [work(base, random, 'An', first), work(base, random, 'Binh', second)];
    const next = mergeBoard(base, an, read(binh));
    assert.deepEqual(next, mergeBoard(base, binh, read(an)));
    for (const [side, on] of [[an, first], [binh, second]] as const) {
      const theirOwn = (at: BoardFull) => at.items.filter(({ id }) => on.includes(id) || (!ITEMS.includes(id) && own(side, id)));
      assert.deepEqual(theirOwn(next), theirOwn(side), 'each finds the own rows as they were left');
    }
  }
});

test('whatever two people do at the same things, no picture gets lost or doubled', () => {
  const random = chance(13);
  let kept = 0;
  for (let round = 0; round < 1500; round++) {
    const base = start();
    const [an, binh] = [work(base, random, 'An', ITEMS.slice(0, 4)), work(base, random, 'Binh', ITEMS.slice(0, 4))];
    const next = withPlaces(mergeBoard(base, an, read(binh)));
    const [before, mine, theirs, all] = [base, an, binh, next].map(pictures) as [Id[], Id[], Id[], Id[]];
    assert.equal(new Set(all).size, all.length, 'none is there twice');
    for (const id of new Set([...mine, ...theirs])) {
      const letGo = before.includes(id) && !(mine.includes(id) && theirs.includes(id));
      assert.ok(all.includes(id) || letGo, `${id} is gone though nobody removed it`);
      kept += Number(!letGo);
    }
    assert.deepEqual(next.items, next.items.toSorted(byRank));
    for (const one of next.items) assert.deepEqual(readItem(one), one, 'as the files hold it');
    for (const one of an.items) {
      const [was, now] = [own(base, one.id), own(next, one.id)];
      for (const field of TEXTS) if (was && now && one[field] !== was[field]) assert.equal(now[field], one[field], 'what I typed stays');
    }
    assert.deepEqual(withPlaces(mergeBoard(binh, next, read(binh))), next, 'joined once more before it was saved, nothing changes');
  }
  assert.ok(kept > 10_000);
});

/** Frames that lie exactly under another one. */
const covered = (at: BoardFull) => {
  const all = tilesOf(at).filter(({ variant: picture }) => picture?.state !== 'rejected').map(({ x, y }) => `${x} ${y}`);
  return all.length - new Set(all).size;
};

test('whoever saves first: both pages end with the same board, and every picture on it can be seen', () => {
  const random = chance(15);
  let shared = 0;
  for (let round = 0; round < 800; round++) {
    const base = start();
    const [an, binh] = [work(base, random, 'An', ITEMS.slice(0, 5)), work(base, random, 'Binh', ITEMS.slice(3))];
    // An saves. Binh hears of it, joins it with what is not saved there, shows and saves that. An reads it again, maybe after more work.
    const joined = withPlaces(mergeBoard(base, binh, read(an)));
    const first = withPlaces(mergeBoard(an, an, read(joined)));
    assert.deepEqual(first, joined);
    const more = work(an, random, 'An', ITEMS.slice(0, 5));
    const second = withPlaces(mergeBoard(an, more, read(joined)));
    assert.deepEqual(withPlaces(mergeBoard(joined, joined, read(second))), second);

    for (const at of [joined, second]) {
      const tiles = tilesOf(at);
      assert.equal(new Set(tiles.map(({ id }) => id)).size, tiles.length, 'none is there twice');
      assert.ok(tiles.every(({ id }) => at.layout.places[id]), 'each has its place');
      assert.equal(covered(at), 0, 'none lies under another');
      assert.deepEqual(readLayout(at.layout), { ...at.layout, places: readLayout(at.layout).places });
    }
    const ofBoth = [an, binh].map((at) => new Set(pictures(at)));
    const kept = pictures(joined).filter((id) => ofBoth.every((all) => all.has(id)));
    assert.deepEqual(kept.length, [...ofBoth[0]!].filter((id) => ofBoth[1]!.has(id)).length, 'what both have stays');
    // Of the pictures only one of them moved, each lies where that one put it.
    for (const id of kept) {
      const [was, one, other] = [base, an, binh].map(({ layout: { places } }) => String(places[id])) as [string, string, string];
      if (was !== 'undefined' && (one === was || other === was)) { assert.equal(String(joined.layout.places[id]), one === was ? other : one); shared++; }
    }
  }
  assert.ok(shared > 5000, `${shared}`);
});

test('two versions of one file, whoever joins them: everything that either has or settled on, and the same on both machines', () => {
  const random = chance(14);
  let [torn, settled] = [0, 0];
  for (let round = 0; round < 1500; round++) {
    const base = start();
    const [an, binh] = [work(base, random, 'An', ITEMS.slice(0, 4)), work(base, random, 'Binh', ITEMS.slice(0, 4))];
    for (const mine of an.items) {
      const theirs = own(binh, mine.id);
      if (!theirs) continue;
      const [here, there] = [joinItem(mine, read(theirs)), joinItem(theirs, read(mine))];
      assert.deepEqual(here, { ...there, rank: mine.rank, name: mine.name, code: mine.code, note: mine.note });
      assert.deepEqual(readItem(here), here, 'as the files hold it');
      const now = new Map(here.variants.map((one) => [one.id, one]));
      const all = [...mine.variants, ...theirs.variants];
      assert.deepEqual([...now.keys()].sort(), [...new Set(all.map(({ id }) => id))].sort());
      for (const { id, state } of all) if (state === 'picked') { assert.equal(now.get(id)!.state, 'picked'); settled++; }
      torn++;
    }
    const [mine, theirs] = [an, binh].map(({ requests }) => requests[0]!) as [Request, Request];
    const [here, there] = [joinRequest(mine, theirs), joinRequest(theirs, mine)];
    assert.deepEqual(here, there);
    assert.deepEqual(readRequest(here), here);
    const [one, other] = [an, binh].map(({ layout }) => layout.places) as [BoardFull['layout']['places'], BoardFull['layout']['places']];
    assert.deepEqual(joinLayout(an.layout, binh.layout).places, { ...other, ...one });
    for (const [i, { state }] of here.shots.entries()) assert.equal(state === 'done', [mine, theirs].some(({ shots }) => shots[i]!.state === 'done'));
  }
  assert.ok(torn > 10_000 && settled > 5_000, `${torn} ${settled}`);
});
