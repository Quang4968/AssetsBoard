/** The helpers in dev/ that stand in for iVisual: other tests trust them, so they are tested themselves. */
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { suite, test } from 'node:test';
import { crc32, inflateSync } from 'node:zlib';
import { answer, drawShot, lookOf, type AnswerOptions } from '../../dev/fake-agent.mjs';
import { encodePng } from '../../dev/png.mjs';
import { writeJson } from '../../src/core/files.ts';
import { later, png, request, tempFolder, until } from './help.ts';

/** Size and pixels of a PNG made by encodePng. Checks every chunk on the way. */
function decode(data: Buffer) {
  const parts: Record<string, Buffer> = {};
  for (let at = 8; at < data.length;) {
    const size = data.readUInt32BE(at);
    const chunk = data.subarray(at + 4, at + 8 + size);
    assert.equal(crc32(chunk), data.readUInt32BE(at + 8 + size));
    parts[chunk.toString('latin1', 0, 4)] = chunk.subarray(4);
    at += size + 12;
  }
  const [width, height] = [parts.IHDR!.readUInt32BE(0), parts.IHDR!.readUInt32BE(4)];
  const rows = inflateSync(parts.IDAT!);
  const pixel = (x: number, y: number) => [...rows.subarray(y * (width * 4 + 1) + 1 + x * 4).subarray(0, 4)];
  return { width, height, pixel };
}

const ROOT = join(import.meta.dirname, '../..');

