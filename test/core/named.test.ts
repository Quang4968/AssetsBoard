/** Pictures that go along because the words name them, and a picture with a part outlined: which is which, in the prompt and in the text for the agent. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apply, edit, remove } from '../../src/core/board.ts';
import { makeRequest, planRequest, requestText, resume } from '../../src/core/request.ts';
import type { Ask, BoardFull, Id, Request, StyleSet } from '../../src/shared/types.ts';
import { NOW, board, chance, item, style, variant } from './sample.ts';

const full = (patch: Parameters<typeof board>[1] = {}) => board([
  item('a', { name: 'Gấu', note: 'nâu', variants: [variant('v1'), variant('v2')] }), item('b', { name: 'Thỏ', variants: [variant('w1')] }),
  item('c', { name: 'Xe', variants: [variant('x1')] }),
], { variants: 1, ...patch });
const again = (pictures: Id[], wish: string, more: { together?: boolean; area?: string; versions?: number } = {}): Ask => ({ kind: 'again', pictures, wish, together: false, ...more });
const refs = (count: number) => style({ refs: ['a.png', 'b.png', 'c.png'].slice(0, count) });

/** The files that are sent along with each picture of a request text, in their order: `v1` of the board, `mem/a` of the style. */
function sentAlong(text: string): Map<string, string[]> {
  const names = (part: string) => [...part.matchAll(/`[^`]*\/(?:images|styles)\/([^`]+)\.png`/g)].map(([, name]) => name!.replace('/refs/', '/'));
  const [head, ...shots] = text.split(/^### \d+\. /m) as [string, ...string[]];
  const usual = names(head);
  return new Map(shots.map((shot) => {
    const line = /^- `reference_images`: (.*)$/m.exec(shot)?.[1] ?? '';
    const own = names(line);
    const told = /^chỉ gửi (\d) ảnh sau, đúng thứ tự: /.exec(line);
    if (told) assert.equal(own.length, Number(told[1]), line);
    return [shot.split('\n')[0]!, line.startsWith('các ảnh mẫu ở trên') ? [...usual, ...own] : own.length ? own : usual];
  }));
}
const ask = (at: BoardFull, what: Ask, look: StyleSet | null = refs(2)) => {
  const made = makeRequest(at, what, look, NOW, 'a');
  const files = sentAlong(requestText(at, made, look, '/p'));
  return { made, prompt: made.shots[0]!.prompt, files: files.get(made.shots[0]!.file)! };
};

test('a picture that the words name goes along, and the prompt calls it by its number', () => {
  const one = ask(full(), again(['v1'], 'nơ như @[w1]'));
  assert.deepEqual([one.files, one.made.shots[0]!.named], [['v1', 'w1', 'mem/a', 'mem/b'], ['w1']]);
  assert.match(one.prompt, new RegExp('^Gấu, nâu\\. Reference image 1 is this very item: keep its shape, pose and colours as they are and change only this: nơ như reference image 2\\. '
    + 'Reference image 2 shows another thing the description names: take from it only what the description says\\. Casual .* Use the other reference images only for the style'));
  const fresh = ask(full(), { kind: 'new', text: 'Gấu trắng, nơ như @[w1], đứng trên @[x1]' }, null);
  assert.deepEqual(fresh.files, ['w1', 'x1']);
  assert.match(fresh.prompt, /^Gấu trắng, nơ như reference image 1, đứng trên reference image 2\. Reference images 1 and 2 show other things the description names: take from them only/);
  const both = ask(full(), again(['v1', 'x1'], '@[v1] ngồi trên @[x1], màu như @[w1]', { together: true }), refs(3));
  assert.deepEqual(both.files, ['v1', 'x1', 'w1', 'mem/a'], 'the style gives up its own first');
  assert.match(both.prompt, /^reference image 1 ngồi trên reference image 2, màu như reference image 3\. Reference images 1 and 2 show the things this is about: .* Reference image 3 shows another/);
  const itself = ask(full(), again(['v1'], 'nơ của @[v1] sang đỏ'));
  assert.deepEqual([itself.files, itself.made.shots[0]!.named], [['v1', 'mem/a', 'mem/b'], []], 'the one it starts from is there already');
  assert.match(itself.prompt, /Reference image 1 is this very item: .* change only this: nơ của reference image 1 sang đỏ\. Casual/);
});

test('with a part outlined the picture goes along twice, and only that part is to be drawn anew', () => {
  const { files, prompt, made } = ask(full(), again(['v1'], 'nơ như @[w1]', { area: 'vung-1.png' }));
  assert.deepEqual([files, made.shots[0]!.area], [['v1', 'vung-1', 'w1', 'mem/a'], 'vung-1.png']);
  assert.match(prompt, new RegExp('^Reference image 1 is this very item, and reference image 2 is the same picture with the part to change outlined in bright pink\\. '
    + 'Draw the item exactly as it is in reference image 1, .* and change only what lies inside the outline: nơ như reference image 3\\. The pink line is only a mark, never draw it\\. '
    + 'Reference image 3 shows another thing'));
  assert.deepEqual(ask(full(), again(['v1', 'w1'], 'to hơn', { area: 'vung-1.png' })).made.shots.map(({ area }) => area), [null, null], 'of one picture only');
});

test('a sheet whose sentence names a picture: every item is drawn beside the same one', () => {
  const at = full({ template: '<tên>, <mô tả>, cùng bộ với @[w1]' });
  const { files, prompt } = ask(at, { kind: 'items', items: ['a', 'c'] });
  assert.deepEqual(files, ['w1', 'mem/a', 'mem/b']);
  assert.match(prompt, /Row 1: Gấu, nâu, cùng bộ với reference image 1; Xe, cùng bộ với reference image 1\. Reference image 1 shows another thing the description names: .* Casual/);
  // Drawn anew the picture tells itself what it is like: that sentence is not what was asked for.
  const redrawn = ask({ ...at, board: { ...at.board, template: '<tên> màu <màu>, cùng bộ với @[w1]' } }, again(['v1'], 'to hơn'));
  assert.deepEqual(redrawn.files, ['mem/a', 'mem/b', 'v1']);
  assert.match(redrawn.prompt, /^Gấu màu, cùng bộ với Thỏ\. The last reference image is this very item: .* change only this: to hơn\. Casual/);
});

test('four pictures go along at most, and the person hears which are too many', () => {
  const many = board([item('a', { variants: ['v1', 'v2', 'v3', 'v4', 'v5', 'v6'].map((id) => variant(id)) })], { variants: 1 });
  const problem = (what: Ask) => planRequest(many, what, refs(3)).problem;
  const names = (...ids: Id[]) => ids.map((id) => `@[${id}]`).join(' ');
  assert.equal(problem(again(['v1'], names('v2', 'v3', 'v4', 'v5'))), 'Ở đây nhắc được nhiều nhất 3 ảnh bằng @, đang nhắc 4. Bỏ bớt rồi thử lại.');
  assert.equal(problem(again(['v1'], names('v2', 'v3', 'v4'), { area: 'vung-1.png' })), 'Ở đây nhắc được nhiều nhất 2 ảnh bằng @, đang nhắc 3. Bỏ bớt rồi thử lại.');
  assert.equal(problem({ kind: 'new', text: names('v1', 'v2', 'v3', 'v4', 'v5') }), 'Ở đây nhắc được nhiều nhất 4 ảnh bằng @, đang nhắc 5. Bỏ bớt rồi thử lại.');
  assert.equal(problem(again(['v1', 'v2', 'v3'], names('v4', 'v5'), { together: true })), 'Mỗi ảnh mới kèm được nhiều nhất 4 ảnh làm mẫu, đang có 5. Bỏ chọn hoặc nhắc bớt ảnh rồi thử lại.');
  for (const fits of [again(['v1'], names('v2', 'v3', 'v4', 'v1', 'v2')), again(['v1', 'v2', 'v3', 'v4', 'v5'], names('v1', 'v2', 'v6')), again(['v1', 'v2'], names('v3', 'v4', 'v1'), { together: true })]) {
    assert.equal(problem(fits), null, 'each counted once, and every picture by itself');
  }
  assert.match(problem({ kind: 'items', items: ['a'], values: { màu: ['x'] } }) ?? 'none', /none/);
  assert.equal(problem(again(['v1'], 'nơ như @[gone]')), 'Có ảnh được nhắc bằng @ không còn trên board. Xoá chỗ nhắc đó rồi gõ lại.');
  assert.equal(problem(again(['v1'], 'nơ như @ảnh không còn')), problem(again(['v1'], 'nơ như @[gone]')), 'taken up again after it had left the board');
});

test('"reference image 2" is the second file of the request text, whatever became of style, items and sentence since', () => {
  const random = chance(61);
  const any = <T>(list: T[]): T => list[random(list.length)]!;
  const WORDS = ['đổi màu', 'nơ như', 'to hơn', 'cạnh', '<màu>', ','];
  let [seen, counted] = [0, 0];
  for (let round = 0; round < 6000; round++) {
    const ids = ['v1', 'v2', 'w1', 'x1'];
    const words = (marks = true) => Array.from({ length: 1 + random(5) }, () => (random(3) ? any(marks ? WORDS : WORDS.slice(0, 4)) : `@[${any(ids)}]`)).join(' ');
    let at = full({ template: random(2) ? `<tên>, ${words()}, <mô tả>` : '<tên>, <mô tả>', mode: any(['sheet', 'single']), variants: 1 + random(2) });
    const values = { màu: ['đỏ', `như @[${any(ids)}]`].slice(random(2)) };
    const pictures = ids.filter(() => random(2));
    const what = any<Ask>([
      { kind: 'items', items: ['a', 'b', 'c'].filter(() => random(3)), values }, { kind: 'new', text: words(), values },
      { ...again(pictures, words(), { together: Boolean(random(2)), ...(random(2) && { area: 'vung-1.png' }) }), values },
    ]);
    let look = random(5) ? refs(random(4)) : null;
    if (planRequest(at, what, look).problem) continue;
    let made: Request = { ...makeRequest(at, what, look, NOW, 'a') };
    // What may happen before the agent reads the text: another style, other words, other items. Asked for again or not.
    for (let n = random(4); n > 0; n--) {
      const turn = random(5);
      if (turn === 0) look = random(3) ? refs(random(4)) : null;
      if (turn === 1) at = { ...at, board: { ...at.board, template: random(3) ? `<tên>, ${words()}` : '<tên>' } };
      if (turn === 2) at = apply(at, edit(at, any(['a', 'b', 'c']), { name: any(['Gấu to', 'Xe', '']) }) ?? { type: 'add', items: [] });
      if (turn === 3) at = apply(at, remove(at, [any(['a', 'b', 'c'])]) ?? { type: 'add', items: [] });
      if (turn === 4) made = resume({ ...made, shots: made.shots.map((shot) => ({ ...shot, state: any(['waiting', 'failed', 'done']) })) }, at, look);
    }
    const files = sentAlong(requestText(at, made, look, '/p'));
    for (const { file, prompt, wish, from, also, named, area, state } of made.shots) {
      const sent = files.get(file);
      if (!sent) { assert.ok(state !== 'waiting' || [from, ...also, ...named].some((id) => id && !at.items.some(({ variants }) => variants.some((one) => one.id === id)))); continue; }
      const where = `round ${round}\n${prompt}\n${sent}`;
      const nth = (n: string | undefined) => sent[Number(n) - 1];
      assert.ok(sent.length <= 4, where);
      assert.doesNotMatch(prompt, /@\[|<|reference image (0|undefined|NaN)/, where);
      // Each place where the words name a picture has the number of its file.
      const typed = [...wish.matchAll(/@\[(\w+)\]/g)].map(([, id]) => id);
      const said = [...prompt.split(/ (?:Reference images? \d[^.:]* shows? (?:the|other|another) thing|Casual mobile game|The pink line)/)[0]!.replace(/Reference image 1 is this very item, .* inside the outline:|Reference image 1 is/, '')
        .matchAll(/reference image (\d)/g)].map(([, n]) => nth(n));
      if (wish) assert.deepEqual(said, typed, where); else for (const one of said) assert.ok(named.includes(one!), where);
      const [, itself] = /Reference image (\d) is this very item/.exec(prompt) ?? [];
      if (from && !also.length) assert.equal(itself ? nth(itself) : sent.at(-1), from, where);
      if (area) assert.equal(`${nth(/reference image (\d) is the same picture with the part to change outlined/.exec(prompt)?.[1])}.png`, area, where);
      const span = (text: RegExp) => { const [, a, b] = text.exec(prompt) ?? []; return a ? sent.slice(Number(a) - 1, Number(b ?? a)) : null; };
      assert.deepEqual(span(/Reference images? (\d)(?: (?:and|to) (\d))? shows? (?:other|another)/) ?? [], named, where);
      if (also.length) assert.deepEqual(span(/Reference images (\d) (?:and|to) (\d) show the things/) ?? sent.slice(-also.length - 1), [from, ...also], where);
      seen++; counted += Number(said.length > 0);
    }
  }
  assert.ok(seen > 5000 && counted > 2000, `${seen} ${counted}`);
});
