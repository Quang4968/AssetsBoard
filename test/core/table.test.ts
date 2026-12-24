import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newItem } from '../../src/core/board.ts';
import { readTable, rowOf } from '../../src/core/table.ts';

/** Rows as code | name | note | wanted | size | start, short of what has its usual value. Then the problems. */
function read(text: string): string[] {
  const { rows, problems } = readTable(text);
  const lines = rows.map(({ code, name, note, wanted, size, start }) =>
    [code, name, note, wanted > 1 ? `${wanted}x` : '', size ? `${size}px` : '', start > 1 ? `#${start}` : ''].join('|').replace(/\|+$/, ''));
  return [...lines, ...problems];
}

const TITLES = 'Tiêu đề dùng được: Mã, Tên, Mô tả, Số ảnh, Cỡ, Số file bắt đầu.';
/** What one row under these titles is read as. */
const under = (titles: string, ...cells: string[]) => read(`${titles.replaceAll(' | ', '\t')}\n${cells.join('\t')}`);

test('cells copied from a spreadsheet, with a header in any order', () => {
  const header = 'STT\tMô tả\tTÊN MÓN\tMã\tSố lượng\tCỡ (px)\tBắt đầu';
  assert.deepEqual(read(`${header}\n1\tnâu\tGấu bông\t60\t2\t224\t14\n2\t\tBình\t61\t\t\t\n`), ['60|Gấu bông|nâu|2x|224px|#14', '61|Bình']);
  assert.deepEqual(read('name\tid\tdescription\tqty\tsize\tstart\nBear\tA1\tbrown\t3\t64\t2'), ['A1|Bear|brown|3x|64px|#2']);
  assert.deepEqual(read('Tên\tGhi chú\tMàu sắc\nGấu\tngồi\tnâu\nXe\t\tđỏ'), ['|Gấu|ngồi, nâu', '|Xe|đỏ'], 'two columns that describe');
  assert.deepEqual(read('Item\tTên\nI7\tGấu')[0], '|Gấu', 'the surer of two names');
});

test('titles as people write them', () => {
  assert.deepEqual(under('Mã | Tên | Mô tả | Số lượng ảnh | Kích cỡ', '60', 'Gấu', 'nâu', '2', '224'), ['60|Gấu|nâu|2x|224px']);
  assert.deepEqual(under('STT | ID | Tên đồ vật | Đặc điểm', '1', '60', 'Gấu', 'nâu'), ['60|Gấu|nâu']);
  const sizes = ['Kích thước (px)', 'Size (px)', 'KÍCH THƯỚC [w x h]', 'Cỡ:', 'kich co', 'Kích thước/Size', 'Kích thước ảnh'];
  for (const size of sizes) assert.deepEqual(under(`Tên | ${size}`, 'Gấu', '224'), ['|Gấu|||224px'], size);
  const notes = ['Màu', 'màu sắc', 'Miêu tả', 'Chất liệu', 'Mô tả\nchi tiết', 'Mo ta', 'Description'];
  for (const note of notes) assert.deepEqual(under(`Tên | "${note}"`, 'Gấu', 'nâu'), ['|Gấu|nâu'], note);
  assert.deepEqual(under('Mã / Code | Tên / Name | Số ảnh (cần)', '60', 'Gấu', '2'), ['60|Gấu||2x']);
  const long = under('Mã | Tên đồ dùng trong phòng | Mô tả cho hoạ sĩ | Cỡ xuất ra', '60', 'Gấu', 'nâu', '224');
  assert.deepEqual(long, ['60|Gấu|nâu||224px'], 'known by their beginning');
  assert.deepEqual(under('Tên trong game | Mô tả cho hoạ sĩ', 'Gấu', 'nâu'), ['|Gấu|nâu']);
  assert.deepEqual(under('Ma | Ten trong game', '60', 'Gấu'), ['60|Gấu'], 'without accents');
  assert.deepEqual(under('Tên/Name | Màu/Color', 'Gấu', 'nâu'), ['|Gấu|nâu']);
});