suite('the stand-ins', { concurrency: true }, () => {
  test('a PNG holds the pixels it was made from', () => {
    const pixels = [255, 0, 0, 255, 0, 255, 0, 128, 0, 0, 255, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
    const { width, height, pixel } = decode(encodePng(Uint8Array.from(pixels), 3, 2));
    assert.deepEqual([width, height, pixel(0, 0), pixel(1, 0), pixel(2, 1)], [3, 2, [255, 0, 0, 255], [0, 255, 0, 128], [9, 10, 11, 12]]);
    assert.throws(() => encodePng(new Uint8Array(7), 1, 2), /are not 1 x 2/);
  });

  test('a sheet shows one shape per item, apart from each other and from the border', () => {
    const items = ['gau', 'xe', 'vit', 'trong', 'ten-lua'];
    const { width, height, pixel } = decode(drawShot({ file: 'R001-s02.png', items, columns: 3, rows: 2, width: 384, height: 256 }));
    assert.deepEqual([width, height], [384, 256]);
    /** Pixels that are not empty in the cell that starts here, and how many of them are near its border. */
    const seen = (left: number, top: number) => {
      let count = 0; let edge = 0;
      for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
        if (!pixel(left + x, top + y)[3]) continue;
        count++;
        if (Math.min(x, y, 127 - x, 127 - y) < 8) edge++;
      }
      return { count, edge };
    };
    for (const at of [0, 1, 2, 3, 4]) {
      const { count, edge } = seen((at % 3) * 128, Math.floor(at / 3) * 128);
      assert.ok(count > 1000 && edge === 0, `${items[at]} ${count} ${edge}`);
    }
    assert.equal(seen(256, 128).count, 0, 'the sixth cell stays empty');
    assert.equal(new Set(items.map((id) => JSON.stringify(lookOf(id)))).size, items.length);
    const versions = [1, 2, 3].map((n) => drawShot({ file: `R001-s0${n}.png`, items: ['gau'], columns: 1, rows: 1, width: 96, height: 96 }).toString('base64'));
    assert.equal(new Set(versions).size, 3, 'versions can be told apart');
  });

  test('it answers what waits, once, and in the way it was told', async (t) => {
    const project = tempFolder(t);
    const home = join(project, 'asset-board/boards/do-choi');
    mkdirSync(join(home, 'requests'), { recursive: true });
    const shot = (n: number, state: 'waiting' | 'done' = 'waiting') => ({ ...request('R001kqvm', ['gau', 'xe']).shots[0]!, file: `R001kqvm-s0${n}.png`, state });
    writeFileSync(join(home, 'requests/R001kqvm.json'), writeJson(request('R001kqvm', [], { shots: [shot(1, 'done'), shot(2), shot(3), shot(4)] })));
    writeFileSync(join(home, 'requests/R001kqvm.md'), 'không phải để đọc');
    // Made on another machine: the agent there draws it.
    writeFileSync(join(home, 'requests/R001zzzz.json'), writeJson(request('R001zzzz', ['gau'])));
    const asked: string[] = [];
    const options: AnswerOptions = {
      fail: ({ file }) => (file.includes('s03') ? 'Hết lượt' : null),
      source: ({ file }) => { asked.push(file); return file.includes('s04') ? png(8, 8) : null; },
    };
    const names = ['R001kqvm-s02.png', 'R001kqvm-s03.error.txt', 'R001kqvm-s04.png'];
    assert.deepEqual(await answer(project, options), names);
    assert.deepEqual(asked, [names[0], names[2]]);
    const inbox = join(home, 'inbox');
    assert.deepEqual(readdirSync(inbox).sort(), names);
    assert.equal(readFileSync(join(inbox, names[1]!), 'utf8'), 'Hết lượt');
    assert.deepEqual([names[0]!, names[2]!].map((name) => decode(readFileSync(join(inbox, name))).width), [192, 8]);
    assert.deepEqual(await answer(project), [], 'what lies in the inbox is not drawn again');
    assert.deepEqual(await answer(tempFolder(t)), []);
  });

  test('it runs from the command line', (t) => {
    const project = tempFolder(t);
    const home = join(project, 'asset-board/boards/do-choi');
    mkdirSync(join(home, 'requests'), { recursive: true });
    writeFileSync(join(home, 'requests/R001.json'), writeJson(request('R001', ['gau'])));
    writeFileSync(join(home, 'requests/R001.md'), '');
    writeFileSync(join(project, 'mau.png'), png(5, 5));
    const script = join(ROOT, 'dev/fake-agent.mjs');
    const run = (...args: string[]) => execFileSync(process.execPath, [script, project, ...args], { encoding: 'utf8' }).trim();
    assert.equal(run('--source', join(project, 'mau.png'), '--board', 'do-choi'), 'R001-s01.png');
    assert.equal(run(), 'nothing is waiting');
    assert.deepEqual(readFileSync(join(home, 'inbox/R001-s01.png')), png(5, 5));
  });

  test('the shell holds the board in a frame and lets the agent answer', async (t) => {
    const folder = tempFolder(t);
    const [project, dist] = [join(folder, 'game'), join(folder, 'dist')];
    const home = join(project, 'asset-board/boards/do-choi');
    mkdirSync(join(home, 'requests'), { recursive: true });
    const shots = ['01', '02'].map((n) => ({ ...request('R001', ['gau']).shots[0]!, file: `R001-s${n}.png` }));
    writeFileSync(join(home, 'requests/R001.json'), writeJson(request('R001', [], { shots })));
    writeFileSync(join(home, 'requests/R001.md'), '');
    execFileSync(process.execPath, [join(ROOT, 'build.mjs'), '--out', dist]);
    const options = ['--project', project, '--port', '0', '--dist', dist];
    const child = spawn(process.execPath, [join(ROOT, 'dev/shell.mjs'), ...options], { stdio: ['ignore', 'pipe', 'inherit'] });
    later(t, () => new Promise((done) => { child.once('exit', done); child.kill(); }));
    let said = '';
    child.stdout.on('data', (data) => { said += data; });
    const [, shell] = await until(() => /open\s+(http:\S+)/.exec(said), 5000);

    const html = await (await fetch(shell!)).text();
    assert.match(html, /<iframe [^>]*allow="clipboard-read; clipboard-write"/);
    const { origin, addresses } = JSON.parse(/\)\((\{"origin".*\})\);<\/script>/.exec(html)![1]!) as { origin: string; addresses: Record<string, string> };
    const board = await fetch(addresses.dark!);
    assert.ok(board.ok && board.headers.get('content-security-policy')!.includes(`frame-ancestors ${shell}`));
    assert.notEqual(new URL(origin).port, new URL(shell!).port);

    const press = async () => (await (await fetch(`${shell}/agent`, { method: 'POST', body: '{"failFirst":true}' })).json()) as { files: string[] };
    assert.deepEqual([(await press()).files, (await press()).files], [['R001-s01.error.txt', 'R001-s02.png'], []]);
    assert.equal((await fetch(shell!, { headers: { origin: 'https://evil.example' } })).status, 403);
  });
});
