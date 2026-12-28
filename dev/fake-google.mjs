// Plays the web for whoever fetches the Antigravity CLI: the list that says where Google has it, and the file there. What is in the file behaves like
// dev/fake-agy.mjs. On Windows, where only an .exe is a program, it is Node itself: that one can be started and tells a version, and no more.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const isWindows = process.platform === 'win32';
const REGISTRY = 'https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json';
const SYSTEM = `${isWindows ? 'windows' : process.platform}-${process.arch === 'arm64' ? 'aarch64' : 'x86_64'}`;
/** In so many pieces a file arrives. */
const PIECES = 10;

/** The bytes of a program that plays the scenario, see fake-agy.mjs. */
export const programFor = (scenario) => (isWindows ? readFileSync(process.execPath)
  : Buffer.from(`#!${process.execPath}\nprocess.argv.splice(2, 0, ${JSON.stringify(scenario)});\nimport(${JSON.stringify(pathToFileURL(join(import.meta.dirname, 'fake-agy.mjs')).href)});\n`));

/** The file as Google has it: the program itself for Windows, and packed for a Mac. */
function fileOf(program) {
  if (isWindows) return program;
  const folder = mkdtempSync(join(tmpdir(), 'asset-board-google-'));
  try {
    writeFileSync(join(folder, 'antigravity'), program, { mode: 0o755 });
    return execFileSync('/usr/bin/tar', ['-czf', '-', '-C', folder, 'antigravity']);
  } finally { rmSync(folder, { recursive: true, force: true }); }
}

/**
 * `change` gets what stands in the list for this system, and the entry around it, and may make something else of both. `way`: 'cut' when the line breaks off in the
 * middle of the file, 'gone' when it is not there. `half` is waited for in the middle of it.
 */
export function fakeGoogle({ program, version = '1.6.4', change = () => {}, way = 'well', half = async () => {} }) {
  const file = fileOf(program);
  const place = 'https://storage.googleapis.com/antigravity-public/antigravity-cli';
  const build = {
    archive: isWindows ? `${place}/${version}-57/windows-x64/cli_windows_x64.exe` : `${place}/${version}-57/darwin-arm/cli_mac_arm64.tar.gz`,
    cmd: isWindows ? './cli_windows_x64.exe' : './antigravity', args: ['acp', '--process-per-session'], sha256: createHash('sha256').update(file).digest('hex'),
  };
  const entry = { id: 'antigravity-acp', name: 'Google Antigravity', version, distribution: { binary: { [SYSTEM]: build, 'some-other': {} } } };
  change(build, entry);
  /** Every address that was asked for. */
  const asked = [];
  const fetch = async (address, { signal } = {}) => {
    asked.push(String(address));
    signal?.throwIfAborted();
    if (address === REGISTRY) return Response.json({ version: '1.0.0', agents: [{ id: 'amp-acp' }, entry] });
    if (address !== build.archive || way === 'gone') return new Response('no', { status: 404 });
    let n = 0;
    const body = new ReadableStream({
      async pull(out) {
        if (n === PIECES / 2) await half();
        if (signal?.aborted) { out.error(signal.reason); return; }
        if (n === PIECES / 2 && way === 'cut') { out.error(new TypeError('terminated')); return; }
        out.enqueue(new Uint8Array(file.subarray(Math.floor((file.length * n) / PIECES), Math.floor((file.length * (n + 1)) / PIECES))));
        if (++n === PIECES) out.close();
      },
    });
    return new Response(body, { headers: { 'content-length': String(file.length) } });
  };
  return { fetch, asked, sha256: build.sha256 };
}
