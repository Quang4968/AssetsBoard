/** `mo-board.mjs`, what a double click starts: one board per project, and after an update the new one takes over. */
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { appendFileSync, cpSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { later, listen, tempFolder } from './help.ts';

const ROOT = join(import.meta.dirname, '../..');
const RUNS = 'Asset Board đang chạy cho';

/** A copy of the program, since a start builds it, and a project with nothing in it. */
function installed(t: TestContext) {
  const [home, folder] = [tempFolder(t), tempFolder(t)];
  for (const name of ['src', 'connector', 'build.mjs', 'mo-board.mjs']) cpSync(join(ROOT, name), join(home, name), { recursive: true });
  // Nothing of a test shall get into the sheet of whoever makes this app, or into the home folder of whoever runs it.
  writeFileSync(join(home, 'package.json'), JSON.stringify({ ...JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')), reports: { address: '' } }));
  const { CLAUDE_CONFIG_DIR: _claude, CODEX_HOME: _codex, ...rest } = process.env;
  const env = { ...rest, HOME: home, USERPROFILE: home, APPDATA: home };
  const project = realpathSync(folder);
  const note = join(tmpdir(), `asset-board-${createHash('sha256').update(project).digest('hex').slice(0, 16)}.json`);
  later(t, () => rmSync(note, { force: true }));
  const read = () => JSON.parse(readFileSync(note, 'utf8')) as { origin: string; token: string; pid?: number; stamp?: string };
  /** `said` comes with the first words that say how it went. */
  const start = () => {
    const child = spawn(process.execPath, [join(home, 'mo-board.mjs'), project, '--quiet'], { stdio: ['ignore', 'pipe', 'pipe'], env });
    let text = '';
    const ended = new Promise<number | null>((done) => { child.on('close', done); });
    const said = new Promise<string>((done) => {
      const hear = (part: Buffer) => { text += part; if (text.includes(RUNS)) done(text); };
      child.stdout.on('data', hear);
      child.stderr.on('data', hear);
      void ended.then(() => done(text));
    });
    later(t, async () => { child.kill(); await ended; });
    return { child, said, ended };
  };
  const answers = async ({ origin, token }: { origin: string; token: string }) =>
    fetch(`${origin}/api/project`, { headers: { authorization: `Bearer ${token}` } }).then(({ ok }) => ok, () => false);
  return { home, note, read, start, answers };
}

test('a second double click goes back to the board that runs; after an update the new one takes its place', async (t) => {
  const { home, note, read, start, answers } = installed(t);
  const first = start();
  assert.match(await first.said, new RegExp(RUNS));
  const before = read();
  assert.ok(await answers(before));
  const page = await listen(t, before as Parameters<typeof listen>[1]);
  const { program } = await page.next('hello');

  writeFileSync(join(home, 'src/.DS_Store'), 'Finder was here');
  const second = start();
  assert.match(await second.said, /đang chạy rồi/);
  assert.deepEqual([await second.ended, read(), first.child.exitCode], [0, before, null]);

  appendFileSync(join(home, 'src/web/app/dom.ts'), '\nexport const news = 1;\n');
  const third = start();
  assert.match(await third.said, new RegExp(`Có bản mới nên đang thay bản cũ\\.\\n${RUNS}`));
  if (process.platform !== 'win32') assert.equal(await first.ended, 0, 'the old one ended as it should');
  const after = read();
  assert.deepEqual([after.origin, after.token], [before.origin, before.token], 'a page that is open finds the new one');
  assert.notEqual(after.stamp, before.stamp);
  const again = await listen(t, after as Parameters<typeof listen>[1]);
  assert.notEqual((await again.next('hello')).program, program, 'and hears that it is another one');

  // One that was started before the note had a number.
  writeFileSync(note, JSON.stringify({ origin: after.origin, token: after.token }));
  const fourth = start();
  assert.match(await fourth.said, /Bản cũ của Asset Board vẫn đang chạy\. Hãy đóng cửa sổ dòng lệnh \(Terminal\) của nó/);
  assert.deepEqual([await fourth.ended, await answers(after)], [1, true]);
  third.child.kill();
  await third.ended;
  assert.match(await start().said, new RegExp(RUNS));
  assert.deepEqual([read().origin, read().token === after.token], [after.origin, false], 'its pages cannot follow, so they are shut out');
});

test('an AI may write, with keys and choices in a folder of the program, and only the home folder it was given is looked into', async (t) => {
  const { home, read, start } = installed(t);
  mkdirSync(join(home, '.claude/skills/ve'), { recursive: true });
  writeFileSync(join(home, '.claude/skills/ve/SKILL.md'), '---\nname: ve\n---\nBo tròn mọi góc.');
  assert.match(await start().said, new RegExp(RUNS));
  const { origin, token } = read();
  const call = async (path: string, body?: object) =>
    (await fetch(`${origin}/api/${path}`, { headers: { authorization: `Bearer ${token}` }, ...(body && { method: 'PUT', body: JSON.stringify(body) }) })).json() as Promise<any>;
  assert.equal((await call('project')).writes, true);
  const found = await call('lore') as { id: string; place: string }[];
  assert.deepEqual(found.map(({ place }) => place), ['~/.claude/skills/ve/SKILL.md'], 'nothing of whoever runs this test');
  await call('lore/on', { ids: [found[0]!.id] });
  const own = join(home, process.platform === 'darwin' ? 'Library/Application Support' : process.platform === 'win32' ? '' : '.config', 'Asset Board/writers');
  assert.deepEqual(readdirSync(own), ['lore']);
});

test('half a build that a start left behind does not stop the next one', async (t) => {
  const { home, start } = installed(t);
  mkdirSync(join(home, 'dist/web'), { recursive: true });
  writeFileSync(join(home, 'dist/web/index.html'), '');
  assert.match(await start().said, new RegExp(RUNS));
});
