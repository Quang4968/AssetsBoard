/** Codex, the part of the ChatGPT app that other programs on this machine may talk to: where it is, and a line to it. */
import { execFile, spawn } from 'node:child_process';
import { access, constants, readdir, readlink, stat } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { createInterface } from 'node:readline';

/** A program, and what stands before its own arguments. */
export type Program = readonly [command: string, ...before: string[]];
/** `isOld`: the app is there, but it is one from before it brought Codex along. */
export interface Found { programs: Program[]; isOld: boolean }

/** Where to look. */
export interface Where {
  platform: string;
  home: string;
  /** Folders with programs. */
  path: string[];
  /** Folders with apps. On Windows the one where they keep what is theirs. */
  apps: string[];
  /** Wherever else the person keeps the app. On Windows the only way to it. */
  search(): Promise<string[]>;
}

/** The app has had two names, and two places for the program. */
const APPS = ['ChatGPT.app', 'Codex.app'];
const INSIDE = ['Contents/Resources/codex-cli/bin/codex', 'Contents/Resources/codex'];
const APP_ID = 'com.openai.codex';
/** What Windows calls the app, and the one from before it, which goes on beside it and has no Codex. */
const [PACKAGE, CLASSIC] = ['OpenAI.Codex_2p2nqsd0c76g0', 'OpenAI.ChatGPT-Desktop_2p2nqsd0c76g0'];
/** npm starts Codex by a script, and Windows starts no script without a shell. This is the program behind it. */
const NPM = 'node_modules/@openai/codex/node_modules/@openai/codex-win32-x64/vendor/x86_64-pc-windows-msvc/bin';
const PACKAGES = 'HKCU\\Software\\Classes\\Local Settings\\Software\\Microsoft\\Windows\\CurrentVersion\\AppModel\\Repository\\Packages';
const FOLDER = /[a-z]:\\[^\r\n]*\\OpenAI\.Codex_[^\\\r\n]+/gi;
const LOCAL = process.env.LOCALAPPDATA ?? join(homedir(), 'AppData/Local');

const spotlight = (): Promise<string[]> => new Promise((done) => {
  execFile('/usr/bin/mdfind', [`kMDItemCFBundleIdentifier == "${APP_ID}"`], { timeout: 3000 }, (error, said) => done(error ? [] : said.split('\n').filter(Boolean)));
});
/**
 * On Windows the folder of the app is called after its version, and nobody may look around where it lies. A name that Windows keeps for one of the programs in it
 * leads there. Whoever has switched that name off still has the folder in the registry.
 */
const packaged = (): Promise<string[]> =>
  readlink(join(LOCAL, 'Microsoft/WindowsApps', PACKAGE, 'codex-core-command-runner.exe')).then((runner) => runner.match(FOLDER) ?? [], () => new Promise((done) => {
    const reg = join(process.env.SystemRoot ?? 'C:/Windows', 'System32/reg.exe');
    execFile(reg, ['query', PACKAGES, '/s', '/v', 'PackageRootFolder'], { timeout: 3000, windowsHide: true }, (error, said) => done(error ? [] : said.match(FOLDER) ?? []));
  }));

const here = (): Where => ({
  platform: process.platform, home: homedir(), path: (process.env.PATH ?? '').split(delimiter).filter(Boolean),
  ...(process.platform === 'win32' ? { apps: [LOCAL], search: packaged } : { apps: ['/Applications', join(homedir(), 'Applications')], search: spotlight }),
});

const isThere = (path: string): Promise<boolean> => access(path).then(() => true, () => false);
const isProgram = async (path: string): Promise<boolean> =>
  (await stat(path).catch(() => null))?.isFile() === true && access(path, constants.X_OK).then(() => true, () => false);
async function only(paths: string[], fits: (path: string) => Promise<boolean>): Promise<string[]> {
  const fit = await Promise.all(paths.map(fits));
  return paths.filter((_, n) => fit[n]);
}
const inApps = (apps: string[]): Promise<string[]> => only(apps.flatMap((app) => INSIDE.map((path) => join(app, path))), isProgram);

/** Every Codex on this machine that may be the one, the likeliest first. */
export async function findCodex(where: Where = here()): Promise<Found> {
  if (where.platform === 'win32') return onWindows(where);
  const { platform, home, path, apps: folders, search } = where;
  const apps = platform === 'darwin' ? folders.flatMap((folder) => APPS.map((app) => join(folder, app))) : [];
  let own = await inApps(apps);
  if (platform === 'darwin' && !own.length) own = await inApps(await search());
  // An app that was started from the Dock has none of the usual folders in its PATH.
  const others = await only([...path, '/opt/homebrew/bin', '/usr/local/bin', join(home, '.local/bin')].map((folder) => join(folder, 'codex')), isProgram);
  const paths = [...new Set([...own, ...others])];
  return { programs: paths.map((one) => [one] as const), isOld: !paths.length && (await only(apps, isThere)).length > 0 };
}

/**
 * On some machines nothing in the folder of the app can be started from outside. There the app lays a copy of Codex into a folder of the person, one for each
 * version. On the others it starts Codex where it is, and the last copy stays behind and gets old. Only a try tells them apart, so all of them are named, the
 * newest first, and of two that are as new as each other the copy.
 */
