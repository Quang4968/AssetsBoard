/** Messages in JSON, one on each line, with a program that runs beside this one. So Codex is talked to, and the Antigravity CLI. */
import type { ChildProcessWithoutNullStreams } from 'node:child_process';

/** What the program tells by itself, e.g. that a picture is there. */
export interface Note { method: string; params: Record<string, any> }

export interface Talk {
  /** Asks and waits for the answer. Fails with LineError. */
  ask<T = any>(method: string, params?: object, patience?: number): Promise<T>;
  /** Says what has no answer. */
  tell(method: string, params?: object): void;
  /** Resolves once the program has ended, whoever wanted that. */
  gone: Promise<void>;
}

/**
 * `kind`: `gone` when the program has ended, `silent` when it does not answer, `refused` when it says no, with the number that it has for this. The message is its own,
 * never for a person.
 */
export class LineError extends Error {
  readonly kind: 'gone' | 'silent' | 'refused';
  readonly code: number | null;
  constructor(kind: LineError['kind'], message: string, code: number | null = null) { super(message); this.name = 'LineError'; this.kind = kind; this.code = code; }
}

/** ms. It answers in a second or two; only what asks its maker takes longer. */
const PATIENCE = 30_000;
/** ms. A helper that it has started may hold its line open for ever. */
const LINGER = 500;
/** So much of what it complains about is kept, for the log. */
const COMPLAINTS = 600;
/** It may ask things too, like whether it may run a command. Nobody is here to answer, and nothing we want of it needs that. */
const NOBODY = { code: -32601, message: 'Nobody can answer that here.' };

/** `common` stands in every message. `reply`: the answer to the few questions of the program that have one here. */
export function talkTo(child: ChildProcessWithoutNullStreams, hear: (note: Note) => void, common: object = {}, reply: (method: string) => object | null = () => null): Talk {
  const waiting = new Map<number, { done(value: any): void; fail(error: Error): void }>();
  let last = 0;
  let complaints = '';
  let ended: LineError | null = null;

  const end = (why: string) => {
    ended ??= new LineError('gone', `${why}${complaints && `: ${complaints.trim()}`}`);
    for (const { fail } of waiting.values()) fail(ended);
    waiting.clear();
  };
  const gone = new Promise<void>((done) => {
    child.on('error', (error) => { end(error.message); done(); });
    const over = (code: number | null, signal: string | null) => {
      end(`it ended with ${signal ?? code}`);
      for (const one of [child.stdout, child.stderr]) one.destroy();
      done();
    };
    child.on('close', over).on('exit', (code, signal) => { setTimeout(over, LINGER, code, signal).unref(); });
  });
  child.stderr.on('data', (data: Buffer) => { complaints = (complaints + data.toString()).slice(-COMPLAINTS); });
  // Its end is told by `close`.
  child.stdin.on('error', () => undefined);
  const write = (message: object) => { child.stdin.write(`${JSON.stringify({ ...common, ...message })}\n`); };

  function take(text: string): void {
    let message: any;
    try { message = JSON.parse(text); } catch { return; /* not for us */ }
    const { id, method, params, result, error } = message ?? {};
    if (typeof method === 'string') {
      const answer = id === undefined ? null : reply(method);
      if (id === undefined) hear({ method, params: params ?? {} }); else write(answer ? { id, result: answer } : { id, error: NOBODY });
      return;
    }
    const asked = waiting.get(id);
    waiting.delete(id);
    if (error) asked?.fail(new LineError('refused', String(error.message ?? 'no reason'), typeof error.code === 'number' ? error.code : null)); else asked?.done(result);
  }
  // Not by readline: that one also breaks a line at signs which may well stand in the words of a person, and then the message is lost.
  let parts: string[] = [];
  child.stdout.setEncoding('utf8').on('data', (data: string) => {
    const [first = '', ...others] = data.split('\n');
    parts.push(first);
    for (const next of others) { take(parts.join('')); parts = [next]; }
  });

  return {
    gone,
    tell(method, params) { write({ method, params }); },
    ask: <T>(method: string, params: object = {}, patience = PATIENCE): Promise<T> => new Promise<T>((done, fail) => {
      if (ended) { fail(ended); return; }
      const id = ++last;
      const late = setTimeout(() => { waiting.delete(id); fail(new LineError('silent', `${method}: no answer in ${patience} ms`)); }, patience);
      const over = <A>(then: (value: A) => void) => (value: A) => { clearTimeout(late); then(value); };
      waiting.set(id, { done: over(done), fail: over(fail) });
      write({ id, method, params });
    }),
  };
}
