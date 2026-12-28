import type { Pictures } from '../../shared/types.ts';
import type { Answer, Call } from './worker.ts';

interface Waiting { done(value: any): void; fail(error: Error): void }

/** Picture work in a worker. It starts with the first call. Every failure rejects with a sentence for the person. */
export function createPictures(): Pictures {
  const waiting = new Map<number, Waiting>();
  let worker: Worker | null = null;
  let last = 0;

  const start = () => {
    const made = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    made.onmessage = ({ data: { id, value, error } }: MessageEvent<Answer>) => {
      const call = waiting.get(id);
      waiting.delete(id);
      if (error === undefined) call?.done(value); else call?.fail(new Error(error));
    };
    made.onerror = (event) => {
      console.error('picture worker:', event.message);
      made.terminate();
      worker = null; // the next call starts a new one
      const left = [...waiting.values()];
      waiting.clear();
      for (const { fail } of left) fail(new Error('Phần xử lý ảnh bị dừng giữa chừng. Hãy thử lại.'));
    };
    return made;
  };
  const ask = <K extends keyof Pictures>(name: K) => (...args: Parameters<Pictures[K]>): ReturnType<Pictures[K]> =>
    new Promise((done, fail) => {
      worker ??= start();
      waiting.set(++last, { done, fail });
      worker.postMessage({ id: last, name, args } satisfies Call);
    }) as ReturnType<Pictures[K]>;

  return {
    takeIn: ask('takeIn'), normalise: ask('normalise'), open: ask('open'), cut: ask('cut'), finish: ask('finish'), graft: ask('graft'),
    exportPicture: ask('exportPicture'), overview: ask('overview'), sample: ask('sample'), contact: ask('contact'),
  };
}
