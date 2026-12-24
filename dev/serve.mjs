// Serves dist/ for the screens page, without the real server: node dev/serve.mjs [port]  ->  /web/dev/screens.html
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize } from 'node:path';

const dist = process.env.DIST ?? join(import.meta.dirname, '../dist');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.json': 'application/json', '.svg': 'image/svg+xml' };
createServer((request, response) => {
  const path = join(dist, normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname)));
  if (!path.startsWith(dist) || !existsSync(path) || !statSync(path).isFile()) { response.writeHead(404).end(); return; }
  response.writeHead(200, { 'content-type': types[extname(path)] ?? 'application/octet-stream', 'cache-control': 'no-store' });
  createReadStream(path).pipe(response);
}).listen(Number(process.argv[2] ?? 0), '127.0.0.1', function () { console.log(`http://127.0.0.1:${this.address().port}/web/dev/screens.html`); });
