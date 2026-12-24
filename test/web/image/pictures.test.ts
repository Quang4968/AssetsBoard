import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createPictures } from '../../../src/web/image/pictures.ts';
import type { Answer, Call } from '../../../src/web/image/worker.ts';

/** Stands in for the browser's Worker: keeps the calls, the test answers them. */
class FakeWorker {
  static made: FakeWorker[] = [];
  calls: Call[] = [];
  ended = false;
  onmessage: ((event: { data: Answer }) => void) | null = null;
  onerror: ((event: { message: string }) => void) | null = null;
  constructor(address: URL, options: { type: string }) {
    assert.deepEqual([address.pathname.split('/').at(-1), options.type], ['worker.ts', 'module']);
    FakeWorker.made.push(this);
  }
  postMessage(call: Call): void { this.calls.push(call); }
  terminate(): void { this.ended = true; }
}
Object.assign(globalThis, { Worker: FakeWorker });
const fresh = () => { FakeWorker.made = []; return createPictures(); };
const picture = new Blob(['x']);

test('calls reach the worker in order and get their own answers', async () => {
  const pictures = fresh();
  assert.equal(FakeWorker.made.length, 0, 'nothing starts before the first call');
  const [one, two] = [pictures.takeIn(picture, 3, 2, 5), pictures.normalise(picture, 100)];
  const [worker] = FakeWorker.made;
  assert.deepEqual(worker!.calls.map(({ name, args }) => [name, args.slice(1)]), [['takeIn', [3, 2, 5]], ['normalise', [100]]]);
  worker!.onmessage!({ data: { id: worker!.calls[1]!.id, value: 'second' } });
  worker!.onmessage!({ data: { id: worker!.calls[0]!.id, error: 'Tệp này không mở được.' } });
  assert.equal(await two, 'second');
  await assert.rejects(one, { message: 'Tệp này không mở được.' });
  assert.equal(FakeWorker.made.length, 1);
});

test('when the worker breaks, pending calls fail with a sentence and the next call starts a new one', async (t) => {
  t.mock.method(console, 'error', () => {});
  const pictures = fresh();
  const lost = pictures.exportPicture(picture, { size: null, square: false, margin: 0 });
  FakeWorker.made[0]!.onerror!({ message: 'boom' });
  await assert.rejects(lost, /Hãy thử lại/);
  assert.ok(FakeWorker.made[0]!.ended);
  const next = pictures.normalise(picture, 1);
  FakeWorker.made[1]!.onmessage!({ data: { id: FakeWorker.made[1]!.calls[0]!.id, value: 'fine' } });
  assert.equal(await next, 'fine');
});
