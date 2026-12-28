/** Claude on this machine: what the person has it write lies here until the Claude app fetches it through the connector, see connector/, and brings the words back. */
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Local } from '../shared/types.ts';
import type { Address } from './http.ts';
import type { LocalWriter } from './writers.ts';

export interface DeskOptions {
  /** The connector looks for boards below the home folder. */
  home?: string;
  /** Also hands files and addresses of apps to the system. */
  openAddress(address: string): void;
  log(line: string): void;
}
export interface Desk extends LocalWriter {
  /** Tells the connector where this server is. */
  open(port: number): Promise<void>;
  /** A call of the connector. `parts`: what stands behind /claude/ in its address. */
  answer(request: IncomingMessage, response: ServerResponse, address: Address): Promise<void>;
}

const NONE: Local = { state: 'missing', done: null, back: null, asked: null };

export function createDesk(_options: DeskOptions): Desk {
  return {
    look: async () => NONE, step: async () => NONE, ask: async () => { throw new Error('not made yet'); }, stop: async () => undefined,
    open: async () => undefined, answer: async (_request, response) => { response.writeHead(404).end(); },
  };
}
