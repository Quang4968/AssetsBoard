/** The window for pasted tables: the column with the number of the first file, and ticking all lines. */
import assert from 'node:assert/strict';
import { act, js, open, page, press, see, words } from './page.ts';

const lines = async (text: string) => {
  await js(`store.setView({ pasting: ${JSON.stringify(text)} })`);
  await see(`document.querySelectorAll('.paste tbody tr').length === ${text.split('\n').length - 1}`, 'the lines');
};
const starts = () => words('.paste tbody .start-cell');

act('the number of the first file is found under each of its names, with accents or without', async () => {
  await open();
  for (const title of ['Số file bắt đầu', 'Số bắt đầu', 'SỐ FILE BẮT ĐẦU (tuỳ chọn)', 'so file bat dau', 'So bat dau', 'Bắt đầu từ']) {
    await lines(`Tên\t${title}\nChậu cây\t4\nHộp nhạc\t`);
    assert.deepEqual([await starts(), (await words('.paste th')).at(-1), await words('.paste-problems')], [['4', '1'], 'Số file bắt đầu', []], title);
  }
  await lines('Tên\tSố file bắt đầu\nChậu cây\t0');
  assert.deepEqual([await words('.paste th'), await words('.paste-problems')],
    [['', 'Mã', 'Tên', 'Mô tả', 'Số ảnh', 'Cỡ'], ['Dòng 2: số file bắt đầu phải là số từ 1 đến 9999. Đã thay bằng giá trị dùng được, hãy xem lại.']], 'the column is there only with a number that says something');
});

act('no title of a column runs into the next one, however narrow the window is', async () => {
  for (const width of [1440, 760, 560]) {
    await open('', width, 800);
    await lines('Mã\tTên\tMô tả\tSố ảnh\tCỡ\tSố file bắt đầu\n601\tChậu cây cảnh\tđất nung\t2\t224\t1204');
    const over = await js(`[...document.querySelectorAll('.paste :is(th, td:last-child)')].filter((cell) => { const text = document.createRange(); text.selectNodeContents(cell);
      const [a, b] = [text.getBoundingClientRect(), cell.getBoundingClientRect()]; return a.left < b.left || a.right > b.right; }).map((cell) => cell.innerText)`);
    assert.deepEqual(over, [], `${width} px`);
  }
});

act('“Chọn hết” ticks every line and none', async () => {
  await open();
  await lines('Mã\tTên\n503\tTách sứ\n521\tChậu cây\n522\tHộp nhạc');
  const all = `.paste [aria-label="Chọn hết"]`;
  assert.deepEqual([await js(`document.querySelector('${all}').indeterminate`), (await words('.paste-foot .main'))], [true, ['Thêm 2 món']]);
  await page.click(all);
  assert.deepEqual(await words('.paste-foot .main'), ['Thêm 3 món']);
  await page.click(all);
  assert.deepEqual([await words('.paste-foot .main'), await js(`document.querySelector('.paste-foot .main').disabled`)], [['Thêm món'], true]);
  await page.click(all);
  await press('Thêm 3 món', '.paste');
  assert.deepEqual(await words('.notice'), ['Đã thêm 3 món. Hoàn tác']);
});
