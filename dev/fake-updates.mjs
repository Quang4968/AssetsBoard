/**
 * Plays GitHub for whoever looks for a new version of this app: the address of the newest release, the files in it, and the detour that GitHub makes before it hands one
 * out. The keys are made here, each time others: the real one lies on the machine of whoever makes the app, and nowhere else.
 */
import { createHash, generateKeyPairSync, sign } from 'node:crypto';
import { createReadStream, readFileSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

/** `key`: the public half, the way package.json has it. */
export function newKeys() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return { key: publicKey.export({ format: 'der', type: 'spki' }).toString('base64'), privateKey };
}

/** The text of latest.json, signed with each of these keys. */
export function signed(about, ...privateKeys) {
  const text = typeof about === 'string' ? about : JSON.stringify(about);
  return JSON.stringify({ signed: text, signatures: privateKeys.map((key) => sign(null, Buffer.from(text), key).toString('base64')) });
}

/** What stands in latest.json for one file. `file`: its bytes, or where it lies. */
export function entryOf(file, least = '10') {
  const data = typeof file === 'string' ? readFileSync(file) : file;
  return { size: data.length, sha256: createHash('sha256').update(data).digest('hex'), least };
}

/** What a release says of itself. `change`: anything else in it. */
export const aboutOf = (version, file, change = {}) =>
  ({ app: 'asset-board', format: 1, version, files: { mac: entryOf(file), windows: entryOf(file) }, news: [{ version, lines: [`Có gì mới trong ${version}.`] }], ...change });

const [HTML, HALF] = ['<!DOCTYPE html><title>Wi-Fi của khách sạn</title>', 2];

/** The rest is told in fake-updates.d.mts. */
export async function fakeUpdates() {
  const it = { latest: null, files: new Map(), trouble: null, asked: [], after: async () => {} };
  const server = createServer(async (request, response) => {
    const path = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
    it.asked.push(path);
    const say = (status, body = '', type = 'text/plain') => { response.writeHead(status, { 'content-type': type }).end(body); };
    if (it.trouble === 'no line') { request.socket.destroy(); return; }
    if (it.trouble === 'html') { say(200, HTML, 'text/html'); return; }
    if (it.trouble === 'busy') { say(503, 'busy'); return; }
    if (path === '/releases/latest/download/latest.json') { if (it.latest === null) say(404, 'Not Found'); else say(200, it.latest, 'application/octet-stream'); return; }
    const [, name] = /^\/releases\/download\/v[\d.]+\/([\w.-]+)$/.exec(path) ?? [];
    if (name && it.files.has(name)) { response.writeHead(302, { location: `/assets/${name}?sig=1` }).end(); return; }
    const file = it.files.get(/^\/assets\/(.+)$/.exec(path)?.[1]);
    if (!file) { say(404, 'Not Found'); return; }
    const size = typeof file === 'string' ? statSync(file).size : file.length;
    const half = Math.floor(size / HALF);
    const part = (start, end) => (typeof file === 'string' ? createReadStream(file, { start, end: end - 1 }) : Readable.from([file.subarray(start, end)]));
    const send = (from) => pipeline(from, response, { end: false });
    response.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': size });
    try {
      await send(part(0, half));
      await it.after();
      if (it.trouble === 'cut') { response.destroy(); return; }
      if (it.trouble === 'silent') return;
      await send(part(half, size));
      response.end();
    } catch { response.destroy(); }
  });
  await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
  it.address = `http://127.0.0.1:${server.address().port}/releases`;
  it.stop = () => new Promise((done) => { server.close(done); server.closeAllConnections(); });
  return it;
}
