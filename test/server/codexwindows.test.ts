/** Codex on Windows: which one is taken, tried on folders that are made up. */
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { readlink } from 'node:fs/promises';
import { join } from 'node:path';
import { suite, test, type TestContext } from 'node:test';
import { findCodex, type Program, type Where } from '../../src/server/codex.ts';
import { createChatGpt } from '../../src/server/chatgpt.ts';
import { codex, later, NO_LINKS, tempFolder } from './help.ts';

const APP = 'WindowsApps/OpenAI.Codex_26.1218.6710.0_x64__2p2nqsd0c76g0';
const NPM = 'npm/node_modules/@openai/codex/node_modules/@openai/codex-win32-x64/vendor/x86_64-pc-windows-msvc/bin/codex.exe';
/** One that spawn itself throws for, instead of telling it by an event: so Windows does with EPERM for a program that may not be started from outside. */
const [CLOSED, WHY] = process.platform === 'win32' ? ['C:/codex.cmd', 'EINVAL'] : ['/etc/hosts/codex.exe', 'ENOTDIR'];
function machine(t: TestContext) {
  const folder = tempFolder(t);
  let packages: string[] = [];
  const where: Where = { platform: 'win32', home: join(folder, 'home'), path: [join(folder, 'npm'), join(folder, 'tools')], apps: [join(folder, 'local')], search: async () => packages.map((one) => join(folder, one)) };
  const put = (path: string, day = '2026-12-01') => {
    const file = join(folder, path); mkdirSync(join(file, '..'), { recursive: true }); writeFileSync(file, 'MZ'); chmodSync(file, 0o755); utimesSync(file, new Date(day), new Date(day)); return file;
  };
  const found = async () => { const { programs, isOld } = await findCodex(where); return { isOld, paths: programs.map(([path]) => path.slice(folder.length + 1).replaceAll('\\', '/')) }; };
  return { folder, where, put, found, install: (...apps: string[]) => { packages = apps; } };
}

suite('where Codex is on Windows', () => {
  test('Windows 10: the newest finished copy, whatever is beside it', async (t) => {
    const { put, found, install } = machine(t);
    install(APP);
    put('local/OpenAI/Codex/bin/5d35d2790d1d3d7b/codex.exe', '2026-11-10');
    put('local/OpenAI/Codex/bin/6345be12207e4cb0/codex.exe', '2026-12-21');
    put('local/OpenAI/Codex/bin/b91d382ea836415f/rg.exe', '2026-12-22');
    put('local/OpenAI/Codex/bin/.staging-6345be12207e4cb0-DqXK9C/codex.exe', '2026-12-23');
    put(`${APP}/app/resources/codex.exe`, '2026-12-21');
    // As new as each other: the copy first, as it is the one that starts there.
    assert.deepEqual((await found()).paths, ['local/OpenAI/Codex/bin/6345be12207e4cb0/codex.exe', `${APP}/app/resources/codex.exe`, 'local/OpenAI/Codex/bin/5d35d2790d1d3d7b/codex.exe']);
  });
  test('Windows 11: the one in the app comes before the copy that was left behind', async (t) => {
    const { put, found, install } = machine(t);
    install(APP);
    put('local/OpenAI/Codex/bin/5d35d2790d1d3d7b/codex.exe', '2026-11-10');
    put(`${APP}/app/resources/codex.exe`, '2026-12-23');
    assert.deepEqual((await found()).paths, [`${APP}/app/resources/codex.exe`, 'local/OpenAI/Codex/bin/5d35d2790d1d3d7b/codex.exe']);
  });
  test('no app: the installer of OpenAI, then the folders for programs, and npm by the program behind its script', async (t) => {
    const { put, found } = machine(t);
    put('npm/codex'); put('npm/codex.cmd'); put(NPM); put('tools/codex.exe'); put('local/Programs/OpenAI/Codex/bin/codex.exe');
    assert.deepEqual(await found(), { isOld: false, paths: ['local/Programs/OpenAI/Codex/bin/codex.exe', NPM, 'tools/codex.exe'] });
  });
  test('only the app from before is there: that is an old one; nothing at all is missing', async (t) => {
    const { put, found } = machine(t);
    assert.deepEqual(await found(), { isOld: false, paths: [] });
    put('local/Packages/OpenAI.ChatGPT-Desktop_2p2nqsd0c76g0/Settings/settings.dat');
    assert.deepEqual(await found(), { isOld: true, paths: [] });
  });
  test('the name that Windows keeps for the runner leads to the folder of the app', { skip: NO_LINKS }, async (t) => {
    const { folder, put } = machine(t);
    const runner = put(`${APP}/app/resources/codex-command-runner.exe`);
    const alias = join(folder, 'local/Microsoft/WindowsApps/OpenAI.Codex_2p2nqsd0c76g0/codex-core-command-runner.exe');
    mkdirSync(join(alias, '..'), { recursive: true }); symlinkSync(runner, alias);
    assert.equal(join(await readlink(alias), '../../..'), join(folder, APP));
  });
});

test('one that Windows will not start throws at once, and the next one is taken', async (t) => {
  const { program } = codex(t);
  const lines: string[] = [];
  const programs: Program[] = [[CLOSED!], program];
  const chatgpt = createChatGpt({ version: '1', openAddress() {}, changed() {}, log: (line) => { lines.push(line); }, find: async () => ({ programs, isOld: false }) });
  later(t, () => chatgpt.stop());
  await chatgpt.look();
  assert.equal(chatgpt.account().state, 'ready');
  assert.match(lines.join('\n'), new RegExp(`does not answer: spawn ${WHY}`));
});

test('when none of them starts, the person hears that the app is an old one and shall be opened', async (t) => {
  const chatgpt = createChatGpt({ version: '1', openAddress() {}, changed() {}, log() {}, find: async () => ({ programs: [[CLOSED!]], isOld: false }) });
  later(t, () => chatgpt.stop());
  await chatgpt.look();
  assert.equal(chatgpt.account().state, 'old');
});
