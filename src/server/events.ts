/** The open event streams of the pages (server-sent events). */
import type { ServerResponse } from 'node:http';
import type { ServerEvent } from '../shared/types.ts';

export interface Events {
  /** Starts the stream of a page; `hello` is the first thing it gets. */
  join(page: string, response: ServerResponse, hello: ServerEvent): void;
  /** `to`: only pages it accepts. */
  send(event: ServerEvent, to?: (page: string) => boolean): void;
  /** Is any page there to hear something? */
  any(): boolean;
  has(page: string): boolean;
  /** Is a page there, or was one until so many ms ago? */
  recently(ms: number): boolean;
  stop(): void;
}

/** `left` hears of a page whose stream has ended. `beat`: ms between comments that keep the line open and show a page that is gone. */
export function createEvents(left: (page: string) => void, beat = 20_000): Events {
  const streams = new Map<ServerResponse, string>();
  const timer = setInterval(() => { for (const stream of streams.keys()) stream.write(':\n\n'); }, beat);
  timer.unref();
  let stopped = false;
  let last = -Infinity;
  const line = (event: ServerEvent) => `data: ${JSON.stringify(event)}\n\n`;
  return {
    join(page, response, hello) {
      if (response.destroyed) return;
      if (stopped) { response.destroy(); return; }
      response.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store' });
      response.write(line(hello));
      streams.set(response, page);
      const gone = () => { if (streams.delete(response)) { last = performance.now(); left(page); } };
      response.on('close', gone).on('error', gone);
    },
    send(event, to = () => true) { for (const [stream, page] of streams) if (to(page)) stream.write(line(event)); },
    any: () => streams.size > 0,
    has: (page) => [...streams.values()].includes(page),
    recently: (ms) => streams.size > 0 || performance.now() - last < ms,
    stop() { stopped = true; clearInterval(timer); for (const stream of streams.keys()) stream.end(); streams.clear(); },
  };
}