test('columns nobody reads are named, with the titles that work', () => {
  const two = under('Mã | Tên | Phân loại | Màu | Phòng', '60', 'Gấu', 'đồ chơi', 'nâu', 'ngủ');
  assert.deepEqual(two, ['60|Gấu|nâu', `Không dùng cột “Phân loại” và “Phòng”. ${TITLES}`]);
  const alike = under('Tên | Tên file | Mẫu', 'Gấu', 'gau.png', 'xem link');
  assert.deepEqual(alike, ['|Gấu', `Không dùng cột “Tên file” và “Mẫu”. ${TITLES}`], 'a second name, and a word that only looks like “màu”');
  const nothing = 'nothing is lost with a column that only counts, or with an empty one';
  for (const count of ['STT', 'No.', '#', 'Thứ tự']) assert.deepEqual(under(`${count} | Tên | Phòng`, '1', 'Gấu', ''), ['|Gấu'], nothing);
  const some = read('Tên (trong game)\tPhòng\nGấu\t\nXe\tngủ');
  assert.deepEqual(some, ['|Gấu', '|Xe', `Không dùng cột “Phòng”. ${TITLES}`], 'also when only some rows have something in it');
  const untitled = under('Mã | Tên |  | Số ảnh', '60', 'Gấu', 'nâu', '2', 'mềm');
  assert.deepEqual(untitled, ['60|Gấu||2x', `Không dùng cột thứ 3 (chưa có tiêu đề) và thứ 5 (chưa có tiêu đề). ${TITLES}`]);
  assert.deepEqual(read('Mã,Tên,Phân loại,Mô tả\n60,Gấu,đồ chơi,nâu'), ['60|Gấu|nâu', `Không dùng cột “Phân loại”. ${TITLES}`]);
  const nameless = 'Bảng này không có cột tên món. Đặt tiêu đề cột đó là “Tên” rồi dán lại.';
  for (const titles of ['STT | Đồ dùng | Ghi chú', 'ID | Đồ dùng | Ghi chú', 'ID | Đồ dùng | STT']) {
    assert.deepEqual(under(titles, '1', 'Gấu', 'nâu').slice(0, 2), [nameless, `Không dùng cột “Đồ dùng”. ${TITLES}`], titles);
  }
});

test('an item that only looks like a title stays an item', () => {
  const rows = [
    ['Gấu bông', 'nâu'], ['Tên lửa', 'nhựa'], ['Tên lửa', 'màu đỏ'], ['Mã tấu', 'cỡ lớn'], ['Cờ', 'đỏ'], ['Ma', 'trắng'], ['Mẫu vải', 'chất liệu mềm'],
    ['Món quà', 'màu hồng'],
  ];
  assert.deepEqual(read(rows.map((cells) => cells.join('\t')).join('\n')), rows.map((cells) => `|${cells.join('|')}`));
  for (const cells of rows) assert.deepEqual(read(`${cells.join('\t')}\nXe\txanh`), [`|${cells.join('|')}`, '|Xe|xanh'], 'also in the first line');
  assert.deepEqual(read('Tên lửa\tMàu đỏ\t2\t224\nXe\tXanh\t1\t128'), ['|Tên lửa|Màu đỏ|2x|224px', '|Xe|Xanh||128px']);
  for (const size of ['224', '224x200', '224 px']) {
    assert.deepEqual(read(`Mã\tTên lửa\t${size}\nXe\tto\t128`)[0], '|Mã|Tên lửa||224px', 'in a line with numbers the beginning of a title says nothing');
  }
  assert.deepEqual(read('Tên lửa, nhựa\nMàu nước, hộp gỗ'), ['|Tên lửa|nhựa', '|Màu nước|hộp gỗ']);
  const late = ['Gấu', 'Xe', 'Bình', 'Tách', 'Khăn', 'Tên', 'Đèn'].map((name) => `${name}\tMô tả`);
  assert.equal(read(late.join('\n')).length, 7, 'titles stand at the top');
});

test('a cell with line breaks, tabs around it and doubled quotes', () => {
  assert.deepEqual(read('Tên\tMô tả\tSố ảnh\n"Gấu\nbông"\t"nâu\n- nơ ""xanh"""\t2\nBình\ttrong\t1\n'), ['|Gấu bông|nâu, nơ "xanh"|2x', '|Bình|trong']);
  assert.deepEqual(read('Tên\tMô tả\r\n"Gấu"\t"nâu\r\nđậm"\r\nBình\t\r\n'), ['|Gấu|nâu, đậm', '|Bình'], 'from Excel on Windows');
  assert.deepEqual(read('Gấu\tnâu\rBình\ttrong\r'), ['|Gấu|nâu', '|Bình|trong'], 'from an old Excel on a Mac');
  assert.deepEqual(read('"Gấu" to\tnâu\n"Bình\ttrong\nMàn 24"\tđen'), ['|"Gấu" to|nâu', '|"Bình|trong', '|Màn 24"|đen'], 'loose quotes are only signs');
});

