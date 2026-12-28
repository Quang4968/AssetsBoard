/** A whole batch says that it is one, and the way out of it: what becomes of the words, and of the sentence of the board. */
import assert from 'node:assert/strict';
import { act, begin, choose, hold, isOpen, isWriting, js, letGo, page, press, see, text, ticked, words } from './promptpage.ts';

const OWN = '<tên>, <mô tả>';
const SINGLE = 'Gõ mô tả một món';
const lot = async () => (await words('.prompt-lot')).join();
const note = async () => (await words('.prompt-note')).join();
const sentence = () => js<string>('store.get().open.board.template');
const isTable = () => js<boolean>(`document.querySelector('.many').checkVisibility()`);
const many = () => js('desk.prompt.many()');
/** Other words in place of all that stand there, as a hand types them. */
const instead = async (next: string) => { await js(`document.querySelector('#prompt-text').select()`); await page.type(next); };

act('the top row says what the sentence is for, whatever is ticked', async () => {
  await many();
  assert.equal(await lot(), `Cả loạt: một câu chung cho 4 món ${SINGLE}`);
  const ids = await ticked();
  await js(`desk.prompt.many(['${ids[0]}'])`);
  assert.equal(await lot(), `Cả loạt: đang đánh dấu 1 món ${SINGLE}`);
  await page.click(`.many tr[data-id="${ids[0]}"] input`);
  assert.equal(await lot(), `Cả loạt: chưa đánh dấu món nào ${SINGLE}`);
  await press(SINGLE);
  assert.equal(await lot(), '', 'one item is none');
});

act('untouched, the way out brings back the words from before, and the sentence stays', async () => {
  await begin();
  await page.type('gấu trúc bông');
  await page.key('Escape');
  await press('Tạo cả loạt');
  await press(SINGLE);
  assert.deepEqual([await isOpen(), await isTable(), await text(), await isWriting(), await sentence()], [true, false, 'gấu trúc bông', true, OWN]);
});

act('what was typed into the shared sentence is kept for one item, and the board has its sentence back', async () => {
  await many();
  assert.equal(await note(), '', 'nobody has changed anything');
  await instead('<male>, <mô tả>, tóc ngắn');
  assert.equal(await sentence(), '<male>, <mô tả>, tóc ngắn');
  assert.equal(await note(), '<male> không phải tên món trong bảng, nên món nào cũng nhận đúng chữ đó. Chỉ cần một món thì bấm “Gõ mô tả một món” ở trên. Trả lại câu chung');
  await press(SINGLE);
  assert.deepEqual([await text(), await isTable(), await sentence(), await isWriting()], ['male, tóc ngắn', false, OWN, true]);
  await page.key('Enter');
  await see('copied.length === 1', 'the request');
  assert.deepEqual(await js(`store.get().open.requests.at(-1).shots[0].wish`), 'male, tóc ngắn');
});

act('with a picture chosen the one item is a new one like it', async () => {
  await choose('v1x0');
  await js(`desk.prompt.many(['i1'])`);
  await page.type(', nhân vật nam');
  await press(SINGLE);
  assert.deepEqual([await text(), await js(`document.querySelector('.prompt-from .seg [aria-pressed="true"]').textContent`)], ['nhân vật nam', 'Món mới']);
});

act('a batch that began with a mark somebody typed ends with what else was typed', async () => {
  await begin();
  await page.type('kiếm <tên> màu đỏ');
  assert.equal(await isTable(), true);
  await press(SINGLE);
  assert.deepEqual([await text(), await sentence()], ['kiếm màu đỏ', OWN]);
});

act('a broken sentence is mended with one press, also one of an earlier day', async () => {
  await many();
  await instead('<male>, <mô tả>');
  await press('Trả lại câu chung');
  assert.deepEqual([await text(), await sentence(), await note(), await isTable(), await isWriting()], [OWN, OWN, '', true, true]);
  await page.key('Escape');
  await js(`store.setBoard({ template: '<male>, <mô tả>' })`);
  await many();
  assert.match(await note(), /^<male> không phải tên món/);
  await press('Trả lại câu chung');
  assert.deepEqual([await text(), await sentence(), await note()], [OWN, OWN, '']);
});

