/** What goes along with a new picture beside what its words name: the base of the board, pictures it shall be like, and pictures out of the library of its style. */
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { apply, edit, remove } from '../../src/core/board.ts';
import { aboutRequest } from '../../src/core/decisions.ts';
import { readLibrary, readRequest, writeJson } from '../../src/core/files.ts';
import { filesFor, requestText } from '../../src/core/handover.ts';
import { NO_SHELF, newLibrary, type Shelf } from '../../src/core/library.ts';
import { cancel, makeRequest, planRequest, resume } from '../../src/core/request.ts';
import type { Ask, BoardFull, Id, Library, Request, Sample, Shot, StyleSet } from '../../src/shared/types.ts';
import { NOW, board, chance, item, request, shot, style, variant } from './sample.ts';

const kho = (n: number) => `kho-${String(n).padStart(20, '0')}.png`;
const [BASE, ...KHO] = [0, 1, 2, 3, 4].map(kho) as [string, ...string[]];
const REFS = ['a.png', 'b.png', 'c.png'];
const refs = (count: number) => style({ refs: REFS.slice(0, count) });
const sample = (file: string, patch: Partial<Sample> = {}): Sample => ({ file, name: '', words: '', ...patch });
const library = (patch: Partial<Library> = {}): Library => ({ ...newLibrary('mem'), ...patch });
/** Only a base: there is nothing in it that could be picked as an example. */
const withBase = (lost: string[] = []): Shelf => ({ library: library({ base: { b1: BASE }, pictures: [sample(BASE, { isBase: true })] }), lost });

const full = (patch: Parameters<typeof board>[1] = {}) => board([
  item('a', { name: 'Gấu', note: 'nâu', variants: [variant('v1'), variant('v2')] }), item('b', { name: 'Thỏ', variants: [variant('w1')] }),
  item('c', { name: 'Xe', variants: [variant('x1')] }),
], { variants: 1, ...patch });
const again = (pictures: Id[], wish: string, more: { together?: boolean; area?: string } = {}): Ask => ({ kind: 'again', pictures, wish, together: false, ...more });
const fresh = (text: string, ...like: Id[]): Ask => ({ kind: 'new', text, ...(like.length && { like }) });
const make = (at: BoardFull, what: Ask, look: StyleSet | null = refs(2), shelf?: Shelf) => makeRequest(at, what, look, NOW, 'a', undefined, shelf);
const failed = (made: Request): Request => ({ ...made, shots: made.shots.map((one) => ({ ...one, state: 'failed', reason: 'Bận' })) });
/** `R001kqvm` without the letters that are chance. */
const plainly = (text: string) => text.replace(/\bR001[a-z]{4}\b/g, 'R001');

