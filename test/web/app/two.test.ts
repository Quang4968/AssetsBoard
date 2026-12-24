/** Two windows on one project at work at the same time, in many random orders: edits, moves, requests, pictures. Both end with the same board, and nothing is lost. */
import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import { DEFAULT_TEMPLATE } from '../../../src/core/defaults.ts';
import { coming } from '../../../src/core/request.ts';
import type { Ask, BoardFull, Id, Item, Shot, Spot } from '../../../src/shared/types.ts';
import { ApiError } from '../../../src/web/app/api.ts';
import { browser, item, open, request, settle, shot, style, variant, world } from './fake.ts';

const STEPS = 40;
beforeEach(() => { mock.timers.enable({ apis: ['setTimeout'] }); });
afterEach(() => { mock.timers.reset(); mock.restoreAll(); });

/** The same numbers for the same seed (mulberry32). */
function chance(seed: number) {
  let at = seed;
  const next = () => {
    at = (at + 0x6d2b79f5) | 0;
    let t = Math.imul(at ^ (at >>> 15), 1 | at);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const below = (count: number) => Math.floor(next() * count);
  return { below, one: <T>(list: readonly T[]): T => list[below(list.length)]!, rarely: (count: number) => below(count) === 0 };
}

/** What each window is alone in changing, so that one can tell afterwards whether all of it is there. */
const FIELDS = ['name', 'note'] as const;
const TORN = ['boards/a', 'boards/a/layout', 'boards/a/items/i0', 'boards/a/items/i1', 'boards/a/requests/R001', 'styles/mem'];

/** The window that alone moves this picture, whoever asked for it or brought it. */
const moverOf = (id: Id) => [...id].reduce((sum, sign) => sum + sign.charCodeAt(0), 0) % 2;

/**
 * `rough`: calls fail before or after they did their work, and files are torn for a while.
 * `free`: also everything that takes back, removes or moves.
 */
async function play(seed: number, { rough = false, free = false } = {}) {
  const { below, one, rarely } = chance(seed);
  // Also the ids: the same seed gives the same round.
  mock.method(crypto, 'getRandomValues', (bytes: Uint8Array) => bytes.fill(0).map(() => below(256)));
  const { see } = browser();
  const ids = Array.from({ length: 5 }, (_, n) => `i${n}`);
  const shots = ['01', '02', '03', '04', '05', '06'].map((n) => { const some = ids.filter(() => below(3)); return shot(`R001-s${n}`, some.length ? some : ['i0']); });
  // An item that needs one picture lets go of the one it had, so where one can tell what must be there each needs two.
  const items = ids.map((id) => item(id, { wanted: free ? 1 + below(2) : 2, variants: [variant(`${id}a`), variant(`${id}b`)] }));
  const disk = world([{ slug: 'a', items, requests: [request('R001', shots)], board: { styleId: 'mem' } }], [style('mem')]);
  const pages = [await open(disk), await open(disk)] as const;

  // Every call takes its own time, before and after the server did its part.
  let calm = !rough;
  const slow = async () => {
    for (let n = below(6); n > 0; n--) await new Promise((done) => { setImmediate(done); });
    if (!calm && rarely(25)) throw new ApiError(one([0, 0, 500]), 'Lỗi thử.');
  };
  Object.assign(disk, { before: slow, after: slow });

  const texts = pages.map(() => new Map<string, string>());
  const marks = pages.map(() => new Map<string, string>());
  const added: string[] = [];
  /** Pictures the windows bring themselves: what is in the file, the row it is meant for, and the point it is put down at. */
  const own = pages.map(() => new Map<string, { row: Id; at?: Spot }>());
  /** Where each window put pictures last, and the requests it made. */
  const spots = pages.map(() => new Map<Id, Spot>());
  const made: Id[] = [];
  const settings = ['', ''];
  const sheet = ({ file, items: { length } }: Shot) => ({ file, content: 'x'.repeat(length) });
  const left = shots.map(sheet);
  const bring = ({ file, content } = left.splice(below(left.length), 1)[0] ?? { file: '', content: '' }) => {
    if (file) disk.emit({ type: 'inbox', slug: 'a', file: disk.drop('a', file, content) });
  };

  function step(who: 0 | 1, n: number): void {
    const { store } = pages[who];
    const { open: now, project } = store.get();
    if (!now) { void store.openBoard('a').catch(() => undefined); return; }
    const row = one(now.items);
    const picture = one([...row.variants, null]);
    const judge = (id: string) => store[one(['togglePick', 'toggleReject'] as const)]([id]);
    const point = (): Spot => [below(4000) - 2000, below(4000) - 2000];
    const ask = (what: Ask) => {
      if (made.length > 2) return;
      void store.makeRequest(what).then(({ request: id }) => {
        made.push(id);
        left.push(...disk.boards.get('a')!.requests.get(id)!.request.shots.map(sheet));
      }, () => undefined);
    };
    const usual = [
      () => { const text = `${who} ${n}`; store.editItem(row.id, { [FIELDS[who]]: text }); texts[who]!.set(row.id, text); },
      () => {
        // Of the first two pictures of a row each window judges one.
        const id = `${row.id}${'ab'[who]}`;
        if (!row.variants.some((each) => each.id === id)) return;
        judge(id);
        marks[who]!.set(id, store.get().open!.items.find((each) => each.id === row.id)!.variants.find((each) => each.id === id)!.state);
      },
      () => store.moveItem(row.id, below(now.items.length)),
      () => { store.addItems([{ code: '', name: `mới ${who} ${n}`, note: '', wanted: 1, size: null, start: 1 }]); added.push(store.get().open!.items.at(-1)!.id); },
      () => {
        if (!who && !project!.styles.length) return;
        settings[who] = `${who} ${n} <ten>`;
        if (who) store.setBoard({ template: settings[who] }); else store.editStyle('mem', { rules: settings[who] });
      },
      () => bring(),
      () => {
        const [text, at] = [`tay ${who} ${n}`, rarely(3) ? undefined : point()];
        own[who]!.set(text, { row: row.id, at });
        void store.dropPictures(row.id, [new File([text], `${text}.png`)], at);
      },
      () => {
        // Also those that are still to come, a moment after they were asked for. One that a person has just put down in the other window stays there.
        const usable = now.items.flatMap(({ variants }) => variants).filter(({ id, requestId }) => free || requestId || id.length === 3);
        const there = [...usable, ...coming(now)].map(({ id }) => id).filter((id) => moverOf(id) === who);
        const places = there.length ? Object.fromEntries(Array.from({ length: 1 + below(3) }, (): [Id, Spot] => [one(there), point()])) : {};
        store.place(places, rarely(2));
        for (const [id, at] of Object.entries(places)) spots[who]!.set(id, at);
      },
      () => ask({ kind: 'items', items: now.items.map(({ id }) => id).filter(() => !below(3)) }),
      () => { if (picture) ask({ kind: 'again', pictures: [picture.id], wish: `đổi ${who} ${n}`, together: false }); },
    ];
    const other = [
      store.undo, store.redo, () => { if (now.items.length > 3) store.removeItems([row.id]); }, () => { if (picture) judge(picture.id); },
      () => { if (picture) store.movePictures([picture.id], one(now.items).id); },
      () => ask({ kind: 'new', text: `món ${who} ${n}, đỏ` }),
      () => { void store.resumeRequests(['R001']).catch(() => undefined); }, () => { see('hidden'); see('visible'); },
      () => { const next = left.at(-1); if (next) disk.emit({ type: 'inbox', slug: 'a', file: disk.drop('a', next.file.replace('.png', '.error.txt'), 'Busy') }); },
    ];
    one(free ? [...usual, ...other] : [usual[0]!, ...usual])();
  }

  for (let n = 0; n < STEPS; n++) {
    if (rough && rarely(12)) { const file = one(TORN); if (!disk.torn.delete(file)) disk.torn.add(file); disk.emit({ type: 'changed', slug: 'a' }); }
    step(one([0, 1]), n);
    if (rough && rarely(15)) disk.emit({ type: 'hello', writer: true });
    if (rarely(3)) disk.tell();
    if (rarely(4)) mock.timers.tick(one([50, 400, 1000]));
    await settle(below(8));
  }
  /** Until nothing moves any more, also after the longest wait between two tries. */
  const rest = async () => {
    for (let calls = -1; calls !== disk.log.length;) {
      calls = disk.log.length;
      for (const wait of [10_000, 400, 400, 400]) { disk.tell(); mock.timers.tick(wait); await settle(20); }
    }
  };
  calm = true;
  disk.torn.clear();
  disk.emit({ type: 'hello', writer: true });
  await rest();
  // A request is there as well when only the answer to it got lost.
  const { requests, inbox } = disk.boards.get('a')!;
  const awaited = [...requests.values()].flatMap(({ request: { shots: all } }) => all.filter(({ state }) => state === 'waiting'));
  left.splice(0, Infinity, ...awaited.filter(({ file }) => !inbox.has(file)).map(sheet));
  while (left.length) bring();
  await rest();
  for (const { store } of pages) await store.openBoard('a');
  await rest();
  return { disk, pages, texts, marks, added, own, spots, made, settings, shots };
}

async function check(end: Awaited<ReturnType<typeof play>>, { rough = false, free = false }): Promise<void> {
  const { disk, pages, texts, marks, added, own, spots, made, settings, shots } = end;
  const [first, second] = pages.map(({ store }) => store.get().open!) as [BoardFull, BoardFull];
  const files = await disk.api().loadBoard('a');
  assert.deepEqual(first, second);
  assert.deepEqual(first, files);
  const { inbox, pictures } = disk.boards.get('a')!;
  assert.deepEqual([files.requests.flatMap((one) => one.shots.filter(({ state }) => state === 'waiting')), [...inbox.keys()]], [[], []]);
  const all = files.items.flatMap(({ id, variants }) => variants.map((one) => ({ row: id, ...one })));
  assert.equal(new Set(all.map(({ id }) => id)).size, all.length, 'a picture is there twice');
  for (const { file, requestId } of all) assert.ok(!requestId || (pictures.has(`images/${file}`) && pictures.has(`thumbs/${file}`)), `${file} is nowhere`);
  const { places } = files.layout;
  assert.deepEqual(all.filter(({ id }) => !places[id]).map(({ id }) => id), [], 'every picture has a place');
  for (const { variants } of files.items) {
    const numbers = variants.filter(({ state }) => state === 'picked').map(({ slot }) => slot);
    assert.equal(new Set(numbers).size, numbers.length, 'every picked picture has a number of its own');
  }
  const byHand = all.filter(({ requestId }) => !requestId);
  const found = await Promise.all(byHand.map(async ({ row, id, file }) => ({ row, id, text: await pictures.get(`images/${file}`)?.text() })));
  const brought = found.flatMap(({ row, text }) => (text ? [`${row} ${text}`] : []));
  assert.equal(new Set(brought).size, brought.length, 'a picture that a person brought is there twice');
  if (free) return;

  const items = new Map(files.items.map((one): [string, Item] => [one.id, one]));
  for (const who of [0, 1] as const) {
    for (const [id, text] of texts[who]!) assert.equal(items.get(id)![FIELDS[who]], text, `${FIELDS[who]} of ${id}`);
    for (const [id, state] of marks[who]!) assert.equal(all.find((one) => one.id === id)!.state, state, id);
    const said = pages[who].texts().filter((text) => !/^Đã (nhận|lưu lại|thêm)/.test(text) && !text.includes('đọc lại được rồi'));
    // What went wrong with a picture that the person brought is told, and only then it may be missing.
    const told = said.filter((text) => rough && text.startsWith('Chưa thêm được'));
    for (const [text, { row, at }] of own[who]!) {
      assert.equal(brought.includes(`${row} ${text} 2048`), !told.some((one) => one.includes(`${text}.png`)), `${text} for ${row}`);
      const id = found.find((one) => one.text === `${text} 2048`)?.id;
      if (id && at) assert.deepEqual(places[id], at, `${text} lies where it was put down`);
    }
    for (const [id, at] of spots[who]!) assert.deepEqual(places[id], at, `${id} lies where it was put`);
    assert.deepEqual(said.filter((text) => !told.includes(text)), []);
  }
  assert.deepEqual(added.filter((id) => !items.has(id)), []);
  assert.deepEqual([disk.styles.get('mem')!.rules, files.board.template], [settings[0] || 'soft', settings[1] || DEFAULT_TEMPLATE]);
  assert.deepEqual(made.filter((id) => !files.requests.some((one) => one.id === id)), [], 'whoever got a line finds the request');
  const drawn = files.requests.flatMap((one) => (one.id === 'R001' ? shots : one.shots));
  const expected = drawn.flatMap(({ file, items: own }) => own.map((id, cell) => `${id} ${file.replace('.png', '')}-${cell + 1}`));
  assert.deepEqual(all.filter(({ requestId }) => requestId).map(({ row, id }) => `${row} ${id.replace(/-[^-]+$/, '')}`).sort(), expected.sort());
}

for (const [what, rounds, kind] of [
  ['every edit, picture and place is in it', 60, {}],
  ['also while calls fail, answers get lost and files are torn', 40, { rough: true }],
  ['whatever else they take back, remove and move meanwhile', 40, { rough: true, free: true }],
] as const) {
  test(`two windows end with the same board: ${what}`, async () => {
    for (let seed = 1; seed <= rounds; seed++) {
      const end = await play(seed, kind);
      try { await check(end, kind); } catch (error) { throw new Error(`seed ${seed}`, { cause: error }); }
      for (const { store } of end.pages) store.stop();
    }
  });
}
