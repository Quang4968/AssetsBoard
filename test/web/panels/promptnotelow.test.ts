/** The line below the text of the box in low and narrow windows, where everything wants the same few px. */
import assert from 'node:assert/strict';
import { act, choose, js, page } from './promptpage.ts';

const LINES = Array.from({ length: 8 }, (_, n) => `dòng ${n + 1}`).join('\n');
/** What is wrong with the box: it scrolls or lies on the bars, or its last row is cut off or covered. */
const wrong = () => js<string[]>(`(() => {
  const [top, box, foot, go] = ['.top', '.prompt', '.prompt-foot', '.prompt-go'].map((at) => document.querySelector(at));
  const [bars, all, row, button] = [top, box, foot, go].map((one) => one.getBoundingClientRect());
  // A press goes through a button that is off.
  go.style.pointerEvents = 'auto';
  const isFree = go.contains(document.elementFromPoint(button.x + button.width / 2, button.y + button.height / 2));
  go.style.pointerEvents = '';
  return [box.scrollHeight > box.clientHeight && 'the box scrolls', all.top < bars.bottom && 'it lies on the bars', row.bottom > Math.min(all.bottom, innerHeight) && 'the last row is cut off', !isFree && 'something lies over the button'].filter(Boolean); })()`);

for (const [width, height, more = ''] of [[1100, 420], [560, 420], [560, 600], [560, 420, '&keys=gemini'], [560, 600, '&keys=gemini']] as const) {
  act(`${width}x${height}${more}: a line below the text is there as a whole or not at all, and the last row stays free`, async () => {
    /** Null: gone. Else how much of the line and of its button is cut off, in px. */
    const cut = () => js<number | null>(`(() => {
      const [frame, ...parts] = ['.prompt-note', '.prompt-note p', '.prompt-note .btn'].map((at) => document.querySelector(at)).filter((one) => one.checkVisibility()).map((one) => one.getBoundingClientRect());
      return !frame || parts[0].left >= frame.right ? null : Math.max(0, ...parts.flatMap((one) => [one.bottom - frame.bottom, frame.top - one.top, one.right - frame.right])); })()`);
    await choose('v1x0');
    await js(`desk.prompt.open('tạo một nhân vật nam, tóc ngắn')`);
    assert.deepEqual([await cut(), await wrong()], [0, []], 'something new');
    await js(`desk.prompt.open(${JSON.stringify(`D:\\Game\\Nhan vat\n${LINES}`)})`);
    assert.deepEqual([await cut(), await wrong()], [0, []], 'a path, and eight lines');
    await js(`desk.prompt.many(store.get().open.items.map(({ id }) => id))`);
    assert.deepEqual([await cut(), await wrong()], [null, []], 'the sentence as it was');
    const ground = await js<number>(`document.querySelector('.prompt-top').offsetHeight`);
    assert.ok(ground <= 46, `the row on top is one line: ${ground}`);
    await js(`document.querySelector('#prompt-text').select()`);
    await page.type('<male>, <mô tả>');
    assert.deepEqual([await cut(), await wrong()], [0, []], 'a sentence without the name, with the values and the table below it');
    await js(`document.querySelector('#prompt-text').select()`);
    await page.type(`<tên>, <mô tả>\n${LINES}`);
    assert.deepEqual([await cut() || null, await wrong()], [null, []], 'the first item as it will be drawn');
  }, `items=40${more}`, [width, height]);
}
