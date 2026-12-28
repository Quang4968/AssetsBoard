/** Gemini on this machine: the Antigravity CLI of Google, which the server starts by itself and asks with the account that is signed in there. */
import type { Local } from '../shared/types.ts';
import type { Program } from './codex.ts';
import type { LocalWriter } from './writers.ts';

export interface AgyOptions {
  /** A folder of this program alone: what is fetched lies there, and there is no project around it. */
  folder: string;
  home?: string;
  fetch: typeof fetch;
  openAddress(address: string): void;
  log(line: string): void;
  /** A stand-in, for tests. */
  program?: Program;
}

const NONE: Local = { state: 'missing', done: null, back: null, asked: null };

export function createAgy(_options: AgyOptions): LocalWriter {
  return { look: async () => NONE, step: async () => NONE, ask: async () => { throw new Error('not made yet'); }, stop: async () => undefined };
}
