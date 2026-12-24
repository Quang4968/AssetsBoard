/** What a request has besides since pictures can be named, marks filled and parts outlined: all of it comes back from the disk. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pageOf, png, request, serve } from './help.ts';

const BOARD = '/api/boards/do-choi';

test('a request keeps what its words name, its values and the outlined part, whose pictures lie with the others', async (t) => {
  const server = await serve(t);
  const page = pageOf(server);
  await page.create('Đồ chơi');
  const [shot] = request('R001kqvm', ['gau']).shots;
  const about = { from: 'v1', wish: 'nơ đỏ như @[w1]', named: ['w1'], fill: { màu: 'đỏ', constructor: 'x' }, area: 'vung-k3v9.png' };
  const made = request('R001kqvm', [], { format: 2, shots: [{ ...shot!, ...about }] });
  for (const [n, file] of ['vung-k3v9.png', 'vung-k3v9-trong.png'].entries()) await page.ok('PUT', `${BOARD}/images/${file}`, png(4, 4, n + 1));
  await page.ok('PUT', `${BOARD}/requests/R001kqvm`, { request: made, text: 'vẽ đi' });
  assert.deepEqual((await page.load('do-choi')).requests, [made]);
  const { readKey } = await page.project();
  const shown = await fetch(`${server.origin}/img/boards/do-choi/images/vung-k3v9.png?k=${readKey}`);
  assert.deepEqual(Buffer.from(await shown.arrayBuffer()), readFileSync(join(server.project, 'asset-board/boards/do-choi/images/vung-k3v9.png')));
});
