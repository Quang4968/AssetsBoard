/** Skills and notes that the AIs on this machine have: which are found, what of them goes along, and what never does. */
import assert from 'node:assert/strict';
import { mkdirSync, readdirSync, readFileSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { deflateRawSync } from 'node:zlib';
import { LONGEST, MOST } from '../../src/core/lore.ts';
import { createLores } from '../../src/server/lore.ts';
import { filesIn } from '../../src/server/zip.ts';
import { NO_LINKS, pageOf, serve, tempFolder } from './help.ts';

const skill = (name: string, about = `Về ${name}`, body = `Làm theo ${name}.`, more = '') => `---\nname: ${name}\ndescription: ${about}\n${more}---\n\n${body}\n`;
/** A home folder with these files, a project in it, and the finder on both. */
function machine(t: TestContext, files: Record<string, string> = {}) {
  const home = tempFolder(t);
  const put = (path: string, text: string) => { mkdirSync(dirname(join(home, path)), { recursive: true }); writeFileSync(join(home, path), text); };
  for (const [path, text] of Object.entries(files)) put(path, text);
  const project = join(home, 'Game/tidy');
  mkdirSync(project, { recursive: true });
  const folder = join(home, 'app/lore');
  const lores = createLores(project, { folder, home });
  const said = async () => (await lores.list()).map(({ from, kind, name, of, isHere }) => `${isHere ? '*' : ''}${from} ${kind} ${of ? `${of}/` : ''}${name}`).sort();
  const idOf = async (name: string) => (await lores.list()).find((one) => one.name === name)!.id;
  return { home, project, folder, lores, put, said, idOf, slug: (path: string) => join(home, path).replace(/[^A-Za-z0-9]/g, '-') };
}

test('skills and notes are found where Claude, ChatGPT and Gemini keep them, and nothing else is', async (t) => {
  const it = machine(t, {
    '.claude/skills/ve-icon/SKILL.md': skill('ve-icon'),
    '.claude/skills/synced/acc_org/bang-mau/SKILL.md': skill('bang-mau'),
    '.claude/plugins/cache/shop/art/1.0.0/skills/net-vien/SKILL.md': skill('net-vien'),
    '.claude/plugins/marketplaces/shop/plugins/other/skills/not-installed/SKILL.md': skill('not-installed'),
    '.claude/CLAUDE.md': '# Tôi\n\nThích màu ấm.',
    '.claude/history.jsonl': 'chat', '.claude/projects/-x/abc.jsonl': 'chat',
    '.codex/skills/khung-hinh/SKILL.md': skill('khung-hinh'), '.codex/skills/.system/plan/SKILL.md': skill('plan'),
    '.codex/skills/.system/imagegen/references/prompting.md': '# Prompting\n\nSay what matters first.',
    '.codex/AGENTS.md': 'Viết ngắn.', '.codex/memories/memory_summary.md': 'v1\n\n## User preferences\n\nTông pastel.', '.codex/memories/raw_memories.md': 'private', '.codex/auth.json': '{}',
    '.gemini/config/skills/anh-sang/SKILL.md': skill('anh-sang'), '.gemini/GEMINI.md': 'Đồ dễ thương.', '.gemini/antigravity/builtin/skills/theme/SKILL.md': skill('theme'), '.gemini/oauth_creds.json': '{}',
    '.agents/skills/chung/SKILL.md': skill('chung'),
    'Game/tidy/CLAUDE.md': 'Game xếp đồ.', 'Game/tidy/.claude/skills/tidy/SKILL.md': skill('tidy'), 'Game/tidy/.agents/skills/doi/SKILL.md': skill('doi'),
  });
  for (const [path, name] of [['Game/tidy', 'mau-do'], ['Game', 'ca-nhom'], ['Khac', 'game-khac']] as const) {
    it.put(`.claude/projects/${it.slug(path)}/memory/${name}.md`, skill(name));
    it.put(`.claude/projects/${it.slug(path)}/memory/MEMORY.md`, `- [${name}](${name}.md)`);
  }
  assert.deepEqual(await it.said(), [
    '*claude notes CLAUDE.md', '*claude notes Game-tidy/mau-do', '*claude notes Game/ca-nhom', '*claude skill tidy', '*shared skill doi',
    'chatgpt notes AGENTS.md', 'chatgpt notes memory_summary.md', 'chatgpt skill Cách viết prompt ảnh của OpenAI', 'chatgpt skill khung-hinh',
    'claude notes CLAUDE.md', 'claude notes Khac/game-khac', 'claude skill art/net-vien', 'claude skill bang-mau', 'claude skill ve-icon',
    'gemini notes GEMINI.md', 'gemini skill anh-sang', 'shared skill chung',
  ]);
  const [one] = (await it.lores.list()).filter(({ name }) => name === 've-icon');
  assert.deepEqual((await it.lores.list()).filter(({ place }) => !place.startsWith('~/')), [], 'also a file without a star in its place');
  assert.deepEqual([one!.about, one!.place, one!.size, one!.isCut, one!.isOn], ['Về ve-icon', '~/.claude/skills/ve-icon/SKILL.md', 'Làm theo ve-icon.'.length, false, false]);
});

/** The finder on another project of the same person, and which notes it takes for its own. */
const notesHere = async ({ home, folder }: ReturnType<typeof machine>, project: string) =>
  (await createLores(project, { folder, home }).list()).filter(({ isHere, kind }) => isHere && kind === 'notes').map(({ name }) => name).sort();

test('Claude has notes on a project whose folder has a Vietnamese name, a very long one, or lies outside of the home folder', async (t) => {
  const it = machine(t);
  // The disk of a Mac may hand out the signs and their accents apart, and Claude puts them together before it counts.
  const [apart, long] = [join(it.home, 'Trò chơi xếp đồ'.normalize('NFD')), join(it.home, 'a'.repeat(120), 'b'.repeat(120))];
  const name = `${it.home.replace(/[^A-Za-z0-9]/g, '-')}-Tr--ch-i-x-p---`;
  it.put(`.claude/projects/${name}/memory/mau.md`, skill('mau'));
  assert.deepEqual(await notesHere(it, apart), ['mau']);
  it.put(`.claude/projects/${it.slug(`${'a'.repeat(120)}/${'b'.repeat(120)}`).slice(0, 200)}-1x9k2/memory/dai.md`, skill('dai'));
  assert.deepEqual(await notesHere(it, long), ['dai']);
  assert.deepEqual(await notesHere(it, join(it.home, 'a'.repeat(120), 'c')), []);
  it.put('.claude/projects/-o-g/memory/ngoai.md', skill('ngoai'));
  assert.deepEqual(await notesHere(it, '/o/g'), ['ngoai'], 'its path is shorter than that of the home folder');
});

test('in a second checkout of Git the notes of the main one count, and in a part of another project they do not', async (t) => {
  const it = machine(t, {
    'Game/chinh/.git/worktrees/phu/commondir': '../..\n', 'Khac/phu/.git': '', 'Khac/phu/con/a.txt': '', 'Game/chinh/.git/modules/phan/HEAD': 'x', 'Game/chinh/phan/.git': 'gitdir: ../.git/modules/phan\n',
  });
  it.put('Khac/phu/.git', `gitdir: ${join(it.home, 'Game/chinh/.git/worktrees/phu')}\n`);
  for (const [path, name] of [['Game/chinh', 'ca-du-an'], ['Game/chinh/con', 'mot-phan'], ['Khac/phu', 'cho-nay']] as const) it.put(`.claude/projects/${it.slug(path)}/memory/${name}.md`, skill(name));
  assert.deepEqual(await notesHere(it, join(it.home, 'Khac/phu')), ['ca-du-an', 'cho-nay']);
  assert.deepEqual(await notesHere(it, join(it.home, 'Khac/phu/con')), ['ca-du-an', 'cho-nay', 'mot-phan']);
  assert.deepEqual(await notesHere(it, join(it.home, 'Game/chinh/phan')), ['ca-du-an'], 'it lies in there');
});

test('a plugin that comes with an account has a number for a name, and that is not shown', async (t) => {
  const it = machine(t, {
    '.claude/plugins/synced/acc_org/0f8fad5b-d9cb-469f-a165-70867728950e/skills/net-vien/SKILL.md': skill('net-vien'),
    '.claude/plugins/synced/acc_org/art/skills/bong/SKILL.md': skill('bong'),
  });
  assert.deepEqual(await it.said(), ['claude skill art/bong', 'claude skill net-vien']);
});

test('nothing but such texts can be had, whatever a link in the project leads to', { skip: NO_LINKS }, async (t) => {
  const it = machine(t, { '.claude.json': '{"key":"bí mật"}', 'khac/rieng.md': 'bí mật', '.agents/skills/chung/SKILL.md': skill('chung'), 'Game/tidy/AGENTS.md': 'Game xếp đồ.' });
  mkdirSync(join(it.home, '.claude/skills'), { recursive: true });
  const link = (to: string, from: string) => symlinkSync(join(it.home, to), join(it.home, from));
  link('.claude.json', 'Game/tidy/GEMINI.md');
  link('khac/rieng.md', 'Game/tidy/CLAUDE.md');
  assert.deepEqual(await it.said(), ['*chatgpt notes AGENTS.md', 'shared skill chung'], 'others work on the project as well and may have put it there');
  link('.claude.json', '.claude/CLAUDE.md');
  link('.agents/skills/chung', '.claude/skills/chung');
  assert.deepEqual(await it.said(), ['*chatgpt notes AGENTS.md', 'claude skill chung', 'shared skill chung'], 'the person may keep a skill in one place for several programs');
});

test('the licence beside a skill of the project is not read through a link to elsewhere: it may lead to what never ends', { skip: NO_LINKS }, async (t) => {
  const it = machine(t, { 'khac/LICENSE.txt': 'All rights reserved.', 'Game/tidy/.claude/skills/a/SKILL.md': skill('a') });
  // Not to a device: without the check this test would fill the memory of the machine.
  symlinkSync(join(it.home, 'khac/LICENSE.txt'), join(it.project, '.claude/skills/a/LICENSE.txt'));
  assert.deepEqual(await it.said(), ['*claude skill a']);
});

test('with a home of its own nothing is looked for where the environment says', async (t) => {
  const it = machine(t);
  const real = tempFolder(t);
  mkdirSync(join(real, 'skills/that'), { recursive: true });
  writeFileSync(join(real, 'skills/that/SKILL.md'), skill('that'));
  const before = [process.env.CLAUDE_CONFIG_DIR, process.env.CODEX_HOME];
  [process.env.CLAUDE_CONFIG_DIR, process.env.CODEX_HOME] = [real, real];
  const own = createLores(it.project, { folder: it.folder, home: it.home });
  for (const [n, name] of (['CLAUDE_CONFIG_DIR', 'CODEX_HOME'] as const).entries()) if (before[n] === undefined) delete process.env[name]; else process.env[name] = before[n];
  assert.deepEqual(await own.list(), []);
});

test('nothing goes along until it is chosen, and then as it is at that moment', async (t) => {
  const it = machine(t, { '.claude/skills/a/SKILL.md': skill('a'), '.codex/AGENTS.md': 'Viết ngắn.' });
  assert.deepEqual(await it.lores.lent(), []);
  await it.lores.choose([await it.idOf('a'), await it.idOf('AGENTS.md')]);
  assert.deepEqual(await it.lores.lent(), [{ name: 'a', kind: 'skill', text: 'Làm theo a.' }, { name: 'AGENTS.md', kind: 'notes', text: 'Viết ngắn.' }]);
  assert.deepEqual((await it.lores.list()).map(({ isOn }) => isOn), [true, true]);
  it.put('.codex/AGENTS.md', 'Viết dài.');
  assert.equal((await it.lores.lent())[1]!.text, 'Viết dài.', 'ChatGPT has noted something else since');
  const other = createLores(join(it.home, 'Khac'), { folder: it.folder, home: it.home });
  assert.deepEqual(await other.lent(), [], 'each project has its own choice');
  await it.lores.choose([]);
  assert.deepEqual(await it.lores.lent(), []);
  if (process.platform !== 'win32') for (const name of readdirSync(it.folder)) assert.equal(statSync(join(it.folder, name)).mode & 0o077, 0, 'nobody else on this machine reads it');
});

test('a skill brings the texts it points to, and none from outside of its folder', { skip: NO_LINKS }, async (t) => {
  const it = machine(t, {
    '.claude/skills/a/SKILL.md': skill('a', 'x', 'Xem references/mau.md và [nét](references/net.md), references/xa.md, scripts/run.py.'),
    '.claude/skills/a/references/mau.md': '---\nname: mau\n---\nMàu pastel.', '.claude/skills/a/references/net.md': 'Viền nâu đỏ.', '.claude/skills/a/scripts/run.py': 'print()', 'secret.md': 'bí mật',
  });
  symlinkSync(join(it.home, 'secret.md'), join(it.home, '.claude/skills/a/references/xa.md'));
  const text = await it.lores.read(await it.idOf('a'));
  assert.match(text, /# references\/mau\.md\n\nMàu pastel\.\n\n# references\/net\.md\n\nViền nâu đỏ\./);
  assert.doesNotMatch(text, /bí mật|print/);
});

test('what its maker keeps to their own programs is not offered', async (t) => {
  const it = machine(t, {
    '.claude/skills/a/SKILL.md': skill('a', 'x', 'y', 'license: Proprietary. LICENSE.txt has complete terms\n'),
    '.claude/skills/b/SKILL.md': skill('b'), '.claude/skills/b/LICENSE.txt': '© 2026 Somebody. All rights reserved.', '.claude/skills/c/SKILL.md': skill('c', 'x', 'y', 'license: Apache-2.0\n'),
  });
  assert.deepEqual(await it.said(), ['claude skill c']);
});

test('long texts are cut, each and all together', async (t) => {
  const long = `${'Một dòng khá dài để đọc.\n'.repeat(2000)}`;
  const it = machine(t, Object.fromEntries(['a', 'b', 'c', 'd'].map((name) => [`.claude/skills/${name}/SKILL.md`, skill(name, 'x', long)])));
  const all = await it.lores.list();
  assert.ok(all.every(({ size, isCut }) => size <= LONGEST && size > LONGEST - 100 && isCut));
  await it.lores.choose(all.map(({ id }) => id));
  const lent = await it.lores.lent();
  const sum = lent.reduce((before, { text }) => before + text.length, 0);
  assert.ok(sum <= MOST && sum > MOST - 200 && lent.length === 4, `${sum} in ${lent.length}`);
});

test('of the same skill in several places the newest counts, unless another one was chosen', async (t) => {
  // Of two versions of a plugin the later one may well be the first by its name.
  const it = machine(t, Object.fromEntries(['1.10.0', '1.9.0'].map((version) => [`.claude/plugins/cache/x/art/${version}/skills/a/SKILL.md`, skill('a', version)])));
  const at = (version: string, seconds: number) => utimesSync(join(it.home, `.claude/plugins/cache/x/art/${version}/skills/a/SKILL.md`), seconds, seconds);
  const shown = async () => (await it.lores.list()).map(({ about, isOn }) => [about, isOn]);
  at('1.10.0', 1);
  assert.deepEqual(await shown(), [['1.9.0', false]]);
  await it.lores.choose([await it.idOf('a')]);
  at('1.9.0', 1);
  at('1.10.0', 2);
  assert.deepEqual(await shown(), [['1.9.0', true]], 'it is the one that goes along');
  await it.lores.choose([]);
  assert.deepEqual(await shown(), [['1.10.0', false]]);
  await it.lores.choose([await it.idOf('a')]);
  at('1.9.0', 3);
  assert.deepEqual(await shown(), [['1.10.0', true]]);
});

// ---------------------------------------------------------------- what a person brings

/** A zip as other programs make them. */
function zip(files: Record<string, string>, packs = true): Buffer {
  const [parts, lines]: Buffer[][] = [[], []];
  let at = 0;
  for (const [name, text] of Object.entries(files)) {
    const [path, raw] = [Buffer.from(name), Buffer.from(text)];
    const data = packs ? deflateRawSync(raw) : raw;
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(packs ? 8 : 0, 8); head.writeUInt32LE(data.length, 18); head.writeUInt32LE(raw.length, 22); head.writeUInt16LE(path.length, 26);
    const line = Buffer.alloc(46);
    line.writeUInt32LE(0x02014b50, 0); line.writeUInt16LE(packs ? 8 : 0, 10); line.writeUInt32LE(data.length, 20); line.writeUInt32LE(raw.length, 24); line.writeUInt16LE(path.length, 28); line.writeUInt32LE(at, 42);
    parts!.push(head, path, data);
    lines!.push(line, path);
    at += head.length + path.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(Buffer.concat(lines!).length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts!, ...lines!, end]);
}

test('a skill as a zip, a text and exported notes are kept by this program, and are chosen at once', async (t) => {
  const it = machine(t);
  const id = await it.lores.bring('ve-do-choi.skill', zip({ 've-do-choi/SKILL.md': skill('ve-do-choi', 'Đồ chơi', 'Xem references/a.md.'), 've-do-choi/references/a.md': 'Bo tròn.', 've-do-choi/scripts/x.py': 'x' }));
  await it.lores.bring('Quy tắc màu.md', Buffer.from('Chỉ dùng 5 màu.'));
  await it.lores.bring('claude-memory.zip', zip({ 'a.md': skill('a'), 'thư mục/b.md': 'Ghi chú b', '__MACOSX/._a.md': 'x', 'c.png': 'x' }, false));
  assert.deepEqual((await it.lores.list()).map(({ from, kind, name, about, isOn }) => [from, kind, name, about, isOn]).sort(), [
    ['own', 'notes', 'Quy tắc màu', 'Chỉ dùng 5 màu.', true], ['own', 'notes', 'claude-memory', '2 ghi chú trong một file nén', true], ['own', 'skill', 've-do-choi', 'Đồ chơi', true],
  ]);
  assert.equal(await it.lores.read(id), 'Xem references/a.md.\n\n# references/a.md\n\nBo tròn.');
  await it.lores.drop(id);
  assert.deepEqual((await it.lores.lent()).map(({ name }) => name).sort(), ['Quy tắc màu', 'claude-memory']);
});

test('a very long text that was brought is there afterwards, and its beginning goes along', async (t) => {
  const it = machine(t);
  await it.lores.bring('Nhật ký.md', Buffer.from('Người chơi thích màu ấm và nét tròn.\n'.repeat(40_000)));
  assert.deepEqual((await it.lores.list()).map(({ name, isOn, isCut }) => [name, isOn, isCut]), [['Nhật ký', true, true]]);
  assert.match((await it.lores.lent())[0]!.text, /^Người chơi thích/);
});

test('what is no text, says nothing or is broken is turned down with a sentence', async (t) => {
  const it = machine(t, { '.claude/skills/a/SKILL.md': skill('a') });
  const why = (name: string, data: Buffer) => it.lores.bring(name, data).then(() => 'taken', (error: Error) => error.message);
  assert.match(await why('a.png', Buffer.from([137, 80, 78, 71, 0, 1])), /^Chỉ nhận file chữ/);
  assert.match(await why('a.md', Buffer.from('  \n')), /không có skill hay ghi chú/);
  assert.match(await why('a.zip', zip({ 'a.png': 'x' })), /không có skill hay ghi chú/);
  assert.match(await why('a.zip', zip({ 'a.md': 'x' }).subarray(0, 60)), /^Không mở được file nén/);
  assert.match(await why('a.zip', zip({ 'a/SKILL.md': skill('a', 'x', 'y', 'license: Proprietary\n') })), /^Giấy phép/);
  assert.match(await why('a.zip', zip({ 'a/SKILL.md': skill('a'), 'a/LICENSE.txt': '© 2026 Somebody. All rights reserved.' })), /^Giấy phép/, 'as with one that lies on this machine');
  assert.match(await why('SKILL.md', Buffer.from(skill('a', 'x', 'y', 'license: Proprietary\n'))), /^Giấy phép/);
  await assert.rejects(it.lores.drop(await it.idOf('a')), /của chương trình khác/);
  assert.match(readFileSync(join(it.home, '.claude/skills/a/SKILL.md'), 'utf8'), /name: a/, 'it is still there');
  assert.equal(filesIn(zip({ 'big.md': 'x'.repeat(5000) }), 100)!.length, 0, 'one that would get too large is none');
});

test('a small zip that holds far too much, or not what it says, does not keep the board busy', async (t) => {
  const it = machine(t);
  const [much, blanks] = ['x'.repeat(400_000), ' '.repeat(400_000)];
  const of = (text: string) => zip(Object.fromEntries(Array.from({ length: 40 }, (_, n) => [`${String(n).padStart(2, '0')}.md`, text])));
  await it.lores.bring('nhiều.zip', of(much));
  assert.match((await it.lores.list())[0]!.about, /^3 ghi chú/, 'no more is unpacked than anybody would read');
  await assert.rejects(it.lores.bring('trống.zip', of(blanks)), /không có skill hay ghi chú/);
  const damaged = zip({ 'a.md': 'Ghi chú khá dài để nén. '.repeat(20) });
  damaged.fill(0xff, 34, 44);
  await assert.rejects(it.lores.bring('a.zip', damaged), /^Refusal: Không mở được file nén này/, 'and nothing of it looks like a fault of the program');
});

test('over the line: only where the server may, and an unknown one is refused', async (t) => {
  const it = machine(t, { '.claude/skills/a/SKILL.md': skill('a') });
  const page = pageOf(await serve(t, it.project, { writers: { folder: join(it.home, 'app'), home: it.home } }));
  assert.equal((await page.project()).writes, true);
  const [one] = await page.ok<{ id: string; name: string }[]>('GET', '/api/lore');
  assert.equal(one!.name, 'a');
  assert.deepEqual(await page.ok('GET', `/api/lore/${one!.id}`), { text: 'Làm theo a.' });
  await page.ok('PUT', '/api/lore/on', { ids: [one!.id] });
  const { id } = await page.ok<{ id: string }>('POST', `/api/lore?name=${encodeURIComponent('Màu.txt')}`, new TextEncoder().encode('Năm màu.'));
  assert.deepEqual((await page.ok<{ name: string; isOn: boolean }[]>('GET', '/api/lore')).map(({ name, isOn }) => [name, isOn]).sort(), [['Màu', true], ['a', true]]);
  await page.ok('DELETE', `/api/lore/${id}`);
  assert.equal((await page.call('GET', '/api/lore/0123456789abcdef')).status, 404);
  assert.equal((await page.call('PUT', '/api/lore/on', { ids: 'a' })).status, 400);
  const plain = pageOf(await serve(t));
  assert.equal((await plain.project()).writes, false);
  assert.equal((await plain.call('GET', '/api/lore')).status, 404, 'nobody has asked for it');
});
