import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';
import type { HostMessage } from '../../../src/shared/types.ts';
import { connectHost } from '../../../src/web/host/host.ts';
import { freshStorage } from './fake.ts';

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const put = (name: string, value: unknown) => Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });

const HOST = 'vscode-webview://abc';

/** A page at an address, in a frame or alone. */
function page(hash: string, framed = true) {
  const posted: [unknown, string][] = [];
  const parent = { postMessage(message: unknown, to: string) { if (to === 'null') throw new SyntaxError('Invalid target origin'); posted.push([message, to]); } };
  const self = Object.assign(new EventTarget(), { parent: parent as unknown });
  if (!framed) self.parent = self;
  const replaced: string[] = [];
  let reloads = 0;
  const place = { hash, pathname: '/web/index.html', search: '?x=1', reload() { reloads++; } };
  put('window', self);
  put('location', place);
  put('history', { state: null, replaceState: (_: unknown, __: string, to: string) => { replaced.push(to); } });
  const say = (data: unknown, source: unknown = parent, origin = HOST) => { self.dispatchEvent(Object.assign(new Event('message'), { data, source, origin })); };
  /** The frame gets another address of which only the part after # differs. */
  const go = (to: string) => { place.hash = to; self.dispatchEvent(new Event('hashchange')); return reloads; };
  return { posted, replaced, say, go, reloads: () => reloads };
}
afterEach(() => { for (const name of ['window', 'location', 'history']) Reflect.deleteProperty(globalThis, name); freshStorage(); });

test('the start data is read once, leaves the address, and is still there after a reload of the frame', () => {
  const { replaced } = page(`#ikame=${encode({ token: 'bí-mật', theme: 'dark', board: 'do-choi', more: 1 })}`);
  assert.deepEqual(connectHost().start, { token: 'bí-mật', theme: 'dark', board: 'do-choi' });
  assert.deepEqual(replaced, ['/web/index.html?x=1']);
  const again = page('');
  // The board was asked for once; the store knows which one was open last.
  assert.deepEqual(connectHost().start, { token: 'bí-mật', theme: 'dark' });
  assert.deepEqual(again.replaced, []);
  page(`#ikame=${encode({ token: 'khác' })}`);
  assert.deepEqual(connectHost().start, { token: 'khác' });
});

test('an address without usable data gives no token, also where storage is forbidden', () => {
  page('');
  assert.deepEqual(connectHost().start, { token: '' });
  const error = console.error;
  console.error = () => {};
  try {
    const { replaced } = page('#ikame=@@@');
    assert.deepEqual(connectHost().start, { token: '' });
    assert.deepEqual(replaced, []);
    page('#ikame=abcd');
    assert.deepEqual(connectHost().start, { token: '' });
  } finally { console.error = error; }
  Object.defineProperty(globalThis, 'sessionStorage', { get() { throw new Error('denied'); }, configurable: true });
  page(`#ikame=${encode({ token: 't', theme: 'pink' })}`);
  assert.deepEqual(connectHost().start, { token: 't' });
});

test('only the window that holds the page is heard, and only when it speaks as the host', () => {
  const { say } = page(`#ikame=${encode({ token: 't' })}`);
  const host = connectHost();
  const heard: HostMessage[] = [];
  const deaf = host.listen((message) => heard.push(message));
  assert.deepEqual(host.can, { askAgent: false, reveal: false });
  say({ source: 'ikame-host', type: 'can', askAgent: true }, {});
  say({ source: 'other', type: 'can', askAgent: true });
  say(null);
  say({ source: 'ikame-host', type: 'theme', theme: 'pink' });
  assert.deepEqual([host.can.askAgent, heard], [false, []]);
  say({ source: 'ikame-host', type: 'can', askAgent: true, reveal: 'yes' });
  assert.deepEqual(host.can, { askAgent: true, reveal: false });
  say({ source: 'ikame-host', type: 'can', askAgent: false, reveal: true });
  assert.deepEqual(host.can, { askAgent: false, reveal: true });
  say({ source: 'ikame-host', type: 'theme', theme: 'dark' });
  deaf();
  say({ source: 'ikame-host', type: 'theme', theme: 'light' });
  assert.deepEqual(heard.map(({ type }) => type), ['can', 'can', 'theme']);
  page('');
  assert.deepEqual(connectHost().start, { token: 't', theme: 'light' });
});

