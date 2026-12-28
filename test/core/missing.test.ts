/** Pictures whose file is not there: which files a board needs, what a person reads about those that are missing, and what cannot be done without them. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { aboutPicture, arrived, vanished } from '../../src/core/decisions.ts';
import { planExport } from '../../src/core/export.ts';
import { causeOf, filesIn, lacking, lackReason, lackText, lostText, settledText } from '../../src/core/missing.ts';
import { isGivenUp, planRequest, resume } from '../../src/core/request.ts';
import type { BoardFull, Item, Missing, Request } from '../../src/shared/types.ts';
import { LATER, NOW, board, item, picked, request, shot, variant } from './sample.ts';

const gone = (id: string, original: string | null = null, hasSmall = true): Missing => ({ file: `${id}.png`, hasSmall, original });
const bears = (): Item[] => [
  item('gau', { name: 'Gấu bông', code: '7', wanted: 9, variants: ['g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'g7'].map((id, n) => picked(id, n + 1)) }),
  item('voi', { name: '', code: '8', variants: [variant('v1')] }),
];
const having = (missing: Missing[], requests: Request[] = [], items = bears()): BoardFull => ({ ...board(items, {}, requests), missing });
const AREA = 'vung-abc.png';
const outlined = (file: string, state: Parameters<typeof shot>[2]) => shot(file, ['gau'], state, { from: 'g1', wish: 'nơ đỏ', area: AREA });

test('a board needs its pictures, and outlined parts only as long as this machine still waits for what they are for', () => {
  const items = [item('a', { variants: [variant('x'), variant('y', { state: 'rejected' })] }), item('b', { variants: [variant('z', { file: 'X.png' })] })];
  const files = (state: Parameters<typeof shot>[2], elsewhere: string[] = []) => filesIn(items, [request('R001', [outlined('R001-s01', state), shot('R001-s02', ['a'], 'waiting')])], elsewhere);
  const pictures = ['x.png', 'y.png', 'X.png'];
  for (const state of ['waiting', 'failed'] as const) assert.deepEqual(files(state), [...pictures, AREA, 'vung-abc-trong.png'], state);
  for (const state of ['done', 'cancelled'] as const) assert.deepEqual(files(state), pictures, state);
  assert.deepEqual(files('waiting', ['R001']), pictures, 'Git knows nothing of them, so another machine never has them');
});

test('the sentence says which pictures lack their file, and what helps', () => {
  const full = having([gone('g2', 'x-R001-s01.png'), gone('g3'), gone('g4'), gone('g5'), gone('g6'), gone('v1')]);
  const say = (...ids: string[]) => lackText(full, ids, 'lưu PNG');
  assert.equal(say('g1', 'g7'), null);
  assert.equal(say('g1', 'g2', 'g2'), 'Bản 2 của “Gấu bông” thiếu file ảnh nên chưa lưu PNG được. Bấm Khôi phục ảnh trên ảnh đó rồi làm lại.');
  assert.equal(say('v1', 'g2'), 'Bản 1 của món thứ 2 và bản 2 của “Gấu bông” thiếu file ảnh nên chưa lưu PNG được. Bấm Khôi phục ảnh trên các ảnh đó rồi làm lại.');
  assert.equal(say('g3'), 'Bản 3 của “Gấu bông” thiếu file ảnh nên chưa lưu PNG được. File có thể đang tải về, có file thì ảnh tự hiện. Không thấy về thì nhấn N trên ảnh đó để vẽ bản khác.');
  assert.match(say('g2', 'g3', 'g4', 'g5', 'g6')!, /^Bản 2 của “Gấu bông”, bản 3 của “Gấu bông”, bản 4 của “Gấu bông” và 2 ảnh khác thiếu/);
  assert.deepEqual(lacking(full, ['g3', 'g1', 'g2', 'g3', 'nobody']).map(({ variant: { id } }) => id), ['g3', 'g2'], 'each once, in the order that was asked');
  assert.equal(settledText(full, ['g1']), null);
  assert.equal(settledText(full, ['g2']), 'Đã chốt, nhưng bản 2 của “Gấu bông” thiếu file ảnh nên chưa xuất được. Bấm Khôi phục ảnh trên ảnh đó.');
  assert.equal(settledText(full, ['g3']), 'Đã chốt, nhưng bản 3 của “Gấu bông” thiếu file ảnh nên chưa xuất được. Nhấn N trên ảnh đó để vẽ bản khác.');
  assert.match(lostText(gone('g2', 'x')), /^Thiếu file g2\.png .*Không thấy về thì bấm Khôi phục ảnh, board cắt lại từ ảnh AI đã trả về\.$/);
  assert.match(lostText(gone('g3')), /^Thiếu file g3\.png .*Không thấy về thì nhấn N để vẽ bản khác\.$/);
});

test('a redraw, an example and a picture that is only named are refused before anything is made, a picture that is there is not', () => {
  const full = having([gone('g2', 'x')]);
  const again = (pictures: string[], wish = 'nơ đỏ', together = false) => planRequest(full, { kind: 'again', pictures, wish, together }, null).problem;
  const why = 'Bản 2 của “Gấu bông” thiếu file ảnh nên chưa vẽ từ ảnh đó được. Bấm Khôi phục ảnh trên ảnh đó rồi làm lại.';
  assert.equal(again(['g1']), null);
  for (const problem of [again(['g2']), again(['g1', 'g2']), again(['g1', 'g2'], 'chung khay', true), again(['g1'], 'như @[g2]'), planRequest(full, { kind: 'new', text: 'gấu trúc', like: ['g2'] }, null).problem]) assert.equal(problem, why);
  assert.equal(planRequest(full, { kind: 'items', items: ['gau'] }, null).problem, null, 'more of the same item needs no file');
});

test('why something that failed cannot go on is kept with it, and everything else goes on', () => {
  const shots = [
    shot('R001-s01', ['gau'], 'failed', { from: 'g2', wish: 'nơ đỏ', reason: 'Bận' }), shot('R001-s02', ['gau'], 'waiting', { from: 'g1', named: ['g3'], wish: 'như @[g3]' }),
    outlined('R001-s03', 'waiting'), shot('R001-s04', ['gau'], 'failed', { from: 'g7', wish: 'nơ xanh', reason: 'Bận' }), shot('R001-s05', ['gau'], 'waiting', { from: 'g2', wish: 'to' }),
  ];
  const full = having([gone('g2', 'x'), gone('g3'), { file: 'vung-abc-trong.png', hasSmall: false, original: null }], [request('R001', shots)]);
  const next = resume(full.requests[0]!, full, null, undefined, { drawing: ['R001-s05.png'] }).shots;
  const [first, named, area] = [
    'Thiếu file ảnh gửi kèm: bản 2 của “Gấu bông”. Có lại file đó thì thử lại được.', 'Thiếu file ảnh gửi kèm: bản 3 của “Gấu bông”. Có lại file đó thì thử lại được.',
    'Không còn file của vùng đã khoanh. Mở Sửa ảnh, khoanh lại vùng đó rồi nhờ vẽ lại.',
  ];
  assert.deepEqual(next.map(({ state, reason, tries }) => [state, reason, tries]), [
    ['failed', first, undefined], ['failed', named, undefined], ['failed', area, undefined], ['waiting', null, 1], ['waiting', null, undefined],
  ], 'one that is being drawn right now is left alone');
  // The file is back.
  assert.deepEqual(resume({ ...full.requests[0]!, shots: next }, { ...full, missing: [] }, null).shots.map(({ state, tries }) => [state, tries]), [['waiting', 1], ['waiting', 1], ['waiting', 1], ['waiting', 1], ['waiting', undefined]]);
  const based = shot('R001-s01', ['gau'], 'failed', { base: 'kho-1.png', samples: [], from: 'g2' });
  assert.equal(lackReason(full, based, ['kho-1.png']), 'Thiếu file khuôn chung của ảnh này. Có lại file đó thì thử lại được, hoặc bỏ chờ rồi tạo yêu cầu mới.', 'before anything else');
  assert.equal(lackReason(full, based, ['kho-2.png']), first);
});

test('an export names each settled picture without its file, the first five of them, and leads to it', () => {
  const full = having(['g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'g7', 'v1'].map((id) => gone(id)));
  const { lines, problems } = planExport(full);
  assert.equal(lines.length, 7, 'the files it would write are named all the same');
  assert.deepEqual(problems[1], { text: 'Bản 2 của “Gấu bông” thiếu file ảnh. Nhấn N để vẽ bản khác, hoặc chốt bản khác.', itemId: 'gau', pictureId: 'g2' }, 'nothing is left to restore it from');
  assert.match(planExport(having([{ ...gone('g2'), original: 'x.png' }])).problems[0]!.text, /thiếu file ảnh\. Khôi phục ảnh, hoặc chốt bản khác\.$/);
  assert.deepEqual(problems.map(({ pictureId }) => pictureId), ['g1', 'g2', 'g3', 'g4', 'g5', undefined]);
  assert.deepEqual(problems.at(-1), { text: 'Còn 2 ảnh nữa cũng thiếu file.', itemId: null });
  assert.deepEqual(planExport(having([gone('v1')])).problems, [], 'nobody has settled on that one');
});

test('whether somebody has given up on all that was still to come', () => {
  const at = (...states: Parameters<typeof shot>[2][][]) => board([item('a')], {}, states.map((all, n) => request(`R00${n + 1}`, all.map((state, k) => shot(`R00${n + 1}-s0${k + 1}`, ['a'], state)))));
  const is = (before: BoardFull, now: BoardFull, ...ids: string[]) => isGivenUp(before, now, ids);
  assert.equal(is(at(['failed', 'waiting']), at(['cancelled', 'cancelled']), 'R001'), true);
  assert.equal(is(at(['failed', 'waiting']), at(['cancelled', 'done']), 'R001'), true, 'one came just then');
  assert.equal(is(at(['failed', 'waiting']), at(['cancelled', 'waiting']), 'R001'), false, 'one is still to come');
  assert.equal(is(at(['waiting']), at(['done']), 'R001'), false, 'all of it has come');
  assert.equal(is(at(['cancelled']), at(['cancelled']), 'R001'), false, 'it was over long before');
  assert.equal(is(at(['cancelled', 'waiting']), at(['cancelled', 'done']), 'R001'), false, 'the other one was given up long before');
  assert.equal(is(at(['failed'], ['failed']), at(['cancelled'], ['failed']), 'R001', 'R002'), false);
  assert.equal(is(at(['failed'], ['failed']), at(['cancelled'], ['failed']), 'R001'), true, 'another request has nothing to do with it');
});

test('the log hears once what has gone, with names of files and never a place', () => {
  assert.equal(causeOf([gone('g1', '20261228-095512-R001kqvm-s01.png'), gone('g2', null, false)]), 'thiếu g1.png (ảnh nhỏ: còn, ảnh gốc: còn); g2.png (ảnh nhỏ: không, ảnh gốc: không)');
  const many = causeOf(['g1', 'g2', 'g3', 'g4', 'g5', 'g6', 'g7'].map((id) => gone(id)));
  assert.match(many, /g5\.png \([^)]+\) và 2 file khác$/);
  assert.doesNotMatch(many, /g6|[/\\]/);

  const about = { styles: [], now: LATER };
  const [there, lost] = [having([]), having([gone('g2', 'x'), gone('g3')])];
  const [row, ...others] = vanished(there, lost, about);
  assert.deepEqual(others, []);
  assert.deepEqual([row!.kind, row!.what, row!.board, row!.item, row!.count, row!.after, row!.cause], ['error', 'Mất file ảnh', 'Đồ chơi', 'Gấu bông', 2, 3600, causeOf(lost.missing)]);
  assert.deepEqual([vanished(lost, lost, about), vanished(lost, there, about), vanished(lost, having([gone('g3')]), about)], [[], [], []], 'what came back, or was gone before, is no news');
  assert.deepEqual(vanished(having([], [], [bears()[1]!]), lost, about), [], 'an item that came with Git before its pictures has lost none');
  const again = (now: string) => vanished(there, lost, { ...about, now })[0]!.once;
  assert.equal(row!.once, again(LATER.replace(':00.000', ':42.000')));
  assert.notEqual(row!.once, again('2026-12-23T10:01:00.000Z'), 'gone once more later is news');
  const opened = (now: string) => vanished(null, lost, { ...about, now })[0]!;
  assert.deepEqual([opened(LATER).what, opened(LATER).count, opened(LATER).after], ['Thiếu file ảnh lúc mở board', 2, undefined]);
  assert.equal(opened(LATER).once, opened(NOW).once, 'once a day');
  assert.notEqual(opened(LATER).once, opened('2026-12-24T10:00:00.000Z').once);
});

test('a try that failed is told with the files it lacks, and a decision about such a picture says so', () => {
  const at = (state: 'waiting' | 'failed') => having([gone('g2')], [request('R001', [shot('R001-s01', ['gau'], state, { from: 'g2', wish: 'to', reason: state === 'failed' ? 'Hỏng' : null })])]);
  const [row] = arrived(at('waiting'), at('failed'), { styles: [], now: LATER });
  assert.equal(row!.cause, 'thiếu g2.png (ảnh nhỏ: còn, ảnh gốc: không)');
  const full = at('failed');
  const [bear] = full.items;
  const more = (n: number) => aboutPicture(full, bear!, bear!.variants[n]!, { styles: [], now: LATER }).more;
  assert.deepEqual([/thiếu file ảnh/.test(more(1)!), /thiếu file ảnh/.test(more(0)!)], [true, false]);
});
