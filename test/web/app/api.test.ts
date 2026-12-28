import assert from 'node:assert/strict';
import { afterEach, beforeEach, mock, test } from 'node:test';
import type { ServerEvent } from '../../../src/shared/types.ts';
import { ApiError, createApi, readPicture } from '../../../src/web/app/api.ts';
import { item, request, shot, style } from './fake.ts';

interface Sent { method: string; address: string; headers: Record<string, string>; body: unknown; keepalive: boolean }
let sent: Sent[] = [];
let answer: (call: Sent) => Response | Promise<Response>;
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), { status });

class FakeEvents {
  static CLOSED = 2;
  static all: FakeEvents[] = [];
  readyState = 1;
  onmessage: ((message: { data: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  address: string;
  constructor(address: string) { this.address = address; FakeEvents.all.push(this); }
  close() { this.readyState = 2; }
}

beforeEach(() => {
  sent = [];
  answer = () => json({});
  FakeEvents.all = [];
  Object.defineProperty(globalThis, 'EventSource', { value: FakeEvents, configurable: true });
  mock.method(globalThis, 'fetch', async (address: string, { method = 'GET', headers = {}, body, keepalive = false }: RequestInit = {}) => {
    const plain = body instanceof Uint8Array ? JSON.parse(new TextDecoder().decode(body)) : body;
    sent.push({ method, address, headers: headers as Record<string, string>, body: plain, keepalive });
    return answer(sent.at(-1)!);
  });
});
afterEach(() => { mock.restoreAll(); mock.timers.reset(); Reflect.deleteProperty(globalThis, 'EventSource'); });

test('every call goes to its address with the token and the id of the page', async () => {
  const api = createApi('bí-mật');
  answer = ({ address }) => json(address === '/api/project' ? { readKey: 'k/1' } : address.endsWith('/inbox') ? [] : { changed: true, kept: false, path: 'p' });
  const png = new Blob(['x']);
  await api.project();
  await api.createBoard('Đồ chơi', null);
  await api.loadBoard('a');
  await api.saveItems('a', [item('i1')]);
  await api.deleteItems('a', ['i1']);
  await api.saveLayout('a', { format: 1, id: 'id-a', places: { v1: [1, 2] } });
  await api.saveRequest('a', request('R001', [shot('R001-s01', ['i1'])]), 'chữ');
  await api.inbox('a');
  await api.readInbox('a', 'R001-s01.png');
  await api.clearInbox('a', 'R001-s01.png');
  await api.putPicture('a', 'thumbs', 'v1.png', png);
  assert.deepEqual(await api.putExport('a', 'gấu 1.png', png, 'v1 240/vuông 4%'), { changed: true, kept: false, path: 'p' });
  await api.exported('a');
  await api.dropExport('a', 'gấu 1.png');
  await api.saveStyle(style('mem'));
  await api.putRef('mem', 'r.png', png);
  await api.deleteBoard('a');
  assert.deepEqual(sent.map(({ method, address }) => `${method} ${address}`), [
    'GET /api/project', 'POST /api/boards', 'GET /api/boards/a', 'PUT /api/boards/a/items', 'DELETE /api/boards/a/items', 'PUT /api/boards/a/layout', 'PUT /api/boards/a/requests/R001',
    'GET /api/boards/a/inbox', 'GET /api/boards/a/inbox/R001-s01.png', 'DELETE /api/boards/a/inbox/R001-s01.png',
    'PUT /api/boards/a/thumbs/v1.png', 'PUT /api/boards/a/exports/g%E1%BA%A5u%201.png?from=v1%20240%2Fvu%C3%B4ng%204%25',
    'GET /api/boards/a/exports', 'DELETE /api/boards/a/exports/g%E1%BA%A5u%201.png',
    'PUT /api/styles/mem', 'PUT /api/styles/mem/refs/r.png', 'DELETE /api/boards/a',
  ]);
  const who = new Set(sent.map(({ headers }) => `${headers.Authorization} ${headers['X-Page']}`));
  assert.match([...who].join(), /^Bearer bí-mật [a-z][a-z0-9]{9}$/);
  const [, created, , , removed, placed, asked, , , , drawn] = sent;
  assert.deepEqual([created!.body, removed!.body, placed!.body], [{ name: 'Đồ chơi', styleId: null }, ['i1'], { format: 1, id: 'id-a', places: { v1: [1, 2] } }]);
  assert.deepEqual([asked, drawn].map((call) => call!.headers['Content-Type']), ['application/json', 'image/png']);
  assert.equal(api.pictureUrl('a', 'images', 'v 1.png'), '/img/boards/a/images/v%201.png?k=k%2F1');
  assert.equal(api.refUrl('mem', 'r.png'), '/img/styles/mem/refs/r.png?k=k%2F1');
});

test('an AI is asked, connected and looked at by its name, and nobody gives up on it before the server does', async () => {
  const waits: number[] = [];
  mock.method(AbortSignal, 'timeout', (ms: number) => { waits.push(ms); return new AbortController().signal; });
  const api = createApi('t');
  await api.useWay('gemini', 'here');
  await api.local('claude');
  await api.stepTo('claude', 'join');
  await api.write('a', 'claude', { kind: 'notes', items: ['i1'] }, null, new AbortController().signal);
  assert.deepEqual(sent.map(({ method, address, body }) => [method, address, body]), [
    ['PUT', '/api/writers/gemini', { way: 'here' }], ['GET', '/api/writers/claude/here', undefined], ['POST', '/api/writers/claude/here', { step: 'join' }],
    ['POST', '/api/boards/a/write', { by: 'claude', wish: { kind: 'notes', items: ['i1'] }, terms: null }],
  ]);
  // The person has ten minutes to send the question in the Claude app, and what comes in parts may take longer. A program that starts for the first time is slow too.
  assert.deepEqual(waits.map((ms) => ms >= 15 * 60_000), [false, true, true, true]);
});

test('a failure is the sentence of the server, or one of the page when there is none', async () => {
  const api = createApi('t');
  const fails = (status: number, message: RegExp) => assert.rejects(api.loadBoard('a'), { name: 'ApiError', status, message });
  answer = () => json({ error: 'Không thấy board này nữa.' }, 404);
  await fails(404, /^Không thấy board này nữa\.$/);
  answer = () => new Response('<h1>Bad gateway</h1>', { status: 502 });
  await fails(502, /^Asset Board gặp lỗi \(mã 502\)\. Hãy thử lại/);
  answer = () => { throw new TypeError('fetch failed'); };
  await fails(0, /^Không kết nối được với Asset Board\. Hãy thử lại/);
  answer = () => new Response('{"slug":', { status: 200 });
  await fails(0, /^Không kết nối được/);
  answer = () => json({ error: 'Không thấy ảnh này nữa.' }, 404);
  await assert.rejects(readPicture('/img/x.png'), { name: 'ApiError', status: 404, message: 'Không thấy ảnh này nữa.' });
  answer = () => new Response('ảnh');
  assert.equal(await (await readPicture('/img/x.png')).text(), 'ảnh');
});

test('small writes outlive the page; one the browser has no room for goes the ordinary way, and a board is never made twice', async () => {
  const api = createApi('t');
  await api.saveItems('a', [item('i1')]);
  await api.loadBoard('a');
  await api.saveItems('a', Array.from({ length: 300 }, (_, n) => item(`i${n}`, { note: 'x'.repeat(100) })));
  assert.deepEqual(sent.map(({ keepalive }) => keepalive), [true, false, false]);
  sent = [];
  answer = ({ keepalive }) => { if (keepalive) throw new TypeError('quota'); return json({}); };
  await api.saveItems('a', [item('i1')]);
  assert.deepEqual(sent.map(({ keepalive }) => keepalive), [true, false]);
  sent = [];
  answer = () => { throw new TypeError('fetch failed'); };
  await assert.rejects(api.createBoard('a', null), ApiError);
  assert.equal(sent.length, 1);
});

test('events: read key only, tried again when the browser gives up, silent after the end', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const api = createApi('bí-mật');
  answer = () => json({ readKey: 'k' });
  await api.project();
  const heard: ServerEvent[] = [];
  const end = api.events((event) => heard.push(event));
  const [first] = FakeEvents.all;
  assert.match(first!.address, /^\/api\/events\?k=k&page=[a-z0-9]{10}$/);
  first!.onmessage!({ data: '{"type":"hello","writer":true}' });
  // A lost line: the browser is at it already.
  first!.readyState = 0;
  first!.onerror!();
  mock.timers.tick(60_000);
  assert.equal(FakeEvents.all.length, 1);
  first!.readyState = 2;
  first!.onerror!();
  mock.timers.tick(999);
  assert.equal(FakeEvents.all.length, 1);
  mock.timers.tick(1);
  assert.equal(FakeEvents.all.length, 2);
  FakeEvents.all[1]!.readyState = 2;
  FakeEvents.all[1]!.onerror!();
  mock.timers.tick(2000);
  assert.equal(FakeEvents.all.length, 3);
  FakeEvents.all[2]!.onmessage!({ data: '{"type":"hello","writer":false}' });
  assert.deepEqual(heard, [{ type: 'hello', writer: true }, { type: 'hello', writer: false }]);
  FakeEvents.all[2]!.readyState = 2;
  FakeEvents.all[2]!.onerror!();
  end();
  mock.timers.tick(60_000);
  assert.equal(FakeEvents.all.length, 3);
});

test('events: a page that nobody sees keeps no line open, and is greeted again when somebody looks', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const sight = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  Object.defineProperty(globalThis, 'document', { value: sight, configurable: true });
  const see = (state: string) => { sight.visibilityState = state; sight.dispatchEvent(new Event('visibilitychange')); };
  const open = () => FakeEvents.all.filter(({ readyState }) => readyState !== 2).length;
  try {
    const heard: ServerEvent[] = [];
    const end = createApi('t').events((event) => heard.push(event));
    see('hidden');
    assert.deepEqual([FakeEvents.all.length, open()], [1, 0]);
    see('visible');
    assert.deepEqual([FakeEvents.all.length, open()], [2, 1]);
    FakeEvents.all[1]!.onmessage!({ data: '{"type":"hello","writer":true}' });
    assert.equal(heard.length, 1);
    // The browser has given up, and before it is tried again nobody looks any more.
    FakeEvents.all[1]!.readyState = 2;
    FakeEvents.all[1]!.onerror!();
    see('hidden');
    mock.timers.tick(60_000);
    assert.deepEqual([FakeEvents.all.length, open()], [2, 0]);
    end();
    see('visible');
    assert.equal(open(), 0);
    createApi('t').events(() => {});
    see('hidden');
    const before = FakeEvents.all.length;
    createApi('t').events(() => {});
    assert.equal(FakeEvents.all.length, before, 'opened in the background it waits until somebody looks');
  } finally { Reflect.deleteProperty(globalThis, 'document'); }
});

test('events: five seconds without a line, or a call without an answer while there is none, mean that the server is lost', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const api = createApi('t');
  let losses = 0;
  const end = api.events(() => {}, () => { losses++; });
  const line = () => FakeEvents.all.at(-1)!;
  const greet = () => line().onmessage!({ data: '{"type":"hello","writer":true}' });
  const drop = (state = 0) => { line().readyState = state; line().onerror!(); };
  const ask = () => api.inbox('a').catch(() => undefined);
  // The first line does not come about.
  mock.timers.tick(4999);
  assert.equal(losses, 0);
  mock.timers.tick(1);
  assert.equal(losses, 1);
  greet();
  mock.timers.tick(60_000);
  // Lost and back in time. The browser tries again and again meanwhile, which starts nothing anew.
  drop();
  mock.timers.tick(4000);
  greet();
  mock.timers.tick(60_000);
  assert.equal(losses, 1);
  for (const wait of [3000, 1999]) { drop(); mock.timers.tick(wait); }
  assert.equal(losses, 1);
  mock.timers.tick(1);
  assert.equal(losses, 2);
  greet();
  // One call that fails while the line stands says nothing, nor does a server that answers with an error.
  answer = () => { throw new TypeError('fetch failed'); };
  await ask();
  answer = () => json({ error: 'Bận.' }, 500);
  drop();
  await ask();
  assert.equal(losses, 2);
  answer = () => { throw new TypeError('fetch failed'); };
  await ask();
  assert.equal(losses, 3);
  greet();
  await ask();
  assert.equal(losses, 3);
  // The browser has given up: the page itself tries again, and that counts as well.
  for (const wait of [1000, 2000, 1999]) { drop(2); mock.timers.tick(wait); }
  assert.equal(losses, 3);
  mock.timers.tick(1);
  assert.equal(losses, 4);
  greet();
  drop();
  end();
  mock.timers.tick(60_000);
  await ask();
  assert.equal(losses, 4);
});

test('events: a page that nobody sees has not lost the server, and gets all the time again when somebody looks', async () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  const sight = Object.assign(new EventTarget(), { visibilityState: 'visible' });
  Object.defineProperty(globalThis, 'document', { value: sight, configurable: true });
  const see = (state: string) => { sight.visibilityState = state; sight.dispatchEvent(new Event('visibilitychange')); };
  try {
    const api = createApi('t');
    let losses = 0;
    api.events(() => {}, () => { losses++; });
    answer = () => { throw new TypeError('fetch failed'); };
    mock.timers.tick(4000);
    see('hidden');
    await api.inbox('a').catch(() => undefined);
    mock.timers.tick(60_000);
    assert.equal(losses, 0);
    see('visible');
    mock.timers.tick(4999);
    assert.equal(losses, 0);
    mock.timers.tick(1);
    assert.equal(losses, 1);
  } finally { Reflect.deleteProperty(globalThis, 'document'); }
});
