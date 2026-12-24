// A stand-in for iVisual: the board in a frame on the right, on the left a chat box, the theme and an agent that draws.
//   node build.mjs && node dev/shell.mjs [--project <folder>] [--port 4800] [--dist <folder>]
// Without --project it makes a sample in tmp/. A second shell on another port, same project, shows the read-only window.
import { existsSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { answer, drawShot } from './fake-agent.mjs';
import { page } from './shell-page.mjs';

const { values } = parseArgs({ options: { project: { type: 'string' }, port: { type: 'string', default: '4800' }, dist: { type: 'string' } } });
const root = join(import.meta.dirname, '..');
const dist = resolve(values.dist ?? join(root, 'dist'));
const load = (path) => import(pathToFileURL(join(dist, path)).href);
const fail = (why) => { console.error(why); process.exit(1); };
if (!existsSync(join(dist, 'server/server.js'))) fail(`nothing is built in ${dist}, run: node build.mjs`);

const project = resolve(values.project ?? join(root, 'tmp/du-an-mau'));
const isNew = !values.project && !existsSync(project);
if (isNew) mkdirSync(project, { recursive: true });

const shell = createServer((request, response) => {
  handle(request, response).catch((error) => {
    console.error(error);
    if (!response.headersSent) response.writeHead(500, { 'content-type': 'application/json' });
    response.end(JSON.stringify({ error: String(error.message ?? error) }));
  });
});
await new Promise((done) => { shell.once('error', (error) => fail(error.message)).listen(Number(values.port), '127.0.0.1', done); });
const names = ['127.0.0.1', 'localhost'].map((name) => `${name}:${shell.address().port}`);

const { startServer } = await load('server/server.js');
const frameAncestors = names.map((name) => `http://${name}`);
const board = await startServer({ project, dist, frameAncestors, log: (line) => console.log(`  ${line}`) }).catch((error) => fail(error.message));
if (isNew) await makeSample();
console.log(`project ${project}\nopen    http://${names[0]}`);

async function handle(request, response) {
  // The page holds the key of the board, so only a browser on this very address may have it.
  const { host, origin } = request.headers;
  if (!names.includes(host) || (origin && origin !== `http://${host}`)) { response.writeHead(403).end(); return; }
  const call = `${request.method} ${request.url}`;
  if (call === 'GET /') {
    const addresses = { light: board.address({ theme: 'light' }), dark: board.address({ theme: 'dark' }) };
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    response.end(page({ origin: board.origin, addresses, project }));
  } else if (call === 'POST /agent') {
    let body = '';
    for await (const part of request) body += part;
    const { delay = 0, failFirst = false } = JSON.parse(body || '{}');
    let left = failFirst ? 1 : 0;
    const files = await answer(project, { delay, fail: () => (left-- > 0 ? 'Hết lượt tạo ảnh, thử lại sau 13:00' : null) });
    response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ files }));
  } else response.writeHead(404).end();
}

/** A style with two reference pictures and a board with a few toys, made through the server like a page would. */
async function makeSample() {
  const { newItem, newStyle } = await load('core/board.js');
  const { ranksAfter } = await load('core/rank.js');
  const headers = { authorization: `Bearer ${board.token}`, 'x-page': 'shell' };
  const call = async (method, path, body) => {
    const result = await fetch(`${board.origin}/api/${path}`, { method, headers, body: Buffer.isBuffer(body) ? body : JSON.stringify(body) });
    if (!result.ok) throw new Error(`${method} ${path}: ${await result.text()}`);
    return result.json();
  };
  const refs = ['coc.png', 'goi.png'];
  const rules = 'Soft painterly digital illustration, warm cozy palette, light from the upper left, no heavy outline, three-quarter view.';
  const picture = (file) => drawShot({ file, items: [file], columns: 1, rows: 1, width: 512, height: 512 });
  for (const file of refs) await call('PUT', `styles/mem-bo-tron/refs/${file}`, picture(file));
  await call('PUT', 'styles/mem-bo-tron', { ...newStyle('mem-bo-tron', 'Mềm, bo tròn'), refs, rules });

  const { slug } = await call('POST', 'boards', { name: 'Đồ chơi', styleId: 'mem-bo-tron' });
  const rows = [
    ['2', 'Xe đồ chơi', 'màu đỏ, có giá nóc'], ['3', 'Gấu bông', 'ngồi, đeo khăn'], ['61', 'Vịt cao su', 'vàng, bóng'],
    ['62', 'Tên lửa', 'nhựa, cánh tròn'], ['63', 'Trống', 'hai dùi gỗ'], ['64', 'Khối gỗ', 'ba khối chữ A, B, C'],
    ['65', 'Con quay', 'gỗ sơn sọc'], ['66', 'Diều giấy', 'hình cá, đuôi dài'],
  ];
  const ranks = ranksAfter(null, rows.length);
  await call('PUT', `boards/${slug}/items`, rows.map(([code, name, note], i) => newItem({ code, name, note, wanted: 1, size: 224, start: 1 }, ranks[i])));
}

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => { shell.close(); shell.closeAllConnections(); void board.stop().then(() => process.exit(0)); });
}
