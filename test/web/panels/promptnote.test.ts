/** Which line stands below the text of the box, and when there is none. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { noteFor, type Now } from '../../../src/web/panels/promptnote.ts';
import { example, invitation, lotWords, sum } from '../../../src/web/panels/promptwords.ts';
import { item } from '../../core/sample.ts';

const radio = item('i1', { name: 'Radio cũ', note: 'vỏ gỗ' });
const BATCH: Partial<Now> = { isBatch: true, given: '<tên>, <mô tả>', first: radio, found: 0 };
const note = (words: string, more: Partial<Now> = {}) =>
  noteFor({ words, isBatch: false, given: null, first: null, values: {}, goal: 'each', found: 1, isPart: false, isSent: false, isSure: false, ...more });
const kind = (words: string, more: Partial<Now> = {}) => note(words, more)?.kind ?? null;

test('a path, a link or a file: what cannot be opened, and where the picture goes instead', () => {
  assert.deepEqual(note('D:\\Game\\Nhan vat'), { kind: 'path', button: 'Mở bộ phong cách', text: 'AI không mở được thư mục hay file trên máy bạn. Thả cả thư mục, hoặc ảnh cần theo, vào bộ phong cách thì dùng được.' });
  assert.deepEqual(note('kiếm như https://a.b/c'), { kind: 'link', button: 'Mở bộ phong cách', text: 'AI không mở được link. Tải ảnh về rồi thả vào bộ phong cách.' });
  assert.deepEqual(note('kiếm như kiem.png'), { kind: 'file', button: 'Mở bộ phong cách', text: 'AI không mở được “kiem.png”. Ảnh đã trên canvas thì gõ @ để nhắc, ảnh trên máy thì thả vào bộ phong cách.' });
  assert.equal(kind('<male>, D:\\Art\\x', BATCH), 'path', 'in a batch as well, and before anything else');
  assert.equal(kind('tạo một thanh kiếm, xem https://a.b/c', { isSure: true, isSent: true }), 'link', 'whatever was decided');
});

test('a batch without the name of an item, but with a mark nobody knows', () => {
  assert.deepEqual(note('<male>, <mô tả>', BATCH), { kind: 'unnamed', button: 'Trả lại câu chung',
    text: '<male> không phải tên món trong bảng, nên món nào cũng nhận đúng chữ đó. Chỉ cần một món thì bấm “Gõ mô tả một món” ở trên.' });
  assert.equal(kind('<male>, <mô tả>', { ...BATCH, given: '<male>, <mô tả>' }), 'unnamed', 'also when it stands there since an earlier day');
  assert.equal(kind('<tên> màu <màu>', BATCH), null, 'a mark of their own beside the name is meant');
  assert.equal(kind('<màu>, <mô tả>', { ...BATCH, values: { màu: ['đỏ'] } }), 'sample', 'with a value it is meant too');
});

test('a changed sentence: what becomes of the first ticked item, said without a word about right or wrong', () => {
  assert.deepEqual(note('<tên>, <mô tả>, nhân vật nam như @[v1]', BATCH), { kind: 'sample', button: null, text: '“Radio cũ” sẽ được vẽ theo câu: Radio cũ, vỏ gỗ, nhân vật nam như @[v1]' });
  assert.match(note('<tên>, tông <màu>', { ...BATCH, values: { màu: ['đỏ', 'xanh'] } })!.text, /: Radio cũ, tông đỏ$/);
  assert.equal(kind('<tên>, <mô tả>', BATCH), null, 'nobody has changed it');
  assert.equal(kind('<tên>, to', { ...BATCH, first: null }), null, 'nothing is ticked');
  assert.equal(kind('<mô tả>, to', { ...BATCH, first: item('i2', { name: 'Ô' }) }), null, 'nothing can be drawn of it');
  assert.match(note('<mô tả>, to', { ...BATCH, first: item('i2', { name: ' ', note: 'ô đỏ' }) })!.text, /^Món đánh dấu đầu tiên sẽ được vẽ theo câu: ô đỏ, to$/);
  assert.equal(kind('tạo một <tên>', { ...BATCH, found: 1 }), 'sample', 'never whether something new is meant');
});

test('words that ask for something new while pictures are to be changed, and the other way round', () => {
  const words = 'tạo một nhân vật nam, tóc ngắn';
  assert.deepEqual(note(words), { kind: 'new', button: 'Vẽ thành món mới', text: 'Câu này giống như tả một món mới, không phải sửa ảnh đang chọn.' });
  assert.equal(kind(words, { goal: 'one', found: 2 }), 'new');
  for (const more of [{ goal: 'new' }, { found: 0 }, { isPart: true }, { isSent: true }, { isSure: true }] as Partial<Now>[]) assert.equal(kind(words, more), null, JSON.stringify(more));
  assert.deepEqual(note('đổi nơ sang đỏ', { goal: 'new' }), { kind: 'change', button: 'Vẽ bản mới', text: 'Câu này giống như muốn sửa ảnh đang chọn.' });
  for (const more of [{}, { goal: 'new', found: 0 }, { goal: 'new', isSure: true }] as Partial<Now>[]) assert.equal(kind('đổi nơ sang đỏ', more), null, JSON.stringify(more));
  for (const one of ['đổi nơ sang đỏ', 'vẽ một cái nơ đỏ lên đầu', '', '  ']) assert.equal(kind(one), null, one);
});

test('what the box says of what comes of the words', () => {
  assert.deepEqual([invitation(0), invitation(1), invitation(3)],
    ['Gõ mô tả, @ để nhắc ảnh, <tên> để tạo nhiều món', 'Muốn đổi gì ở ảnh này? Nhấn R. Món mới cùng kiểu: M', 'Muốn đổi gì ở các ảnh này? Nhấn R. Món mới cùng kiểu: M']);
  assert.deepEqual([example(1, 'new'), example(2, 'new'), example(0, 'new')], [...Array(2).fill('Tả món mới, ảnh đang chọn chỉ đi kèm làm mẫu. Ví dụ: kiếm băng, lưỡi xanh trong'), invitation(0)]);
  assert.deepEqual([example(1, 'each'), example(2, 'one'), example(2, 'each'), example(1, 'each', { isPart: true })],
    ['Muốn đổi gì ở ảnh này? Ví dụ: đổi nơ sang màu đỏ', 'Tả ảnh mới, các ảnh đã chọn đi kèm làm mẫu', 'Muốn đổi gì ở các ảnh này?', 'Trong vùng khoanh cần gì? Ví dụ: nơ màu đỏ, có chấm bi']);
  assert.equal(example(1, 'new', { isNext: true }), 'Món kế tiếp là gì? Nhấn ↑ để lấy lại câu vừa gửi');
  assert.deepEqual([4, 1, 0].map(lotWords), ['Cả loạt: một câu chung cho 4 món', 'Cả loạt: đang đánh dấu 1 món', 'Cả loạt: chưa đánh dấu món nào']);
  const plan = { items: [], shots: 2, pictures: 2, minutes: 2, problem: null };
  assert.deepEqual([sum({ kind: 'new', text: 'a', like: ['v1'] }, plan), sum({ kind: 'new', text: 'a' }, plan)], ['Món mới, 2 ảnh, khoảng 2 phút', '2 ảnh, khoảng 2 phút']);
});
