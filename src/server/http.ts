/** Reading requests and writing answers. */
import type { IncomingMessage, ServerResponse } from 'node:http';
import { isSafeName } from '../core/ids.ts';
import { Refusal } from './errors.ts';

export interface Address { parts: string[]; query: URLSearchParams }

/**
 * The parts of a path. Each one is decoded by itself and has to be a plain name, so neither `..` nor a slash in disguise
 * can become a step to another folder.
 */
export function readAddress(url = ''): Address {
  const [path = '', ...query] = url.split('?');
  try {
    // The part before the first slash is empty, unless somebody asks for a whole address.
    const names = (path === '/' ? '' : path).split('/').map(decodeURIComponent);
    if (names.shift() === '' && names.every(isSafeName)) return { parts: names, query: new URLSearchParams(query.join('?')) };
  } catch { /* a broken %-sign: refused like the others */ }
  throw new Refusal(400, 'Địa chỉ này không dùng được.');
}

/** All of a body, or a refusal with `tooBig` as its sentence. The rest of a body that is too big is let through unread, so the answer still arrives. */
export function readBody(request: IncomingMessage, limit: number, tooBig: string): Promise<Buffer> {
  return new Promise((done, fail) => {
    const chunks: Buffer[] = [];
    let size = 0;
    request.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size <= limit) { chunks.push(chunk); return; }
      chunks.length = 0;
      fail(new Refusal(413, tooBig));
    });
    request.on('end', () => done(Buffer.concat(chunks)));
    request.on('error', fail);
  });
}

export function sendJson(response: ServerResponse, status: number, value: unknown): void {
  response.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  response.end(JSON.stringify(value));
}

export function sendBytes(response: ServerResponse, type: string, data: Uint8Array, headers: Record<string, string> = { 'cache-control': 'no-store' }): void {
  response.writeHead(200, { 'content-type': type, 'content-length': data.length, ...headers });
  response.end(data);
}
