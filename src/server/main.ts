/**
 * Starts the server from another program:
 *   node dist/server/main.js --project <folder> [--port N] [--frame-ancestors "vscode-webview: vscode-file:"] [--with-parent]
 * Prints one line {"origin", "address", "token"} once it answers; everything else goes to stderr. `address` holds the key: hand
 * it to the frame, do not write it down. With --with-parent it also ends when its stdin closes, so it never outlives its host.
 * With the `token` of an earlier run in the variable ASSET_BOARD_TOKEN a page that is still open goes on. That is no option,
 * because everybody can read the options of a process.
 */
import { parseArgs } from 'node:util';
import { startServer, type RunningServer } from './server.ts';

const USAGE = 'usage: main.js --project <folder> [--port N] [--frame-ancestors "vscode-webview: vscode-file:"] [--with-parent]';
const say = (line: string) => { process.stderr.write(`${line}\n`); };
// A host that no longer reads the log is no reason to end.
process.stderr.on('error', () => undefined);

function readOptions() {
  const text = { type: 'string' } as const;
  const { values } = parseArgs({ options: { project: text, port: text, 'frame-ancestors': text, 'with-parent': { type: 'boolean' } } });
  const port = values.port === undefined ? undefined : Number(values.port);
  if (!values.project) throw new Error('--project is missing');
  if (port !== undefined && (!Number.isInteger(port) || port < 0 || port > 65535)) throw new Error('--port needs a number from 0 to 65535');
  return {
    project: values.project, port, frameAncestors: values['frame-ancestors']?.split(/\s+/).filter(Boolean), withParent: values['with-parent'],
    token: process.env.ASSET_BOARD_TOKEN || undefined,
  };
}

let options: ReturnType<typeof readOptions>;
try { options = readOptions(); } catch (error) { say(`${(error as Error).message}\n${USAGE}`); process.exit(2); }

let server: RunningServer;
try { server = await startServer({ ...options, log: say }); } catch (error) { say((error as Error).message); process.exit(1); }

const stop = () => { server.stop().then(() => process.exit(0), (error: unknown) => { say(String(error)); process.exit(1); }); };
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(signal, stop);
if (options.withParent) process.stdin.on('end', stop).on('close', stop).on('error', stop).resume();
process.stdout.write(`${JSON.stringify({ origin: server.origin, address: server.address(), token: server.token })}\n`);