test('a title above the header and lines that only hold a number are left out', () => {
  assert.deepEqual(read('DANH SÁCH ĐỒ CHƠI\t\t\n\t\t\nSTT\tTên\tMô tả\n1\tGấu\t-\n2\t\t\n3\t\t\n'), ['|Gấu']);
});

test('tables without a header', () => {
  assert.deepEqual(read('60\tGấu bông\tnâu\t2\t224\n61\tBình\ttrong\t1\t512'), ['60|Gấu bông|nâu|2x|224px', '61|Bình|trong||512px']);
  assert.deepEqual(read('IT_01\tGấu\nIT_02\tBình'), ['IT_01|Gấu', 'IT_02|Bình']);
  assert.deepEqual(read('Gấu bông\tnâu\nXe 2\tđỏ'), ['|Gấu bông|nâu', '|Xe 2|đỏ'], 'names are no codes');
  assert.deepEqual(read('1\t60\tGấu\n2\t61\tBình'), ['60|Gấu', '61|Bình'], 'line numbers, then codes');
  assert.deepEqual(read('\tGấu\t\t2\n\tBình\t\t1'), ['|Gấu||2x', '|Bình'], 'empty columns do not count');
  assert.deepEqual(read('Gấu bông\t\nBình hoa\t'), ['|Gấu bông', '|Bình hoa']);
});

test('CSV files with a header', () => {
  assert.deepEqual(read('\uFEFFMã,Tên,Mô tả,Số ảnh\r\n60,Gấu,"nâu, to ""hai"" mét",2\r\n61,Bình,,\r\n'), ['60|Gấu|nâu, to "hai" mét|2x', '61|Bình']);
  assert.deepEqual(read('ten;mo ta;size\nGấu;nâu, đeo nơ;1.024\nBình;;;;'), ['|Gấu|nâu, đeo nơ||1024px', '|Bình']);
  assert.deepEqual(read('Tên, mô tả, số ảnh\nGấu, nâu, đeo nơ, 2\nBình, trong, 1'), ['|Gấu|nâu, đeo nơ|2x', '|Bình|trong'], 'commas nobody put in quotes');
  assert.deepEqual(read('Mã,Tên\n60,Gấu bông, nâu'), ['60|Gấu bông, nâu']);
});

test('a plain list', () => {
  assert.deepEqual(read('Gấu bông, nâu, đeo nơ\nBình - trong\n\nTách: trắng, viền vàng\nPhới đánh trứng'),
    ['|Gấu bông|nâu, đeo nơ', '|Bình|trong', '|Tách|trắng, viền vàng', '|Phới đánh trứng']);
  assert.deepEqual(read('1. Gấu\n2) Bình\n- Xe\n• Tách\n1.5 lít nước'), ['|Gấu', '|Bình', '|Xe', '|Tách', '|1.5 lít nước']);
  assert.deepEqual(read('Xe tỉ lệ 1:24, đỏ\nChai 1,5 lít\nGấu (nâu, to)\nBàn-ghế'), ['|Xe tỉ lệ 1:24|đỏ', '|Chai 1,5 lít', '|Gấu (nâu, to)', '|Bàn-ghế']);
  assert.deepEqual(read('60 - Gấu - nâu\n61, Bình'), ['60|Gấu|nâu', '61|Bình'], 'a number of its own in front is the code');
  assert.deepEqual(read('Tên món\nGấu, nâu\n"Bình\ntrong"'), ['|Gấu|nâu', '|Bình|trong'], 'one column with its title');
  assert.deepEqual(read('•\tGấu, nâu\n•\tBình'), ['|Gấu|nâu', '|Bình'], 'bullets from Word');
  assert.deepEqual(read('1.\tGấu\tnâu\n2.\tBình\ttrong'), ['|Gấu|nâu', '|Bình|trong']);
  assert.deepEqual(read('Gấu\u200b'.normalize('NFD')), ['|Gấu'], 'letters are joined as everywhere else');
});