/** The files the agent reads for each picture, in their order: `v1` of the board, `mem/a` of the style. */
function sentAlong(text: string): Map<string, string[]> {
  const names = (part: string) => [...part.matchAll(/`[^`]*\/(?:images|styles)\/([^`]+)\.png`/g)].map(([, name]) => name!.replace('/refs/', '/'));
  const [head, ...shots] = text.split(/^### \d+\. /m) as [string, ...string[]];
  return new Map(shots.map((one) => {
    const line = /^- `reference_images`: (.*)$/m.exec(one)?.[1];
    const own = names(line ?? '');
    const told = /^chỉ gửi (\d) ảnh sau, đúng thứ tự: /.exec(line ?? '');
    if (told) assert.equal(own.length, Number(told[1]), line);
    return [one.split('\n')[0]!, line === undefined ? names(head) : line.startsWith('các ảnh mẫu ở trên') ? [...names(head), ...own] : own];
  }));
}
/** The same as they are sent to ChatGPT, who gets no such text. */
const filesOf = (at: BoardFull, one: Shot, look: StyleSet | null) => filesFor(at, one, look)?.map((path) => path.slice(path[0] === 'boards' ? 3 : 1).filter((step) => step !== 'refs').join('/').replace('.png', ''));
const only = (made: Request) => { assert.equal(made.shots.length, 1); return made.shots[0]!; };
const see = (at: BoardFull, what: Ask, look: StyleSet | null = refs(2), shelf?: Shelf) => {
  const made = make(at, what, look, shelf);
  return { ...only(made), files: sentAlong(requestText(at, made, look, '/p')).get(made.shots[0]!.file)! };
};

/** Any board with anything asked for on it. `more`: also with pictures it shall be like. */
function anything(random: (below: number) => number, more = false) {
  const any = <T>(list: T[]): T => list[random(list.length)]!;
  const WORDS = ['đổi màu', 'nơ như', 'to hơn', 'cạnh', '<màu>', ','];
  const ids = ['v1', 'v2', 'w1', 'x1'];
  const words = (marks = true) => Array.from({ length: 1 + random(5) }, () => (random(3) ? any(marks ? WORDS : WORDS.slice(0, 4)) : `@[${any(ids)}]`)).join(' ');
  const at = full({ template: random(2) ? `<tên>, ${words()}, <mô tả>` : '<tên>, <mô tả>', mode: any(['sheet', 'single']), variants: 1 + random(2) });
  const values = { màu: ['đỏ', `như @[${any(ids)}]`].slice(random(2)) };
  const pictures = ids.filter(() => random(2));
  const ask = any<Ask>([
    { kind: 'items', items: ['a', 'b', 'c'].filter(() => random(3)), values }, { kind: 'new', text: words(), values, ...(more && { like: ids.filter(() => !random(3)) }) },
    { ...again(pictures, words(), { together: Boolean(random(2)), ...(random(2) && { area: 'vung-1.png' }) }), values },
  ]);
  return { any, words, at, ask, look: random(5) ? refs(random(4)) : null };
}

test('everything new is drawn from the base, and it is the first of all that go along', () => {
  const one = see(full(), fresh('áo dài đỏ'), refs(2), withBase());
  assert.deepEqual([one.files, one.base, one.samples], [[`mem/${BASE.replace('.png', '')}`, 'mem/a', 'mem/b'], BASE, ['a.png', 'b.png']]);
  assert.match(one.prompt, /^áo dài đỏ\. Reference image 1 is the base: this item is that very thing drawn once more, .* Casual mobile game item sprite in exactly the same art style as the reference images: /);
  assert.doesNotMatch(one.prompt, /Three-quarter/, 'the base says how it is looked at');
  assert.match(one.prompt, /Use the other reference images only for the style, do not copy their objects\.$/);
  const sheet = see(full(), { kind: 'items', items: ['a', 'c'] }, refs(0), withBase());
  assert.deepEqual([sheet.files.length, sheet.samples], [1, []]);
  assert.match(sheet.prompt, /Row 1: Gấu, nâu; Xe\. Reference image 1 is the base: every item on the sheet is that very thing drawn once more/);
  assert.doesNotMatch(sheet.prompt, /only for the style|Three-quarter/);
  const named = see(full(), fresh('nơ như @[w1]'), refs(3), withBase());
  assert.deepEqual(named.files.slice(1), ['w1', 'mem/a', 'mem/b'], 'the style gives up its own first');
  assert.match(named.prompt, /^nơ như reference image 2\. .* Reference image 2 shows another thing/);
  assert.equal(planRequest(full(), fresh('áo'), refs(2), withBase()).base, BASE);
});

test('a redraw has no base, nor has another board of the same style', () => {
  for (const [at, ask] of [[full(), again(['v1'], 'to hơn')], [full({ id: 'b2' }), fresh('áo')]] as const) {
    const made = make(at, ask, refs(2), withBase());
    assert.ok(!('base' in only(made)) && !('samples' in only(made)));
    assert.equal(made.format, 1);
    assert.ok(!('base' in planRequest(at, ask, refs(2), withBase())));
  }
});

test('a base that always goes along as well is sent once', () => {
  const one = see(full(), fresh('áo'), style({ refs: [BASE, 'a.png'] }), withBase());
  assert.deepEqual([one.files, one.samples], [[`mem/${BASE.replace('.png', '')}`, 'mem/a'], ['a.png']]);
  assert.match(one.prompt, /Use the other reference image only for the style/);
});

test('without the file of the base nothing new is drawn, a lost reference is only left out', () => {
  const says = 'Không thấy file của khuôn chung. Chọn khuôn khác hoặc tắt khuôn chung rồi tạo ảnh.';
  assert.equal(planRequest(full(), fresh('áo'), refs(2), withBase([BASE])).problem, says);
  assert.throws(() => make(full(), fresh('áo'), refs(2), withBase([BASE])), { message: says });
  assert.equal(planRequest(full(), again(['v1'], 'to hơn'), refs(2), withBase([BASE])).problem, null);
  assert.deepEqual(see(full(), fresh('áo'), refs(2), withBase(['a.png'])).samples, ['b.png']);
});

test('a new item is drawn to stand beside the pictures it shall be like', () => {
  const one = see(full(), fresh('gấu trúc', 'v1', 'w1', 'v1', 'gone'));
  assert.deepEqual([one.files, one.named, one.from], [['v1', 'w1', 'mem/a', 'mem/b'], ['v1', 'w1'], null]);
  assert.match(one.prompt, /^gấu trúc\. Reference images 1 and 2 are finished items of the same set\. Draw the new item described above so that it can stand beside them: .* never draw any of these again/);
  const both = see(full(), fresh('gấu trúc, nơ như @[w1]', 'w1', 'v1'));
  assert.deepEqual(both.files, ['w1', 'v1', 'mem/a', 'mem/b'], 'one that is chosen and named counts once, among those that are named');
  assert.match(both.prompt, /nơ như reference image 1\. Reference image 1 shows another thing .* Reference image 2 is a finished item of the same set\. .* never draw this one again/);
  const based = see(full(), fresh('gấu trúc', 'v1'), refs(1), withBase());
  assert.deepEqual(based.files.slice(1), ['v1', 'mem/a']);
  assert.match(based.prompt, /Reference image 2 is a finished item of the same set: draw with the same line and amount of detail, and take nothing else from it\./);
  assert.doesNotMatch(based.prompt, /can stand beside/);
});

test('with a base there is room for three more, and the person hears which are too many', () => {
  const problem = (ask: Ask, shelf?: Shelf) => planRequest(full(), ask, refs(3), shelf).problem;
  const all = ['v1', 'v2', 'w1', 'x1'];
  assert.equal(problem(fresh('áo', ...all)), null);
  assert.equal(problem(fresh('áo', ...all), withBase()), 'Mỗi ảnh mới kèm được nhiều nhất 3 ảnh làm mẫu cạnh khuôn chung, đang chọn 4. Bỏ chọn bớt rồi thử lại.');
  assert.equal(problem(fresh('nơ như @[x1]', 'v1', 'v2', 'w1'), withBase()), 'Mỗi ảnh mới kèm được nhiều nhất 3 ảnh làm mẫu cạnh khuôn chung, đang có 4. Bỏ chọn hoặc nhắc bớt ảnh rồi thử lại.');
  assert.equal(problem(fresh(all.map((id) => `@[${id}]`).join(' ')), withBase()), 'Ở đây nhắc được nhiều nhất 3 ảnh bằng @, đang nhắc 4. Bỏ bớt rồi thử lại.');
});

test('"reference image 2" is the second file, with a base, examples and a library as well, whatever became of all of them since', () => {
  const random = chance(83);
  const seen = { all: 0, base: 0, like: 0, samples: 0, counted: 0 };
  for (let round = 0; round < 6000; round++) {
    const start = anything(random, true);
    const { any, words, ask } = start;
    let { at, look } = start;
    const shelf = { library: random(3) ? withBase().library : null, lost: random(4) ? [] : [any([...REFS, BASE])] };
    if (planRequest(at, ask, look, shelf).problem) continue;
    let made = make(at, ask, look, shelf);
    // What the library has for it, as far as there is room behind everything else.
    made = resume({ ...made, shots: made.shots.map((one) => {
      const room = 4 - [one.base, one.from, one.area, ...one.also, ...one.named].filter(Boolean).length;
      const kept = (one.samples ?? look?.refs ?? []).filter((file) => !KHO.includes(file)).slice(0, room);
      return look && random(3) ? { ...one, samples: [...kept, ...KHO.slice(0, random(room - kept.length + 1))] } : one;
    }) }, at, look);
    // What may happen before anybody draws: another style, other words, other items, files that go. Asked for again or not.
    for (let n = random(4); n > 0; n--) {
      const turn = random(5);
      if (turn === 0) look = random(3) ? refs(random(4)) : null;
      if (turn === 1) at = { ...at, board: { ...at.board, template: random(3) ? `<tên>, ${words()}` : '<tên>' } };
      if (turn === 2) at = apply(at, edit(at, any(['a', 'b', 'c']), { name: any(['Gấu to', 'Xe', '']) }) ?? { type: 'add', items: [] });
      if (turn === 3) at = apply(at, remove(at, [any(['a', 'b', 'c'])]) ?? { type: 'add', items: [] });
      if (turn === 4) made = resume({ ...made, shots: made.shots.map((one) => ({ ...one, state: any(['waiting', 'failed', 'done']) })) }, at, look, undefined, { lost: random(2) ? [] : [any([...REFS, ...KHO])] });
    }
    const files = sentAlong(requestText(at, made, look, '/p'));
    for (const one of made.shots) {
      const { prompt, wish, from, also, named, area, base, samples } = one;
      const sent = files.get(one.file);
      if (!sent) {
        assert.ok(one.state !== 'waiting' || (base && !look) || [from, ...also, ...named].some((id) => id && !at.items.some(({ variants }) => variants.some((other) => other.id === id))));
        continue;
      }
      const where = `round ${round}\n${prompt}\n${sent}`;
      assert.deepEqual(filesOf(at, one, look), sent, where);
      assert.ok(sent.length <= 4 && new Set(sent).size === sent.length, where);
      assert.doesNotMatch(prompt, /@\[|<|reference image (0|undefined|NaN)/, where);
      const nth = (n: string | undefined) => sent[Number(n) - 1];
      // Each place where the words name a picture has the number of its file.
      const typed = [...wish.matchAll(/@\[(\w+)\]/g)].map(([, id]) => id!);
      const said = [...prompt.replace(/Reference image 1 is this very item, .* inside the outline:|Reference image 1 is this very item:/, '').split(/ (?:Reference image|Casual mobile game|The pink line)/)[0]!
        .matchAll(/reference image (\d)/g)].map(([, n]) => nth(n));
      if (wish) assert.deepEqual(said, typed, where); else for (const name of said) assert.ok(named.includes(name!), where);
      const span = (text: RegExp) => { const [, a, b] = text.exec(prompt) ?? []; return a ? sent.slice(Number(a) - 1, Number(b ?? a)) : []; };
      // Every picture behind the base has its place in one of these sentences.
      const like = from === null && wish ? named.filter((id) => !typed.includes(id)) : [];
      assert.deepEqual(span(/Reference images? (\d)(?: (?:and|to) (\d))? (?:are finished items|is a finished item)/), like, where);
      assert.deepEqual(span(/Reference images? (\d)(?: (?:and|to) (\d))? shows? (?:other|another)/), named.filter((id) => !like.includes(id)), where);
      assert.equal(/Reference image 1 is the base/.test(prompt), base !== undefined, where);
      if (base) assert.equal(sent[0], `mem/${base.replace('.png', '')}`, where);
      if (area) assert.equal(`${nth(/reference image (\d) is the same picture with the part to change outlined/.exec(prompt)?.[1])}.png`, area, where);
      if (samples && look) {
        const mine = samples.map((file) => `mem/${file.replace('.png', '')}`);
        assert.deepEqual(sent.filter((name) => name.startsWith('mem/')).slice(base ? 1 : 0), mine, where);
        if (base || named.length) assert.deepEqual(sent.slice(sent.length - mine.length), mine, where);
        const [, many] = /Use the (?:other )?reference (images?) only for the style/.exec(prompt) ?? [];
        assert.equal(many, mine.length ? (mine.length > 1 ? 'images' : 'image') : undefined, where);
      }
      seen.all++; seen.base += Number(base !== undefined); seen.like += Number(like.length > 0); seen.counted += Number(said.length > 0);
      seen.samples += Number(samples?.some((file) => KHO.includes(file)) ?? false);
    }
  }
  assert.ok(seen.all > 5000 && seen.base > 1000 && seen.like > 500 && seen.samples > 1000 && seen.counted > 1500, JSON.stringify(seen));
});

const PLAIN = `{
  "format": 1,

  "id": "R001",

  "mode": "sheet",

  "styleId": "mem",

  "createdAt": "2026-12-23T09:00:00.000Z",

  "shots": [
    {
      "file": "R001-s01.png",
      "items": [
        "a"
      ],
      "columns": 1,
      "rows": 1,
      "width": 1024,
      "height": 1024,
      "prompt": "Gấu, nâu. Casual mobile game item sprite in exactly the same art style as the reference images: Soft painting, light from the left. Three-quarter view from slightly above. One single object, centred, fully visible, with clear empty space on all sides. No text, no logo, no hands, no ground, no cast shadow. Transparent background. Use the reference images only for the style, do not copy their objects.",
      "from": null,
      "also": [],
      "named": [],
      "wish": "",
      "fill": {},
      "area": null,
      "extra": false,
      "state": "waiting",
      "reason": null
    }
  ]
}
`;

/** Libraries of which nothing goes along. */
const NOTHING: Shelf[] = [
  NO_SHELF, { library: library(), lost: [] },
  { library: library({ base: { b2: BASE }, pictures: [sample(BASE, { isBase: true })] }), lost: [] },
];

test('a request with nothing of a library is written byte for byte as in 0.4.0', () => {
  for (const shelf of NOTHING) assert.equal(plainly(writeJson(make(full(), { kind: 'items', items: ['a'] }, refs(2), shelf))), PLAIN);
  // Made with the code of 0.4.0: the files of 2000 requests, what an agent reads for them, and both once more after half of them had failed. Whoever changes a prompt
  // on purpose makes it anew.
  for (const shelf of NOTHING) {
    const [random, sum] = [chance(47), createHash('sha256')];
    let count = 0;
    while (count < 2000) {
      const { any, at, ask, look } = anything(random);
      if (planRequest(at, ask, look, shelf).problem) continue;
      const made = makeRequest(at, ask, look, NOW, 'a', any([undefined, 'chatgpt'] as const), shelf);
      const half: Request = { ...made, shots: made.shots.map((one, n) => (n % 2 ? one : { ...one, state: 'failed', reason: 'Bận' })) };
      const next = resume(half, apply(at, edit(at, 'a', { note: 'trắng' })!), look);
      for (const one of [made, half, next]) sum.update(plainly(writeJson(one).replace(/,\n {6}"tries": 1/g, '') + requestText(at, one, look, '/p')));
      count++;
    }
    assert.equal(sum.digest('hex'), '9f2ee0b763057a6978c2bb867466a9c0c67f448ea3730470ca2cd2cd11490928');
  }
});

test('only a request with a base is closed to 0.4.0', () => {
  const written = (made: Request) => { const text = writeJson(made); assert.deepEqual(readRequest(JSON.parse(text)), made); return (JSON.parse(text) as Request).format; };
  const by = (ask: Ask, shelf: Shelf) => written(makeRequest(full(), ask, refs(2), NOW, 'a', 'chatgpt', shelf));
  assert.deepEqual([written(make(full(), fresh('áo'))), written(make(full(), fresh('áo', 'v1'))), written(make(full(), fresh('nơ như @[v1]')))], [1, 2, 2]);
  assert.deepEqual([by(fresh('áo'), NO_SHELF), by(fresh('áo', 'v1'), NO_SHELF)], [3, 3], 'ChatGPT alone needs no newer one than before');
  assert.deepEqual([written(make(full(), fresh('áo'), refs(2), withBase())), by(fresh('áo'), withBase())], [4, 4]);
  const with_ = (about: Partial<Shot>) => written(request('R001', [shot('R001-s01', ['a'], 'waiting', about)]));
  assert.deepEqual([with_({ samples: ['a.png', KHO[0]!] }), with_({ samples: [] }), with_({ tries: 2 })], [1, 1, 1], 'these may get lost');
});

test('of what goes along out of the library a request keeps what can be used', () => {
  const read = (about: object) => { const { samples, base, tries } = only(readRequest(request('R001', [{ ...shot('R001-s01', ['a'], 'waiting'), ...about }]))); return { samples, base, tries }; };
  assert.deepEqual(read({ samples: ['a.png', 'A.png', '../x.png', 7, 'b.jpg', 'c.png', 'd.png', 'e.png', 'f.png'], tries: 0 }), { samples: ['a.png', 'c.png', 'd.png', 'e.png'], base: undefined, tries: undefined });
  assert.deepEqual(read({ base: BASE, tries: 3 }), { samples: [], base: BASE, tries: 3 }, 'with a base it is always said what goes along besides');
  assert.deepEqual(read({ base: '../x.png', samples: 'a.png', tries: -1 }), { samples: undefined, base: undefined, tries: undefined });
});

test('asked for again it goes on without examples that are gone', () => {
  const at = full();
  const made = make(at, fresh('gấu trúc', 'v1', 'w1'), refs(1));
  const old = failed({ ...made, shots: made.shots.map((one) => ({ ...one, samples: ['a.png', KHO[0]!] })) });
  const next = (now: BoardFull, lost: string[] = []) => only(resume(old, now, refs(3), undefined, { lost }));
  assert.deepEqual([next(at).samples, next(at).named], [['a.png', KHO[0]], ['v1', 'w1']], 'chosen once and for all, whatever the style has by now');
  const less = next(apply(at, remove(at, ['b'])!), [KHO[0]!]);
  assert.deepEqual([less.state, less.samples, less.named], ['waiting', ['a.png'], ['v1']]);
  assert.match(less.prompt, /^gấu trúc\. Reference image 1 is a finished item of the same set\. .* Use the other reference image only for the style/);
  // One that the words name is needed: they would speak of something nobody sees.
  const named = failed(make(at, fresh('nơ như @[w1]', 'v1'), refs(1)));
  assert.equal(only(resume(named, apply(at, remove(at, ['b'])!), refs(1))).state, 'cancelled');
  // Its style is away: nobody can tell it in other words, so it stays as it was.
  assert.deepEqual(only(resume(old, at, null, undefined, { lost: [KHO[0]!] })), { ...only(old), state: 'waiting', reason: null, tries: 1 });
});

test('when the sentence of the board names more pictures by then, the style makes room for them', () => {
  const at = full();
  const made = make(at, { kind: 'items', items: ['a'] }, refs(1), withBase());
  const old = failed({ ...made, shots: made.shots.map((one) => ({ ...one, samples: ['a.png', KHO[0]!, KHO[1]!] })) });
  const now = { ...at, board: { ...at.board, template: '<tên>, cạnh @[w1] và @[x1]' } };
  const next = resume(old, now, refs(1));
  assert.deepEqual([only(next).named, only(next).samples], [['w1', 'x1'], ['a.png']]);
  assert.deepEqual(filesOf(now, only(next), refs(1))!.slice(1), ['w1', 'x1', 'mem/a']);
  assert.match(only(next).prompt, /cạnh reference image 2 và reference image 3\..* Use the other reference image only for the style/);
});

test('each time something that failed is asked for again is counted, and nothing else', () => {
  const at = full();
  const made = make(at, fresh('áo'));
  assert.ok(!('tries' in only(resume(made, at, refs(2)))), 'it was waiting all the time');
  const once = resume(failed(made), at, refs(2));
  const twice = resume(failed(resume(once, at, refs(2))), at, refs(2));
  assert.deepEqual([only(once).tries, only(twice).tries, only(cancel(twice)).tries], [1, 2, 2]);
  const gone = apply(at, remove(at, ['a'])!);
  assert.deepEqual([only(resume(failed(made), gone, refs(2))).state, only(resume(failed(made), gone, refs(2))).tries], ['cancelled', undefined]);
  assert.deepEqual(readRequest(JSON.parse(writeJson(twice))), twice);
});

test('what is being drawn right now goes on waiting, also when a file of it has gone meanwhile', () => {
  const at = full();
  const made = make(at, fresh('áo'), refs(2), withBase());
  assert.deepEqual(resume(made, at, refs(2), undefined, { drawing: [only(made).file], lost: [BASE] }), made);
});

test('the log says what went along, and tells two tries apart', () => {
  const at = full();
  const made = make(at, fresh('áo'), refs(1), withBase());
  const more = (one: Request) => aboutRequest(at, one, { styles: [refs(1)], now: NOW, note: '' }).more;
  assert.match(more(made)!, /theo khuôn chung/);
  assert.doesNotMatch(more(made)!, /từ kho/, 'the pictures that always go along are none of the library');
  assert.match(more({ ...made, shots: made.shots.map((one) => ({ ...one, samples: ['a.png', ...KHO.slice(0, 2)] })) })!, /theo khuôn chung.*kèm 2 ảnh từ kho/);
  assert.match(more(make(at, fresh('áo', 'v1')))!, /món mới theo ảnh mẫu/);
  assert.doesNotMatch(more(make(at, fresh('áo')))!, /ảnh mẫu|khuôn/);
});

test('a library is read, and written the same on every machine', () => {
  const pictures = [sample(KHO[1]!, { name: 'nhân vật/nữ "áo dài"', words: 'áo dài, đỏ' }), sample(BASE, { name: 'Cô gái', isBase: true })];
  const text = writeJson(library({ base: { b2: KHO[1]!, b1: BASE }, pictures }));
  assert.equal(text, `{
  "format": 1,

  "id": "mem",

  "base": {
    "b1": "${BASE}",

    "b2": "${KHO[1]}"
  },

  "pictures": [
    { "file": "${BASE}", "name": "Cô gái", "words": "", "isBase": true },

    { "file": "${KHO[1]}", "name": "nhân vật/nữ \\"áo dài\\"", "words": "áo dài, đỏ" }
  ]
}
`);
  assert.deepEqual(readLibrary(JSON.parse(text)), library({ base: { b1: BASE, b2: KHO[1]! }, pictures: [...pictures].reverse() }));
  assert.equal(writeJson(library()), '{\n  "format": 1,\n\n  "id": "mem",\n\n  "base": {\n  },\n\n  "pictures": [\n  ]\n}\n', 'the brackets have lines of their own, see the test with Git');
  const odd = readLibrary({ format: 1, id: 'mem', base: { b1: '../x.png', '../b': BASE }, pictures: [null, { file: 'x.jpg' }, { file: 'x.png', name: 'a\nb', words: 'x'.repeat(500), isBase: 'yes' }, { file: 'X.png' }] });
  assert.deepEqual([odd.base, odd.pictures.map(({ file, name, words, isBase }) => [file, name, words.length, isBase])], [{}, [['x.png', 'a b', 200, undefined]]]);
  assert.equal(readLibrary({ format: 1, id: 'mem', pictures: Array.from({ length: 400 }, (_, n) => ({ file: kho(n) })) }).pictures.length, 400, 'nobody loses a picture by reading');
  assert.throws(() => readLibrary({ format: 2, id: 'mem' }), /bản mới hơn/);
  assert.throws(() => readLibrary({ format: 1 }), /id của bộ phong cách/);
});
