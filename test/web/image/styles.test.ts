/**
 * Sheets that ChatGPT really drew, in eight styles that games have, with things that are hard to cut: glass, a white feather, holes, a glow around everything.
 * All were asked for in the words of the board and are kept a third as large. Whoever changes how pictures are cut sees here whether it still works for others
 * than the style it was made with.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { decodePng } from '../../../dev/png.mjs';
import type { Pixels } from '../../../src/web/image/pixels.ts';
import { takeApart } from '../../../src/web/image/takein.ts';

const FOLDER = join(import.meta.dirname, 'styles');
/** Key, flask, chest / feather, ring, mushroom. */
const [COLUMNS, ROWS] = [3, 2];
const read = (file: string): Pixels => { const { width, height, data } = decodePng(readFileSync(join(FOLDER, file))); return { width, height, data: new Uint8ClampedArray(data) }; };
const solid = ({ data }: Pixels) => { let count = 0; for (let i = 3; i < data.length; i += 4) if (data[i]! > 127) count++; return count; };

for (const file of readdirSync(FOLDER).filter((name) => name.endsWith('.png'))) test(`six items of ${file.replace('.png', '')} come back whole, and nobody has to look at them`, () => {
  const sheet = read(file);
  const { cuts, transparent, doubts } = takeApart(sheet, COLUMNS, ROWS, 6);
  assert.deepEqual([transparent, doubts, cuts.filter(Boolean).length], [true, [], 6]);
  for (const [n, cut] of cuts.entries()) {
    const [wide, high] = [cut!.width / (sheet.width / COLUMNS), cut!.height / (sheet.height / ROWS)];
    assert.ok(Math.max(wide, high) > 0.55 && wide < 1 && high < 1, `item ${n + 1} is ${wide.toFixed(2)} x ${high.toFixed(2)} of its cell`);
  }
  // Nothing of them is left behind on the sheet.
  assert.ok(cuts.reduce((sum, cut) => sum + solid(cut!), 0) > 0.999 * solid(sheet));
});