async function onWindows({ path, apps: [local = ''], search }: Where): Promise<Found> {
  const programsIn = (folders: string[]) => only(folders.map((folder) => join(folder, 'codex.exe')), isProgram);
  const copies = join(local, 'OpenAI/Codex/bin');
  // One whose name begins with a dot is not finished.
  const versions = (await readdir(copies).catch(() => [])).filter((name) => !name.startsWith('.'));
  const inside = (await search()).flatMap((app) => [join(app, 'app/resources/codex-cli/bin'), join(app, 'app/resources')]);
  const own = await programsIn([...versions.map((name) => join(copies, name)), copies, ...inside]);
  const written = new Map(await Promise.all(own.map(async (one) => [one, (await stat(one).catch(() => null))?.mtimeMs ?? 0] as const)));
  own.sort((a, b) => written.get(b)! - written.get(a)!);
  const others = await programsIn([join(local, 'Programs/OpenAI/Codex/bin'), ...path.flatMap((folder) => [folder, join(folder, NPM)])]);
  const paths = [...new Set([...own, ...others])];
  return { programs: paths.map((one) => [one] as const), isOld: !paths.length && await isThere(join(local, 'Packages', CLASSIC)) };
}

/** What Codex tells by itself, e.g. that a picture is there. */
export interface Note { method: string; params: Record<string, any> }

export interface Line {
  /** Asks and waits for the answer. Fails with CodexError. */
  ask<T = any>(method: string, params?: object, patience?: number): Promise<T>;
  /** Codex ends as soon as nobody is on the line any more. */
  end(): void;
  /** Resolves once it has ended, whoever wanted that. */
  gone: Promise<void>;
}

/** `kind`: `gone` when the program has ended, `silent` when it does not answer, `refused` when it says no. The message is its own, never for a person. */
export class CodexError extends Error {
  readonly kind: 'gone' | 'silent' | 'refused';
  constructor(kind: CodexError['kind'], message: string) { super(message); this.name = 'CodexError'; this.kind = kind; }
}

/** ms. It answers in a second or two; only what asks OpenAI takes longer. */
const PATIENCE = 30_000;
/** ms. One that has not ended by then is ended by force. */
const FORCE = 1000;
/** So much of what it complains about is kept, for the log. */
const COMPLAINTS = 600;
/** Codex may ask things too, like whether it may run a command. Nobody is here to answer, and nothing we want of it needs that. */
const NOBODY = { code: -32601, message: 'Nobody can answer that here.' };

/**
 * Starts Codex and greets it. An option that its version does not know would keep it from starting at all, so it gets only this one, which is as old as Codex:
 * whoever uses it with another provider has an account there, and that one draws nothing. `version`: of this program, which tells OpenAI who is asking. `begun`
 * gets the line at once, for whoever cannot wait until Codex has greeted back.
 */
export async function openLine([command, ...before]: Program, version: string, hear: (note: Note) => void, begun: (line: Line) => void = () => {}): Promise<Line> {
  const child = spawn(command, [...before, '-c', 'model_provider="openai"', 'app-server'], { stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, cwd: tmpdir() });
  const waiting = new Map<number, { done(value: any): void; fail(error: Error): void }>();
  let last = 0;
  let complaints = '';
  let ended: CodexError | null = null;

  const end = (why: string) => {
    ended ??= new CodexError('gone', `${why}${complaints && `: ${complaints.trim()}`}`);
    for (const { fail } of waiting.values()) fail(ended);
    waiting.clear();
  };
  const gone = new Promise<void>((done) => {
    child.on('error', (error) => { end(error.message); done(); });
    child.on('close', (code, signal) => { end(`it ended with ${signal ?? code}`); done(); });
  });
  child.stderr.on('data', (data: Buffer) => { complaints = (complaints + data.toString()).slice(-COMPLAINTS); });
  // Its end is told by `close`.
  child.stdin.on('error', () => undefined);
  const write = (message: object) => { child.stdin.write(`${JSON.stringify(message)}\n`); };

  createInterface({ input: child.stdout }).on('line', (text) => {
    let message: any;
    try { message = JSON.parse(text); } catch { return; /* not for us */ }
    const { id, method, params, result, error } = message ?? {};
    if (typeof method === 'string') {
      if (id === undefined) hear({ method, params: params ?? {} }); else write({ id, error: NOBODY });
      return;
    }
    const asked = waiting.get(id);
    waiting.delete(id);
    if (error) asked?.fail(new CodexError('refused', String(error.message ?? 'no reason'))); else asked?.done(result);
  });

  const ask = <T>(method: string, params: object = {}, patience = PATIENCE): Promise<T> => new Promise<T>((done, fail) => {
    if (ended) { fail(ended); return; }
    const id = ++last;
    const late = setTimeout(() => { waiting.delete(id); fail(new CodexError('silent', `${method}: no answer in ${patience} ms`)); }, patience);
    const over = <A>(then: (value: A) => void) => (value: A) => { clearTimeout(late); then(value); };
    waiting.set(id, { done: over(done), fail: over(fail) });
    write({ id, method, params });
  });

  const line: Line = {
    ask, gone,
    end() {
      child.stdin.end();
      // It hears that nobody is on the line any more and ends. A Mac can tell it once more, but on Windows this would cut it off in the middle of something.
      if (process.platform !== 'win32') child.kill();
      const force = setTimeout(() => child.kill('SIGKILL'), FORCE);
      void gone.then(() => clearTimeout(force));
    },
  };
  begun(line);
  try {
    await ask('initialize', { clientInfo: { name: 'asset_board', title: 'Asset Board', version }, capabilities: { experimentalApi: true, requestAttestation: false } });
  } catch (error) { line.end(); throw error; }
  write({ method: 'initialized' });
  return line;
}
