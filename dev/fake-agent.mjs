// Plays iVisual's chat agent without the image tool: for every shot that waits it draws a picture and leaves it in the
// inbox the way the real one does, under a temporary name first. A request whose text is not on this machine is not for it.
//   node dev/fake-agent.mjs <project> [--board do-choi] [--delay 300] [--fail "Hết lượt tạo ảnh"] [--source <picture or folder>]
//   import { answer } from './fake-agent.mjs'; await answer(project, { slug: 'do-choi' });
import { existsSync } from 'node:fs';
import { mkdir, readFile, readdir, rename, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { encodePng } from './png.mjs';

/** See fake-agent.d.mts for the options. Returns the names of the files it wrote. */
export async function answer(project, { slug, delay = 0, fail, source } = {}) {
  const boards = join(project, 'asset-board', 'boards');
  const slugs = slug ? [slug] : (await folder(boards)).filter((name) => !name.startsWith('.'));
  const written = [];
  for (const board of slugs) {
    const inbox = join(boards, board, 'inbox');
    for (const shot of await waitingShots(join(boards, board, 'requests'))) {
      const name = shot.file.replace(/\.\w+$/, '');
      if ((await folder(inbox)).some((file) => file.startsWith(`${name}.`) && !file.endsWith('.tmp'))) continue; // not taken in yet
      if (delay) await new Promise((done) => { setTimeout(done, delay); });
      const reason = typeof fail === 'function' ? await fail(shot) : fail;
      const file = reason ? `${name}.error.txt` : shot.file;
      const data = reason || await pictureFor(shot, source);
      await mkdir(inbox, { recursive: true });
      await writeFile(join(inbox, `${file}.tmp`), data);
      await rename(join(inbox, `${file}.tmp`), join(inbox, file));
      written.push(file);
    }
  }
  return written;
}

const folder = (path) => readdir(path).catch((error) => { if (['ENOENT', 'ENOTDIR'].includes(error.code)) return []; throw error; });

async function waitingShots(requests) {
  const number = (name) => parseInt(name.slice(1), 10);
  const all = await folder(requests);
  const files = all.filter((name) => /^R\d+[a-z]*\.json$/.test(name) && all.includes(name.replace(/json$/, 'md'))).sort((a, b) => number(a) - number(b));
  const found = await Promise.all(files.map(async (name) => JSON.parse(await readFile(join(requests, name), 'utf8'))));
  return found.flatMap(({ shots }) => shots).filter(({ state }) => state === 'waiting');
}

async function pictureFor(shot, source) {
  const given = typeof source === 'function' ? await source(shot) : source;
  if (typeof given !== 'string') return given ?? drawShot(shot);
  const path = (await stat(given)).isDirectory() ? join(given, shot.file) : given;
  return existsSync(path) ? readFile(path) : drawShot(shot);
}

// ---------------------------------------------------------------- drawing

/** Distance to the edge of each shape, negative inside, for a point where 1 is as far as a shape may reach. */
const SHAPES = [
  (x, y) => Math.hypot(x, y) - 1, // ball
  (x, y) => { // box with round corners
    const [a, b] = [Math.abs(x) - 0.62, Math.abs(y) - 0.62];
    return Math.hypot(Math.max(a, 0), Math.max(b, 0)) + Math.min(Math.max(a, b), 0) - 0.12;
  },
  (x, y) => (Math.abs(x) + Math.abs(y) - 1) * Math.SQRT1_2, // diamond
  (x, y) => Math.max(Math.abs(x) * 0.87 + y * 0.5, -y) - 0.5, // triangle
  (x, y) => Math.hypot(Math.max(Math.abs(x) - 0.55, 0), y) - 0.42, // stick
  (x, y) => Math.abs(Math.hypot(x, y) - 0.7) - 0.28, // ring
];

/** The shape and colour of an item are the same in every picture of it. */
export function lookOf(itemId) {
  let hash = 2166136261;
  for (const letter of itemId) hash = Math.imul(hash ^ letter.codePointAt(0), 16777619) >>> 0;
  return { shape: hash % SHAPES.length, colour: colourOf((hash >>> 4) % 360) };
}

function colourOf(hue) {
  const part = (n) => {
    const k = (n + hue / 30) % 12;
    return Math.round(255 * (0.56 - 0.3 * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return [part(0), part(8), part(4)];
}

const clamp = (value) => Math.min(1, Math.max(0, value));

/** One shape per item in the middle of its cell, on nothing. The number of the shot turns and flattens it a little, so versions differ. */
export function drawShot({ file, items, columns, rows, width, height }) {
  const pixels = new Uint8Array(width * height * 4);
  const cell = { width: width / columns, height: height / rows };
  const reach = Math.min(cell.width, cell.height) * 0.36;
  const version = parseInt(/s(\d+)/.exec(file)?.[1] ?? '0', 10);
  const flat = 1 + (version % 4) * 0.12;
  const [sin, cos] = [Math.sin((version % 7) * 0.22), Math.cos((version % 7) * 0.22)];
  for (const [at, id] of items.entries()) {
    const { shape, colour } = lookOf(id);
    const [middleX, middleY] = [(at % columns + 0.5) * cell.width, (Math.floor(at / columns) + 0.5) * cell.height];
    for (let y = Math.floor(middleY - reach - 1); y <= middleY + reach + 1; y++) {
      for (let x = Math.floor(middleX - reach - 1); x <= middleX + reach + 1; x++) {
        const [a, b] = [(x + 0.5 - middleX) / reach, (y + 0.5 - middleY) / reach];
        const edge = SHAPES[shape](a * cos + b * sin, (b * cos - a * sin) * flat) * reach;
        const cover = clamp(0.5 - edge);
        if (!cover) continue;
        const rim = clamp(0.5 + edge + reach * 0.06);
        const light = (1 - 0.38 * rim) * (1.08 - 0.18 * (a + b));
        const to = (y * width + x) * 4;
        for (let i = 0; i < 3; i++) pixels[to + i] = Math.min(255, colour[i] * light);
        pixels[to + 3] = Math.round(cover * 255);
      }
    }
  }
  return encodePng(pixels, width, height);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const text = { type: 'string' };
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { board: text, delay: text, fail: text, source: text } });
  if (!positionals[0]) {
    console.error('usage: node dev/fake-agent.mjs <project> [--board slug] [--delay ms] [--fail "reason"] [--source <picture or folder>]');
    process.exit(2);
  }
  const files = await answer(resolve(positionals[0]), { slug: values.board, delay: Number(values.delay ?? 0), fail: values.fail, source: values.source });
  console.log(files.length ? files.join('\n') : 'nothing is waiting');
}
