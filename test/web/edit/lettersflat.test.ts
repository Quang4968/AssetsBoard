/** How letters look: laid into the picture when it is saved, and on the table at every zoom. */
import assert from 'node:assert/strict';
import { act, js, middle, open, page, press, see } from '../page.ts';
import { stage } from './movestage.ts';

/** Lays letters into the picture of the stage. What comes of it is `made` on the page. Of each line only what is not usual is told. */
const flat = (...lines: object[]) => js<{ width: number; height: number; isSame: boolean }>(`(() => {
  const usual = { text: 'Chữ', x: 120, y: 80, size: 40, colour: '#c9573c', outline: true, turn: 0 };
  window.made = stage.flat({ picture: stage.first.picture, words: ${JSON.stringify(lines)}.map((line) => ({ ...usual, ...line })) });
  return { width: made.width, height: made.height, isSame: made === stage.first.picture };
})()`);
/** On the page: the box around everything in a picture that is not as in another one, which begins there at \`left\`, \`top\`. */
const boxOfInk = (left: number, top: number) => js<number[]>(`(() => {
  const { picture } = stage.first;
  const box = [1e9, 1e9, 0, 0];
  for (let y = 0; y < made.height; y++) for (let x = 0; x < made.width; x++) {
    const [u, v] = [x - ${left}, y - ${top}];
    const isIn = u >= 0 && v >= 0 && u < picture.width && v < picture.height;
    const same = [0, 1, 2, 3].every((c) => made.data[(y * made.width + x) * 4 + c] === (isIn ? picture.data[(v * picture.width + u) * 4 + c] : 0));
    if (!same) { box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x + 1); box[3] = Math.max(box[3], y + 1); }
  }
  return box;
})()`);

act('without letters the picture is the very same one', async () => {
  await stage();
  assert.deepEqual([(await flat()).isSame, (await flat({ text: ' ' })).isSame, (await flat({ text: '.' })).isSame], [true, true, false]);
});

act('letters are in it in their colour with a white line around them, and everywhere else every pixel is as it was', async () => {
  await stage();
  assert.deepEqual(await flat({ text: 'I' }), { width: 240, height: 160, isSame: false });
  const at = (x: number, y: number) => js<number[]>(`[...made.data.subarray((${y} * 240 + ${x}) * 4, (${y} * 240 + ${x}) * 4 + 4)]`);
  assert.deepEqual(await at(120, 80), [0xc9, 0x57, 0x3c, 255]);
  // Every other colour here has a part of 60 or less. In one font the letter begins between two px and in another it does not, so parts of a px count as well.
  const row = await js<number[]>(`Array.from({ length: 30 }, (_, n) => Math.min(...made.data.subarray((80 * 240 + 105 + n) * 4, (80 * 240 + 105 + n) * 4 + 3)))`);
  const white = row.reduce((sum, least) => sum + Math.max(0, least - 60) / 195, 0);
  assert.ok(Math.abs(white - 8) < 1, `${white} px, not 4 of white on each side: ${row}`);
  const [left, top, right, bottom] = await boxOfInk(0, 0);
  assert.ok(left! > 100 && right! < 140 && top! > 45 && bottom! < 115, `${[left, top, right, bottom]}`);
  assert.equal(await js(`stage.first.picture.data.every((one, i) => one === stage.work.now().picture.data[i])`), true, 'the picture on the table is not touched');
  await flat({ text: 'I', outline: false });
  assert.equal(await js(`[...Array(240).keys()].filter((x) => made.data.subarray((80 * 240 + x) * 4, (80 * 240 + x) * 4 + 3).join() === '255,255,255').length`), 0);
});

act('the picture grows where letters reach over its edge, and no mark of a letter is cut off', async () => {
  await stage();
  // Laid into a picture of this size with the letters at this point: so much there is of them, as large they are, and so much lies at the border.
  await js(`window.lay = (line, width, height, x, y) => {
    const made = stage.flat({ picture: { data: new Uint8ClampedArray(width * height * 4), width, height }, words: [{ size: 70, colour: '#c9573c', x, y, ...line }] });
    const [box, all] = [[1e9, 1e9, 0, 0], { mass: 0, rim: 0 }];
    for (let y = 0, i = 3; y < made.height; y++) for (let x = 0; x < made.width; x++, i += 4) {
      const alpha = made.data[i];
      if (!alpha) continue;
      all.mass += alpha;
      if (!x || !y || x === made.width - 1 || y === made.height - 1) all.rim = Math.max(all.rim, alpha);
      if (x < box[0]) box[0] = x; if (x >= box[2]) box[2] = x + 1; if (y < box[1]) box[1] = y; box[3] = y + 1;
    }
    return { ...all, ink: [box[2] - box[0], box[3] - box[1]], size: [made.width, made.height] };
  }`);
  type Laid = { mass: number; rim: number; ink: [number, number]; size: [number, number] };
  for (const [text, turn] of [['ẾẬỖ', 0], ['Ặgy Ỡ', 0], ['QUỲNH Ọ', 0], ['QUỲNH', 37], ['Ặgy Ỡ', -120]] as const) for (const outline of [true, false]) {
    const line = JSON.stringify({ text, outline, turn });
    const [wide, small] = await js<[Laid, Laid]>(`[lay(${line}, 560, 360, 280, 180), lay(${line}, 1, 1, 0, 0)]`);
    assert.deepEqual([wide.size, small.mass, small.ink, small.rim], [[560, 360], wide.mass, wide.ink, 0], `${text}: all of it is there, and nothing ends at the border`);
    // Turned, the corners of the box around it reach farther than the letters.
    assert.ok(small.size.every((side, n) => side < small.ink[n]! + (turn ? 90 : 12)), `${text}: no larger than it has to be, ${small.size} for ${small.ink}`);
  }
});