test('sizes and numbers as people write them', () => {
  const sizes = ['224', '224 px', '224x200', '200 × 224px', '1.024', '1,024', '224.0', '8', '-', ''];
  const { rows } = readTable(`Tên\tCỡ\n${sizes.map((size) => `a\t${size}`).join('\n')}`);
  assert.deepEqual(rows.map(({ size }) => size), [224, 224, 224, 224, 1024, 1024, 224, 8, null, null]);
  assert.deepEqual(read('Tên\tSố ảnh\tTừ số\na\t2 ảnh\t#14'), ['|a||2x||#14']);
});

test('what cannot be used is said once, with the line numbers', () => {
  assert.deepEqual(read('Mã\tTên\tSố ảnh\tCỡ\n60\t\t\t\n61\tBình\tnhiều\tto\n62\t\t\t\n63\tXe\t50\t5\n64\tTách\t0\t9000'), [
    '61|Bình', '63|Xe||20x', '64|Tách|||4096px',
    'Dòng 2 và 4 không có tên nên bị bỏ qua.',
    'Dòng 3, 5 và 6: số ảnh cần phải là số từ 1 đến 20. Đã thay bằng giá trị dùng được, hãy xem lại.',
    'Dòng 3, 5 và 6: cỡ phải là số từ 8 đến 4096. Đã thay bằng giá trị dùng được, hãy xem lại.',
  ]);
  assert.deepEqual(read('Mã\tMô tả\n60\tnâu'), ['Bảng này không có cột tên món. Đặt tiêu đề cột đó là “Tên” rồi dán lại.']);
  assert.deepEqual(read('Mã\tTên\n'), ['Không tìm thấy món nào trong phần vừa dán.']);
  assert.deepEqual(read(' \n\t\n'), []);
});

test('at most 500 rows', () => {
  const { rows, problems } = readTable(Array.from({ length: 512 }, (_, i) => `Món ${i + 1}, x`).join('\n'));
  assert.deepEqual([rows.length, rows.at(-1)!.name], [500, 'Món 500']);
  assert.deepEqual(problems, ['Mỗi lần thêm được nhiều nhất 500 món. Còn 12 món phía sau, hãy dán tiếp phần đó.']);
  assert.deepEqual(readTable(Array.from({ length: 500 }, () => 'a').join('\n')).problems, []);
});

test('one item in the words of the person', () => {
  const said = (text: string) => { const { name, note } = rowOf(text); return note ? `${name} | ${note}` : name; };
  const texts: [text: string, name: string][] = [
    ['gấu bông, nâu, đeo nơ', 'Gấu bông | nâu, đeo nơ'], ['Gấu bông', 'Gấu bông'], ['đèn bàn - chân gỗ', 'Đèn bàn | chân gỗ'], ['Tách sứ: trắng', 'Tách sứ | trắng'],
    ['Gấu bông nâu. Đeo nơ xanh, ngồi.', 'Gấu bông nâu | Đeo nơ xanh, ngồi'], ['Gấu bông, nâu. Đeo nơ!', 'Gấu bông | nâu. Đeo nơ'], ['Gấu bông.', 'Gấu bông'],
    [' gấu bông\n- nâu\n- đeo nơ ', 'Gấu bông | nâu, đeo nơ'], [', nâu', 'Nâu'], ['- xe gỗ', 'Xe gỗ'],
    ['Chai 1.5 lít, xanh', 'Chai 1.5 lít | xanh'], ['Xe tỉ lệ 1:24', 'Xe tỉ lệ 1:24'], ['ấm nước'.normalize('NFD'), 'Ấm nước'.normalize('NFD')],
    ['một hai ba bốn năm sáu', 'Một hai ba bốn năm sáu'],
    ['một cái ghế gỗ cũ sơn xanh đã bong. Có đệm.', 'Một cái ghế gỗ cũ | một cái ghế gỗ cũ sơn xanh đã bong. Có đệm.'],
  ];
  for (const [text, name] of texts) assert.equal(said(text), name);
  const { code, wanted, size, start } = rowOf('Gấu');
  assert.deepEqual([code, wanted, size, start], ['', 1, null, 1]);
  assert.deepEqual([newItem(rowOf('Gấu, nâu'), 'n0')].map(({ name, note }) => [name, note]), [['Gấu', 'nâu']]);
});
