/** The Claude app: where it is on a Mac and on Windows, and what is started with which words, tried on machines that are made up. */
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { suite, test, type TestContext } from 'node:test';
import { createClaudeApp, here, type Machine } from '../../src/server/claudeapp.ts';
import { tempFolder, until } from './help.ts';

const FILE = join('own', 'claude', 'Asset-Board.mcpb');

function made(t: TestContext, platform: string) {
  const folder = tempFolder(t);
  /** Every program that was run, with the made-up folder cut off. */
  const ran: string[] = [];
  const opened: string[] = [];
  const it = { found: [] as string[], says: '', refuses: (_program: string) => false };
  const run = async (program: string, ...args: string[]) => {
    const path = program.startsWith(folder) ? program.slice(folder.length + 1).replaceAll('\\', '/') : program.replaceAll('\\', '/').split('/').at(-1)!;
    ran.push([path, ...args].join(' '));
    if (it.refuses(path)) throw new Error('EACCES');
    return it.says;
  };
  const machine: Machine = { platform, apps: [join(folder, 'apps'), join(folder, 'home/apps')], search: async () => it.found.map((one) => join(folder, one)), run, start: async (...call) => { await run(...call); } };
  const put = (path: string) => { mkdirSync(dirname(join(folder, path)), { recursive: true }); writeFileSync(join(folder, path), ''); };
  return Object.assign(it, { app: createClaudeApp((address) => { opened.push(address); }, machine), ran, opened, folder, put });
}

test('a program is run to its end, or started to go on by itself, with its words as they are', async (t) => {
  const { run, start } = here();
  const [node, file] = [process.execPath, join(tempFolder(t), 'có dấu & cách.txt')];
  assert.equal(await run(node, '-e', 'process.stdout.write(process.argv[1])', file), file);
  await assert.rejects(run(node, '-e', 'process.exit(1)'));
  await start(node, '-e', 'require("node:fs").writeFileSync(process.argv[1], "")', file);
  await until(() => existsSync(file));
  await assert.rejects(start(join(tempFolder(t), 'nothing.exe')), { code: 'ENOENT' });
});

suite('the Claude app on a Mac', () => {
  test('in one of the folders for apps, or wherever Spotlight finds it', async (t) => {
    const m = made(t, 'darwin');
    assert.equal(await m.app.isThere(), false);
    m.found = ['Tools/Claude.app'];
    assert.equal(await m.app.isThere(), true);
    m.found = [];
    m.put('home/apps/Claude.app/Contents/Info.plist');
    assert.equal(await m.app.isThere(), true);
    assert.deepEqual(m.ran, []);
  });

  test('it is asked for by its own name, so that no other program gets the connector', async (t) => {
    const m = made(t, 'darwin');
    await m.app.show();
    await m.app.install(FILE);
    assert.deepEqual([m.ran, m.opened], [['open -b com.anthropic.claudefordesktop', `open -b com.anthropic.claudefordesktop ${FILE}`], []]);
    m.refuses = () => true;
    await assert.rejects(m.app.show());
    await assert.rejects(m.app.install(FILE));
  });

  test('whether it is in front the system says, and when it does not, it is not', async (t) => {
    const m = made(t, 'darwin');
    m.says = '[ NULL ]  ASN:0x0-0x24d04ce: (in front) \n    bundleID="com.anthropic.claudefordesktop"\n';
    assert.equal(await m.app.isInFront(), true);
    m.says = m.says.replace('(in front) ', '');
    assert.equal(await m.app.isInFront(), false);
    m.refuses = () => true;
    assert.equal(await m.app.isInFront(), false);
    assert.equal(m.ran[0], 'lsappinfo info -only bundleid com.anthropic.claudefordesktop');
  });
});

suite('the Claude app on Windows', () => {
  const NAME = 'apps/Microsoft/WindowsApps/Claude_pzs8sxrjxfjjc/claude-desktop.exe';
  const PACKAGE = 'WindowsApps/Claude_20.3155.1.0_x64__pzs8sxrjxfjjc';

  test('by the name that Windows keeps for it, or where the app itself lies, or from before it was a package', async (t) => {
    for (const [paths, found, program] of [
      [[NAME, `${PACKAGE}/app/Claude.exe`], [PACKAGE], NAME],
      [['apps/Microsoft/WindowsApps/AnthropicPBC.Claude_fnn82j28hfe8t/claude-desktop-msstore.exe'], [], 'apps/Microsoft/WindowsApps/AnthropicPBC.Claude_fnn82j28hfe8t/claude-desktop-msstore.exe'],
      [[`${PACKAGE}/app/Claude.exe`, 'apps/AnthropicClaude/claude.exe'], [PACKAGE], `${PACKAGE}/app/Claude.exe`],
      [['apps/AnthropicClaude/claude.exe'], [], 'apps/AnthropicClaude/claude.exe'],
    ] as const) {
      const m = made(t, 'win32');
      assert.equal(await m.app.isThere(), false);
      paths.forEach(m.put);
      m.found = [...found];
      assert.equal(await m.app.isThere(), true, program);
      await m.app.show();
      await m.app.install(FILE);
      assert.deepEqual([m.ran, m.opened], [[program, `${program} ${FILE}`], []]);
    }
  });

  test('that name leads to a place where nobody may look, and is there all the same', { skip: process.platform === 'win32' && 'links need special rights on Windows' }, async (t) => {
    const m = made(t, 'win32');
    mkdirSync(dirname(join(m.folder, NAME)), { recursive: true });
    symlinkSync(join(m.folder, 'nobody/may/look'), join(m.folder, NAME));
    assert.equal(await m.app.isThere(), true);
  });

  test('one that may not be started from outside: its address leads to it, and the person drags the connector there', async (t) => {
    const m = made(t, 'win32');
    m.put(NAME);
    m.refuses = (program) => program === NAME;
    await m.app.show();
    assert.deepEqual(m.opened, ['claude://claude.ai/new']);
    await m.app.install(FILE);
    assert.deepEqual([m.opened.at(-1), m.ran.at(-1)], ['claude://claude.ai/settings/desktop/extensions', `explorer.exe ${dirname(FILE)}`]);
  });

  test('nothing came up, and the person presses once more: they get the page of the app and the file beside each other', async (t) => {
    const m = made(t, 'win32');
    m.put(NAME);
    await m.app.install(FILE);
    assert.deepEqual(m.opened, []);
    await m.app.install(FILE);
    assert.deepEqual([m.opened, m.ran], [['claude://claude.ai/settings/desktop/extensions'], [`${NAME} ${FILE}`, `explorer.exe ${dirname(FILE)}`]]);
    await m.app.install(FILE);
    assert.equal(m.ran.at(-1), `${NAME} ${FILE}`);
  });
});