act('turned by a quarter a line stands on its end, around the same middle', async () => {
  await stage();
  const boxAt = async (turn: number) => { await flat({ text: 'HHH', size: 30, turn }); return boxOfInk(0, 0); };
  const [flatBox, upBox] = [await boxAt(0), await boxAt(90)];
  const size = ([left, top, right, bottom]: number[]) => [right! - left!, bottom! - top!];
  const [[wide, high], [across, down]] = [size(flatBox), size(upBox)] as [number[], number[]];
  assert.ok(wide! > 2 * high! && Math.abs(across! - high!) <= 2 && Math.abs(down! - wide!) <= 2, `${flatBox} and ${upBox}`);
});

act('several lines lie there, the later one above', async () => {
  await stage();
  await flat({ text: 'I', colour: '#000000', outline: false }, { text: 'I', colour: '#ffee00', outline: false });
  assert.deepEqual(await js(`[...made.data.subarray((80 * 240 + 120) * 4, (80 * 240 + 120) * 4 + 4)]`), [255, 238, 0, 255]);
});

act('on the table they are as sharp as the screen at every zoom', async () => {
  await stage();
  await js(`stage.work.step({ words: [{ text: 'I', x: 120, y: 80, size: 20, colour: '#000000', outline: true, turn: 0 }] })`);
  for (const scale of [1, 4, 12]) {
    await js(`stage.table.zoomTo(${scale})`);
    await page.sleep(60);
    /** Px of the screen between black and white, on the way through the letter. */
    const blurred = await js<number>(`(() => {
      const [sheet, table] = ['.edit-sheet', '.edit-table'].map((at) => document.querySelector(at).getBoundingClientRect());
      const [x, y] = [sheet.x - table.x + 110 * ${scale}, sheet.y - table.y + 80 * ${scale}].map(Math.round);
      const { data } = document.querySelector('.edit-over').getContext('2d').getImageData(x, y, 20 * ${scale}, 1);
      return [...data].filter((red, i) => i % 4 === 0 && data[i + 3] === 255 && red > 8 && red < 247).length;
    })()`);
    // At each side of the letter one px on a Mac and two on Windows.
    assert.ok(blurred <= 4, `${blurred} px at ${scale}`);
  }
});

act('in the real window: written and saved they are in the new version, which is larger where they reach out of it', async () => {
  await open();
  await js(`desk.act.edit('v4x0')`);
  await see(`document.querySelector('.edit-sheet canvas')?.width === 400`, 'the picture is there');
  await page.key('t');
  const [x, y] = await middle('.edit-sheet');
  await page.click(x, y - await js<number>(`document.querySelector('.edit-sheet').clientHeight / 2 - 6`));
  await page.type('ẤM ÁP');
  await press('Lưu thành bản mới');
  await see(`!document.querySelector('dialog.edit') && store.get().view.chosen[0] !== 'v4x0'`, 'the window closes');
  const { height } = await js<{ height: number }>(`(() => { const { variants } = store.get().open.items[4]; return variants.at(-1); })()`);
  assert.ok(height > 370 + 10, `${height}`);
});

act('a chosen part stays where it is on the picture, also when letters cover all of its upper edge', async () => {
  await stage();
  // The two lower fields are chosen, blue and gold.
  const colours = await js<string[]>(`await (async () => {
    const { asSaved } = await import('/web/edit/redraw.js');
    const { picture } = stage.first;
    const data = Uint8ClampedArray.from({ length: 240 * 160 }, (_, i) => (i % 240 >= 20 && i % 240 < 220 && i >= 80 * 240 && i < 140 * 240 ? 255 : 0));
    const words = [{ text: 'HHHHHHHHHHHH', x: 120, y: 10, size: 60, colour: '#c9573c', outline: true, turn: 0 }];
    const saved = asSaved({ picture, words, area: { mask: { data, width: 240, height: 160 }, seeds: [], before: null } });
    return [...new Set([...saved.part.keys()].filter((i) => saved.part[i]).map((i) => saved.picture.data.subarray(i * 4, i * 4 + 4).join()))];
  })()`);
  assert.deepEqual(colours.sort(), ['210,160,40,255', '50,70,200,255']);
});
