/** The open box in low and narrow windows, e.g. a pane above a terminal. */
import assert from 'node:assert/strict';
import { act, begin, choose, into, js, page, paste, press, see, ticked } from './promptpage.ts';

const LINES = Array.from({ length: 8 }, (_, n) => `dòng ${n + 1}`).join('\n');
/** What is wrong with the last row: a part of it out of sight, or something that lies over it. And with the box: below the bars, nothing to scroll. */
const wrong = () => js<string[]>(`(() => {
  const [top, box, foot] = ['.top', '.prompt', '.prompt-foot'].map((at) => document.querySelector(at));
  const [bars, all, row] = [top, box, foot].map((one) => one.getBoundingClientRect());
  const wrong = [];
  if (row.bottom > all.bottom || row.bottom > innerHeight || row.top < all.top) wrong.push('the last row is cut off');
  if (all.top < bars.bottom) wrong.push('the box lies on the bars');
  if (box.scrollHeight > box.clientHeight) wrong.push('the box scrolls');
  for (const part of foot.querySelectorAll('.prompt-go, .prompt-sum, .prompt-pick .dd')) {
    if (!part.checkVisibility() || !part.textContent) continue;
    // A press goes through a button that is off.
    part.style.pointerEvents = 'auto';
    const { x, y, width, height } = part.getBoundingClientRect();
    for (const across of [0.1, 0.5, 0.9]) for (const down of [0.2, 0.5, 0.8]) {
      const at = document.elementFromPoint(x + width * across, y + height * down);
      if (!part.contains(at)) wrong.push((at?.className ?? 'nothing') + ' lies over ' + part.className);
    }
    part.style.pointerEvents = '';
  }
  return [...new Set(wrong)]; })()`);

/** `more`: with the row that has an AI write. */
for (const [width, height, more = ''] of [[1100, 420], [900, 460], [560, 420], [560, 600], [1100, 420, '&keys=gemini'], [560, 420, '&keys=gemini'], [560, 600, '&keys=gemini']] as const) {
  act(`${width}x${height}${more}: the last row is whole and free, with one line, with eight, and with a table of 40 items`, async () => {
    await choose('v1x0');
    await begin();
    await page.type('đổi nơ sang màu đỏ');
    assert.deepEqual(await wrong(), [], 'one line');
    await page.type(`\n${LINES}`);
    await page.key('Enter');
    await see('copied.length === 1 && document.querySelector(".notice")', 'the request, and its notice');
    await js(`store.notify('error', 'Chưa lưu được các thay đổi. Đừng đóng Asset Board, nó đang tự thử lại.')`);
    // In a smaller window a card and the open box make way for each other, see low.test.ts.
    if (width >= 1100) await js(`store.setView({ left: 'items' })`);
    await see(`document.querySelectorAll('.notice').length === 2 && document.querySelector('.items-card').checkVisibility() === ${width >= 1100}`, 'notices and a card');
    assert.deepEqual(await wrong(), [], 'eight lines, notices and a card');
    await choose(...Array.from({ length: 8 }, (_, n) => `v${n}x0`));
    await js(`desk.prompt.open(${JSON.stringify(LINES)})`);
    await press('Gộp thành một');
    assert.deepEqual(await wrong(), [], 'eight pictures and a long sentence');
    await js(`desk.prompt.many(store.get().open.items.map(({ id }) => id))`);
    assert.equal((await ticked()).length, 40);
    assert.deepEqual(await wrong(), [], 'the table');
    assert.ok(await js<number>(`document.querySelector('.many-list').clientHeight - document.querySelector('.many thead').offsetHeight`) >= (more && height < 480 ? 28 : 60), 'at least two items show, or one where an AI has a row as well');
    await page.key('ArrowDown');
    await page.type(`\n${LINES}`);
    assert.deepEqual(await wrong(), [], 'the table and eight lines');
  }, `items=40${more}`, [width, height]);
}

act('900x560: the line of a new mark comes into sight, also where the table leaves room for one only', async () => {
  await js(`desk.prompt.many()`);
  await page.type(', tông <màu>');
  await page.type(', nền <kiểu nền>');
  assert.ok(await js(`(() => { const [line, card] = ['.values-line:last-child', '.values'].map((at) => document.querySelector(at).getBoundingClientRect()); return line.top >= card.top && line.bottom <= card.bottom; })()`));
  assert.deepEqual(await wrong(), []);
}, 'items=40', [900, 560]);

for (const [width, height, more = ''] of [[1100, 420], [560, 420], [560, 600], [560, 420, '&keys=gemini'], [560, 600, '&keys=gemini']] as const) {
  act(`${width}x${height}${more}: the same with values, and with values, a table and eight lines at once`, async () => {
    const seen = () => js<number[]>(`['.marks', '.values', '.many-list'].map((at) => document.querySelector(at).clientHeight)`);
    await choose('v1x0');
    await begin();
    await page.type(`<màu>, <dây>\n${LINES}`);
    await into(0);
    await paste(Array.from({ length: 30 }, (_, n) => `màu ${n}`).join('\n'));
    assert.deepEqual(await wrong(), [], 'eight lines, two marks and thirty values');
    await js(`document.querySelector('#prompt-text').focus(); document.querySelector('#prompt-text').setSelectionRange(0, 0)`);
    await page.type('<tên> ');
    await js(`desk.prompt.many(store.get().open.items.map(({ id }) => id)); document.querySelector('.values').scrollTop = 0`);
    assert.equal((await ticked()).length, 40);
    assert.deepEqual(await wrong(), [], 'and the table');
    const [text, values, table] = await seen();
    assert.ok(text! >= 42 && values! >= 44 && table! >= 28, `of each something can be seen: ${text} ${values} ${table}`);
    assert.ok(await js(`(() => { const [field, card] = ['.values-one input', '.values'].map((at) => document.querySelector(at).getBoundingClientRect()); return field.top >= card.top && field.bottom <= card.bottom; })()`), 'a whole field of the values');
  }, `items=40${more}`, [width, height]);
}
