/**
 * The Claude app of this machine: whether it is there, and how it is started, brought to the front or given a file. Nothing goes through a shell, and no argument holds
 * anything from outside.
 */
import { execFile, spawn } from 'node:child_process';
import { lstat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { inRegistry, LOCAL, spotlight } from './codex.ts';

export interface ClaudeApp {
  isThere(): Promise<boolean>;
  /** Starts it, or brings it to the front as it is. Fails when that cannot be done. */
  show(): Promise<void>;
  /** Hands it the connector, and it asks the person whether they want that. It fails like `show`. */
  install(file: string): Promise<void>;
  /** The person has it before them, and no other program. */
  isInFront(): Promise<boolean>;
}
/** What it takes of a machine. */
export interface Machine {
  platform: string;
  /** Folders with apps. On Windows the one where they keep what is theirs. */
  apps: string[];
  /** Wherever else the app lies. */
  search(): Promise<string[]>;
  /** Runs a program to its end, and gives back what it said. */
  run(program: string, ...args: string[]): Promise<string>;
  /** Starts a program that goes on by itself. */
  start(program: string, ...args: string[]): Promise<void>;
}

const APP_ID = 'com.anthropic.claudefordesktop';
/** What Windows calls the app, once from Anthropic and once from the store of Microsoft, and the name it keeps for the program of each. */
const NAMES = [['Claude_pzs8sxrjxfjjc', 'claude-desktop.exe'], ['AnthropicPBC.Claude_fnn82j28hfe8t', 'claude-desktop-msstore.exe']] as const;
const FOLDER = /[a-z]:\\[^\r\n]*\\(?:Claude_[^\\\r\n]+__pzs8sxrjxfjjc|AnthropicPBC\.Claude_[^\\\r\n]+__fnn82j28hfe8t)/gi;
const EXPLORER = join(process.env.SystemRoot ?? 'C:/Windows', 'explorer.exe');
/** The page of the app that takes a connector by hand. */
const BY_HAND = 'claude://claude.ai/settings/desktop/extensions';

export const here = (): Machine => ({
  platform: process.platform,
  ...(process.platform === 'win32' ? { apps: [LOCAL], search: () => inRegistry(FOLDER) }
    : { apps: ['/Applications', join(homedir(), 'Applications')], search: () => spotlight(APP_ID) }),
  run: (program, ...args) => new Promise((done, fail) => { execFile(program, args, { timeout: 10_000 }, (error, said) => { if (error) fail(error); else done(said); }); }),
  start: (program, ...args) => new Promise((done, fail) => { spawn(program, args, { detached: true, stdio: 'ignore' }).on('error', fail).on('spawn', done).unref(); }),
});

/** Not `access`: what Windows keeps for the program of a package is a name that cannot be opened like a file. */
async function only(paths: string[]): Promise<string[]> {
  const found = await Promise.all(paths.map((path) => lstat(path).then(() => true, () => false)));
  return paths.filter((_, n) => found[n]);
}

/** `openAddress` hands an address of the app to the system. */
export const createClaudeApp = (openAddress: (address: string) => void, machine = here()): ClaudeApp =>
  (machine.platform === 'win32' ? onWindows(machine, openAddress) : onMac(machine));

function onMac({ apps, search, run }: Machine): ClaudeApp {
  const open = async (...file: string[]) => { await run('/usr/bin/open', '-b', APP_ID, ...file); };
  return {
    show: () => open(), install: (file) => open(file),
    isThere: async () => (await only(apps.map((folder) => join(folder, 'Claude.app')))).length > 0 || (await search()).length > 0,
    isInFront: () => run('/usr/bin/lsappinfo', 'info', '-only', 'bundleid', APP_ID).then((said) => said.includes('(in front)'), () => false),
  };
}

function onWindows({ apps: [local = ''], search, start }: Machine, openAddress: (address: string) => void): ClaudeApp {
  /** By the names that Windows keeps, or else where the app itself lies, or where it lay before it was a package. */
  async function programs(): Promise<string[]> {
    const named = await only(NAMES.map(([family, name]) => join(local, 'Microsoft/WindowsApps', family, name)));
    return named.length ? named : only([...(await search()).map((folder) => join(folder, 'app/Claude.exe')), join(local, 'AnthropicClaude/claude.exe')]);
  }
  async function begin(...file: string[]): Promise<boolean> {
    for (const program of await programs()) try { await start(program, ...file); return true; } catch { /* some may not be started from outside */ }
    return false;
  }
  let isHandedOver = false;
  return {
    isThere: async () => (await programs()).length > 0,
    // The address leads to the app wherever it lies.
    async show() { if (!(await begin())) openAddress('claude://claude.ai/new'); },
    /** Nobody can tell whether the app has understood. Whoever has to press once more gets the page of the app and the file beside each other, to drag it there. */
    async install(file) {
      isHandedOver = !isHandedOver && await begin(file);
      if (isHandedOver) return;
      openAddress(BY_HAND);
      await start(EXPLORER, dirname(file));
    },
    // Windows itself lets no program take the keyboard away from another one that somebody works in. It blinks in the taskbar instead.
    isInFront: async () => true,
  };
}