act('what else was typed into a sentence that is given back waits until the batch is left or sent', async () => {
  await many();
  await instead('<male>, <mô tả>, tóc ngắn, áo giáp bạc');
  await press('Trả lại câu chung');
  assert.equal(await text(), OWN);
  await press(SINGLE);
  assert.equal(await text(), 'male, tóc ngắn, áo giáp bạc');
  await many();
  await page.key('Enter');
  await see('copied.length === 1', 'the batch');
  assert.deepEqual([await isOpen(), await words('.prompt-line'), await sentence()], [false, ['male, tóc ngắn, áo giáp bạc'], OWN]);
});

act('a mark alone is nothing to keep', async () => {
  await many();
  await instead('<male>, <mô tả>');
  await press('Trả lại câu chung');
  await press(SINGLE);
  assert.equal(await text(), '');
});

act('a changed sentence shows what becomes of the first ticked item, with the names of pictures', async () => {
  await many();
  const [first] = await ticked();
  const [name, about] = await js<[string, string]>(`(({ name, note }) => [name, note])(store.get().open.items.find(({ id }) => id === '${first}'))`);
  await page.type(', nhân vật nam, như @Xe gỗ 1');
  assert.equal(await note(), `“${name}” sẽ được vẽ theo câu: ${name}, ${about}, nhân vật nam, như @Xe gỗ 1`);
  assert.equal(await js(`document.querySelector('.prompt-note p').ariaLive`), 'off', 'nobody wants to hear every letter');
  await page.click(`.many tr[data-id="${first}"] input`);
  assert.ok(!(await note()).startsWith(`“${name}”`), 'another one is the first now');
});

act('a way out while the batch is still being written: its request goes out as it was sent, and then the board has its sentence back', async () => {
  await many();
  await page.type(', to');
  await hold();
  await page.key('Enter');
  await see('window.release', 'the request on its way');
  await press(SINGLE);
  assert.equal(await text(), 'to');
  await instead('gấu trúc');
  await page.key('Enter', { mods: process.platform === 'darwin' ? 'meta' : 'ctrl' });
  await letGo();
  await see('copied.length === 2', 'both requests');
  assert.deepEqual([await sentence(), await js(`store.get().open.requests.at(-2).shots[0].prompt.includes(', to')`), await js(`store.get().open.requests.at(-1).shots[0].wish`)], [OWN, true, 'gấu trúc']);
});

act('in a window that only looks the way out leaves the table and changes nothing', async () => {
  const before = await js('disk.log.length');
  await many();
  await press(SINGLE);
  assert.deepEqual([await isTable(), await sentence(), await js('disk.log.length')], [false, OWN, before]);
}, 'reading');

act('where an AI may write, the table says where its words go, and lights them up when they come', async () => {
  await js('desk.prompt.many(store.get().open.items.map(({ id }) => id))');
  assert.deepEqual([await words('.many th'), await js(`document.querySelector('.prompt-ask button').title`)],
    [['', 'Mã', '<tên>', '<mô tả>, AI viết vào cột này', 'Cỡ'], 'Viết mô tả của từng món vào bảng, câu ở trên giữ nguyên']);
  const lit = () => js<number>(`[...document.querySelectorAll('.many td')].filter((one) => one.getAnimations().length).length`);
  assert.equal(await lit(), 0);
  await press('Nhờ Gemini tả 5 món');
  await see(`store.get().notices.at(-1)?.text === 'Gemini đã viết mô tả của 5 món vào bảng.'`, 'the notice');
  assert.equal(await lit(), 5);
}, 'keys=gemini&items=5');

act('where none may, the column has its plain name', async () => {
  await many();
  assert.deepEqual(await words('.many th'), ['', 'Mã', '<tên>', '<mô tả>', 'Cỡ']);
});

act('below the rules of a style stands that a path or a link is passed over, as long as there is one', async () => {
  const places = () => js<string>(`document.querySelector('.style-places').textContent`);
  await js(`store.setView({ right: 'style' })`);
  assert.equal(await places(), '');
  await page.click('#style-rules');
  await page.type(' D:\\Game\\Items');
  assert.equal(await places(), 'AI không mở được đường dẫn hay link nên bỏ qua chỗ này. Thả ảnh hoặc cả thư mục vào khung này thì dùng được.');
  for (let n = 0; n < 14; n++) await page.key('Backspace');
  assert.equal(await places(), '');
});