test('messages go out only from a frame, never carry the token, and only the first call goes to whoever is there', () => {
  const source = 'ikame-asset-board';
  const inside = page(`#ikame=${encode({ token: 'bí-mật' })}`);
  const framed = connectHost();
  framed.post({ source, type: 'ready', contract: 1 });
  framed.post({ source, type: 'dirty', dirty: false });
  framed.post({ source, type: 'dirty', dirty: true });
  assert.deepEqual(inside.posted.splice(0), [[{ source, type: 'ready', contract: 1 }, '*']]);
  inside.say({ source: 'other', type: 'can' });
  assert.deepEqual(inside.posted, []);
  // Now it is known where the host lives, and it hears what waited for that.
  inside.say({ source: 'ikame-host', type: 'can', askAgent: true });
  framed.post({ source, type: 'askAgent', text: 'Đọc file', files: [] });
  assert.deepEqual(inside.posted.splice(0), [[{ source, type: 'dirty', dirty: true }, HOST], [{ source, type: 'askAgent', text: 'Đọc file', files: [] }, HOST]]);
  // A sandboxed host has no name that a message could be sent to.
  inside.say({ source: 'ikame-host', type: 'theme', theme: 'dark' }, undefined, 'null');
  framed.post({ source, type: 'dirty', dirty: false });
  assert.deepEqual(inside.posted, [[{ source, type: 'dirty', dirty: false }, '*']]);

  const alone = page(`#ikame=${encode({ token: 'bí-mật' })}`, false);
  const host = connectHost();
  host.post({ source, type: 'ready', contract: 1 });
  host.post({ source, type: 'dirty', dirty: true });
  alone.say({ source: 'ikame-host', type: 'can', askAgent: true }, globalThis.window);
  assert.deepEqual([alone.posted, host.can.askAgent], [[], false]);
});

test('a new address in the frame loads the page anew, also when it is alone or began without a key', () => {
  for (const [start, framed] of [[`#ikame=${encode({ token: 't' })}`, true], [`#ikame=${encode({ token: 't' })}`, false], ['', true]] as const) {
    const { go } = page(start, framed);
    connectHost();
    assert.equal(go('#top'), 0);
    assert.equal(go(`#ikame=${encode({ token: 't', board: 'nha-bep' })}`), 1);
  }
});

test('a new address waits until everything is saved, and is followed once', () => {
  for (const framed of [true, false]) {
    const { go } = page(`#ikame=${encode({ token: 't' })}`, framed);
    const host = connectHost();
    const dirty = (now: boolean) => host.post({ source: 'ikame-asset-board', type: 'dirty', dirty: now });
    dirty(true);
    assert.equal(go(`#ikame=${encode({ token: 't', board: 'nha-bep' })}`), 0);
    // The person thinks of another one while the disk says no.
    assert.equal(go(`#ikame=${encode({ token: 't', board: 'phong-ngu' })}`), 0);
    dirty(true);
    assert.equal(go('#top'), 0);
    dirty(false);
    assert.equal(go('#top'), 1);
  }
  const { go } = page('');
  const host = connectHost();
  for (const dirty of [true, false]) host.post({ source: 'ikame-asset-board', type: 'dirty', dirty });
  assert.equal(go('#top'), 0, 'without a new address saving loads nothing anew');
});

test('unsaved work goes first, but with another key there is nothing to wait for: the old one saves nothing any more', () => {
  const source = 'ikame-asset-board';
  const { go } = page(`#ikame=${encode({ token: 't' })}`);
  const host = connectHost();
  host.post({ source, type: 'dirty', dirty: true });
  assert.equal(go(`#ikame=${encode({ token: 't', board: 'nha-bep' })}`), 0);
  assert.equal(go(`#ikame=${encode({ token: 'new' })}`), 1);
});

test('after an update the page loads itself anew, but not while something is unsaved or in the hands of a person', () => {
  mock.timers.enable({ apis: ['setTimeout'] });
  try {
    const { reloads } = page(`#ikame=${encode({ token: 't' })}`);
    const host = connectHost();
    let isInHand = true;
    host.waitFor(() => isInHand);
    host.post({ source: 'ikame-asset-board', type: 'dirty', dirty: true });
    host.renew();
    mock.timers.tick(5000);
    host.post({ source: 'ikame-asset-board', type: 'dirty', dirty: false });
    mock.timers.tick(5000);
    assert.equal(reloads(), 0, 'words stand in the box');
    isInHand = false;
    mock.timers.tick(1000);
    assert.equal(reloads(), 1);

    const calm = page(`#ikame=${encode({ token: 't' })}`);
    connectHost().renew();
    assert.equal(calm.reloads(), 1, 'at once when nothing holds it');
  } finally { mock.timers.reset(); }
});
