/**
 * Finds what the AIs on this machine know: the skills a person has for Claude, ChatGPT and Gemini, and what these have noted down about them and their projects. It
 * looks only where those programs keep such texts, never at chats, sign-ins or settings. What the person has chosen is kept in a folder of this program and not
 * in the project: the notes are theirs, and others work on the project too.
 */
import { createHash } from 'node:crypto';
import { readdir, readFile, realpath, rm, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { basename, dirname, isAbsolute, join, parse, relative, resolve, sep } from 'node:path';
import { newId } from '../core/ids.ts';
import { cut, headOf, isClosed, linksIn, LONGEST, MOST } from '../core/lore.ts';
import { createQueue } from '../core/queue.ts';
import type { Lent } from '../core/writing.ts';
import type { Id, Lore } from '../shared/types.ts';
import { Refusal } from './errors.ts';
import { writeOwn } from './own.ts';
import { each } from './tasks.ts';
import { filesIn, type Zipped } from './zip.ts';

export interface LoreOptions {
  /** A folder of this program alone. */
  folder: string;
  /** Default: that of the person, and what the environment says of where Claude and Codex keep their things counts only then. */
  home?: string;
}
export interface Lores {
  list(): Promise<Lore[]>;
  /** Just what goes along of it. */
  read(id: Id): Promise<string>;
  choose(ids: Id[]): Promise<void>;
  /** A text, or a skill as a zip. It is chosen from then on. */
  bring(name: string, data: Buffer): Promise<Id>;
  /** Only what the person brought. */
  drop(id: Id): Promise<void>;
  /** What the person has chosen, as it is now: the programs go on writing in it. */
  lent(): Promise<Lent[]>;
}

/** Bytes. No text of this kind is larger, and nobody reads what is. */
const LARGE = 1_000_000;
export const BRING_LIMIT = 5_000_000;
/** Letters that are kept of what the person brings. Each takes up to three bytes, and the file has to be one that is read again. */
const KEPT_LETTERS = 300_000;
const NO_TEXT = 'Chỉ nhận file chữ (.md, .txt) hoặc skill nén (.zip, .skill).';
const EMPTY = 'File này không có skill hay ghi chú nào.';
const GONE = 'Không thấy file này nữa. Có thể nó vừa bị xoá hoặc đổi tên.';

type Place = [from: Lore['from'], kind: Lore['kind'], path: string, more?: { of?: (names: string[]) => string; isHere?: true; name?: string }];
interface Found extends Pick<Lore, 'from' | 'kind' | 'of' | 'isHere'> { path: string; called: string | null }

/** Claude calls the folder for a project by its path, with a dash for every sign that is none of these. A disk may give the sign and its accent apart: here they are one. */
const dashed = (path: string): string => path.normalize('NFC').replace(/[^A-Za-z0-9]/g, '-');
/** A longer name is cut there, and something of its own is put behind it. On Windows the letter of the drive is a small one now and a capital then. */
const CUT = 200;
const isNamed = (folder: string, path: string): boolean => (path.length > CUT ? folder.toLowerCase().startsWith(`${path.slice(0, CUT)}-`.toLowerCase()) : folder.toLowerCase() === path.toLowerCase());

/** A folder that Git has checked out beside the main one: Claude keeps the notes under the main one. Null for any other. */
async function mainOf(project: string): Promise<string | null> {
  for (let path = project; path !== dirname(path); path = dirname(path)) {
    const mark = await stat(join(path, '.git')).catch(() => null);
    if (!mark) continue;
    const [, git] = mark.isFile() ? /^gitdir: (.+)/.exec(await readFile(join(path, '.git'), 'utf8').catch(() => '')) ?? [] : [];
    if (!git) return null;
    const own = resolve(path, git.trim());
    const common = await readFile(join(own, 'commondir'), 'utf8').catch(() => null);
    return common && join(dirname(resolve(own, common.trim())), project.slice(path.length));
  }
  return null;
}

/** Also when the folder is a whole drive, whose path ends with the sign already. */
const isIn = (path: string, folder: string): boolean => { const way = relative(folder, path); return way !== '' && !isAbsolute(way) && way.split(sep)[0] !== '..'; };

/** Where the programs keep such texts. A star stands for any name. */
function placesFor(project: string, home: string, claude: string, codex: string, own: string): Place[] {
  const gemini = join(home, '.gemini');
  /** Those that come with an account lie under a number, which tells a person nothing. */
  const plugin = { of: (names: string[]) => (/^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i.test(names.at(-2)!) ? '' : names.at(-2)!) };
  const version = { of: (names: string[]) => names.at(-3)! };
  const here = { isHere: true as const };
  return [
    ['own', 'skill', join(own, '*.skill.md')], ['own', 'notes', join(own, '*.notes.md')],
    ['claude', 'skill', join(project, '.claude/skills/*/SKILL.md'), here], ['claude', 'notes', join(project, 'CLAUDE.md'), here], ['claude', 'notes', join(project, '.claude/CLAUDE.md'), here],
    ['chatgpt', 'skill', join(project, '.codex/skills/*/SKILL.md'), here], ['chatgpt', 'notes', join(project, 'AGENTS.md'), here],
    ['gemini', 'skill', join(project, '.gemini/skills/*/SKILL.md'), here], ['gemini', 'notes', join(project, 'GEMINI.md'), here],
    ['shared', 'skill', join(project, '.agents/skills/*/SKILL.md'), here],
    ['claude', 'skill', join(claude, 'skills/*/SKILL.md')], ['claude', 'skill', join(claude, 'skills/synced/*/*/SKILL.md')],
    ['claude', 'skill', join(claude, 'plugins/cache/*/*/*/skills/*/SKILL.md'), version], ['claude', 'skill', join(claude, 'plugins/synced/*/*/skills/*/SKILL.md'), plugin],
    ['claude', 'notes', join(claude, 'CLAUDE.md')], ['claude', 'notes', join(claude, 'rules/*.md')],
    ['claude', 'notes', join(claude, 'projects/*/memory/*.md'), { of: ([folder]) => folder! }],
    ['chatgpt', 'skill', join(codex, 'skills/*/SKILL.md')],
    // What OpenAI itself advises for the words of a picture. It comes with the ChatGPT app.
    ['chatgpt', 'skill', join(codex, 'skills/.system/imagegen/references/prompting.md'), { name: 'Cách viết prompt ảnh của OpenAI' }],
    ['chatgpt', 'notes', join(codex, 'AGENTS.md')], ['chatgpt', 'notes', join(codex, 'memories/memory_summary.md')], ['chatgpt', 'notes', join(codex, 'memories_v2/memory_summary.md')],
    ...['config/skills', 'skills', 'antigravity/skills', 'antigravity-cli/skills'].map((folder): Place => ['gemini', 'skill', join(gemini, folder, '*/SKILL.md')]),
    ...['config/plugins', 'extensions'].map((folder): Place => ['gemini', 'skill', join(gemini, folder, '*/skills/*/SKILL.md'), plugin]),
    ...['GEMINI.md', 'AGENTS.md', 'config/GEMINI.md', 'config/AGENTS.md', 'config/rules/*.md'].map((file): Place => ['gemini', 'notes', join(gemini, file)]),
    ['shared', 'skill', join(home, '.agents/skills/*/SKILL.md')],
  ];
}

/** The files a path with stars stands for, each with the names that stood there. Hidden ones are left out, and so is what cannot be read. */
async function matching(path: string): Promise<{ path: string; names: string[] }[]> {
  const { root } = parse(path);
  let found = [{ path: root, names: [] as string[] }];
  for (const part of path.slice(root.length).split(sep)) {
    if (!part.includes('*')) { found = found.map((one) => ({ ...one, path: join(one.path, part) })); continue; }
    const end = part.slice(1);
    found = (await each(found, async (one) => {
      const names = await readdir(one.path).catch(() => []);
      return names.filter((name) => !name.startsWith('.') && name.endsWith(end)).sort().map((name) => ({ path: join(one.path, name), names: [...one.names, name] }));
    })).flat();
  }
  return found;
}

export function createLores(project: string, { folder, home: given }: LoreOptions): Lores {
  const home = given ?? homedir();
  const { CLAUDE_CONFIG_DIR, CODEX_HOME } = given === undefined ? process.env : {};
  const [claude, codex] = [CLAUDE_CONFIG_DIR || join(home, '.claude'), CODEX_HOME || join(home, '.codex')];
  const own = join(folder, 'own');
  const file = join(folder, `${createHash('sha256').update(project).digest('hex').slice(0, 16)}.json`);
  const inTurn = createQueue();
  const idOf = (path: string): Id => createHash('sha256').update(path).digest('hex').slice(0, 16);
  /** The names under which notes about this project may be kept: also those of the folders around it. */
  async function namesOfMine(): Promise<string[]> {
    const names = [];
    for (const start of [project, await mainOf(project)]) for (let path = start ?? home; path !== home && path !== dirname(path); path = dirname(path)) names.push(dashed(path));
    return names;
  }

  async function finds(): Promise<Found[]> {
    const mine = await namesOfMine();
    const all = await Promise.all(placesFor(project, home, claude, codex, own).map(async ([from, kind, pattern, { of, isHere = false, name = null } = {}]) =>
      (await matching(pattern)).filter(({ path }) => basename(path) !== 'MEMORY.md').map(({ path, names }): Found => {
        const belongs = of?.(names) ?? null;
        const isOurs = isHere || (kind === 'notes' && belongs !== null && mine.some((name) => isNamed(belongs, name)));
        return { from, kind, path, called: name, isHere: isOurs, of: belongs?.replace(`${dashed(home)}-`, '') || null };
      })));
    return all.flat();
  }

  /** What stands in a file with an end like this. Null when there is none, or something that no text is, like a device that never comes to its end. */
  async function textAt(path: string, end: RegExp): Promise<{ whole: string; changed: number } | null> {
    const [real, root] = await Promise.all([path, project].map((one) => realpath(one).catch(() => null)));
    // A link may well lead to another folder of the person. But others work on the project as well, and what they put there shall not fetch anything from outside of it.
    if (!real || !end.test(real) || (isIn(path, project) && !(root && isIn(real, root)))) return null;
    const mark = await stat(real).catch(() => null);
    return mark?.isFile() && mark.size <= LARGE ? { whole: await readFile(real).then((data) => wordsIn(data), () => ''), changed: mark.mtimeMs } : null;
  }

  /** What goes along of a file, and what it says of itself. Null when it is not there, says nothing, or may not be given to others. */
  async function open({ path, kind, called }: Found): Promise<{ name: string; about: string; text: string; isCut: boolean; changed: number } | null> {
    const found = await textAt(path, /\.md$/i);
    if (!found) return null;
    const { name, about, body, ...head } = headOf(found.whole);
    if (!body) return null;
    const around = dirname(path);
    const isSkill = basename(path) === 'SKILL.md';
    if (head.isClosed || (isSkill && isClosed((await textAt(join(around, 'LICENSE.txt'), /$/))?.whole ?? ''))) return null;
    const all = isSkill ? await withLinks(body, async (link) => {
      const [root, place] = await Promise.all([realpath(around), realpath(join(around, link))]);
      return place.startsWith(root + sep) && (await stat(place)).size <= LARGE ? readFile(place, 'utf8') : null;
    }) : body;
    const text = cut(all);
    return { name: called ?? (name || (isSkill ? basename(around) : basename(path))), about, text, isCut: text.length < all.length, changed: found.changed };
  }

  const chosen = async (): Promise<Id[]> => {
    try {
      const { on } = JSON.parse(await readFile(file, 'utf8')) as { on?: unknown };
      return Array.isArray(on) ? on.filter((id): id is Id => typeof id === 'string') : [];
    } catch { return []; /* nothing was chosen yet */ }
  };
  const choose = (change: (on: Id[]) => Id[]): Promise<void> => inTurn(async () => writeOwn(file, JSON.stringify({ on: [...new Set(change(await chosen()))] })));

  async function find(id: Id): Promise<Found> {
    const found = (await finds()).find(({ path }) => idOf(path) === id);
    if (!found) throw new Refusal(404, GONE);
    return found;
  }

  return {
    async list() {
      const [all, on] = await Promise.all([finds(), chosen()]);
      const seen = new Map<string, Lore & { changed: number }>();
      for (const [n, one] of (await each(all, open)).entries()) {
        if (!one) continue;
        const { from, kind, path, of, isHere } = all[n]!;
        const { name, about, text, isCut, changed } = one;
        const id = idOf(path);
        const isOn = on.includes(id);
        // The same skill may lie there in several versions: the one that goes along is shown, else the newest. One that was brought may be called like another one.
        const key = from === 'own' ? id : `${from} ${kind} ${of} ${isHere} ${kind === 'skill' ? name : path}`;
        const other = seen.get(key);
        if (other && (other.isOn || (!isOn && other.changed >= changed))) continue;
        const place = path.startsWith(home + sep) ? `~${path.slice(home.length).replaceAll(sep, '/')}` : path;
        seen.set(key, { id, from, kind, name, about, of, isHere, place, size: text.length, isCut, isOn, changed });
      }
      return [...seen.values()].map(({ changed: _, ...one }) => one);
    },
    async read(id) { const one = await open(await find(id)); if (!one) throw new Refusal(404, GONE); return one.text; },
    choose: (ids) => choose(() => ids),
    async bring(name, data) {
      const { kind, title, about, text } = readBrought(name, data);
      const path = join(own, `${newId()}.${kind}.md`);
      await writeOwn(path, `---\nname: ${JSON.stringify(title)}\ndescription: ${JSON.stringify(about)}\n---\n\n${cut(text, KEPT_LETTERS)}\n`);
      await choose((on) => [...on, idOf(path)]);
      return idOf(path);
    },
    async drop(id) {
      const { from, path } = await find(id);
      if (from !== 'own') throw new Refusal(403, 'File này của chương trình khác nên Asset Board không xoá.');
      await rm(path, { force: true });
      await choose((on) => on.filter((one) => one !== id));
    },
    async lent() {
      const on = await chosen();
      if (!on.length) return [];
      const all = new Map((await finds()).map((one) => [idOf(one.path), one]));
      const lent: Lent[] = [];
      let left = MOST;
      for (const id of on) {
        const found = all.get(id);
        const one = found && await open(found);
        if (!one || left <= 0) continue;
        const text = cut(one.text, Math.min(LONGEST, left));
        left -= text.length;
        lent.push({ name: one.name, kind: found.kind, text });
      }
      return lent;
    },
  };
}

/** A skill together with the texts it points to: whoever reads it here cannot open any. */
async function withLinks(body: string, read: (link: string) => Promise<string | null>): Promise<string> {
  let all = body;
  for (const link of linksIn(body)) {
    if (all.length > LONGEST) break;
    const text = await read(link).catch(() => null);
    if (text) all += `\n\n# ${link}\n\n${headOf(text).body}`;
  }
  return all;
}

interface Brought { kind: Lore['kind']; title: string; about: string; text: string }
/** A text file, a skill as it is handed on, or notes that were taken out of Claude: a zip of texts. */
function readBrought(name: string, data: Buffer): Brought {
  const plain = name.replace(/\.[^.]*$/, '').trim() || 'Ghi chú';
  const zip = data.subarray(0, 2).toString('latin1') === 'PK' ? filesIn(data, LARGE) : undefined;
  if (zip === null) throw new Refusal(415, SHUT);
  if (!zip) {
    const { name: title, about, isClosed: isKept, body } = headOf(textOf(data));
    if (isKept) throw new Refusal(403, KEPT);
    if (!body) throw new Refusal(415, EMPTY);
    return { kind: /^skill$/i.test(plain) ? 'skill' : 'notes', title: title || plain, about, text: body };
  }
  const texts = zip.filter(({ name: path }) => /\.(md|txt)$/i.test(path) && !/(^|\/)(\.|__MACOSX)/.test(path));
  /** Bytes that are still unpacked. A small zip can hold gigabytes, and of a lot of text only the beginning goes along anyway. */
  let room = LARGE;
  const bodyOf = (one: Zipped): string => (room > 0 ? headOf(textOf(unpacked(one))).body : '');
  const unpacked = (one: Zipped): Buffer => {
    try { const all = one.read(); room -= all.length; return all; } catch { throw new Refusal(415, SHUT); /* its bytes are not what the zip says */ }
  };
  const depth = ({ name: path }: { name: string }) => path.split('/').length;
  const [skill] = texts.filter(({ name: path }) => /(^|\/)skill\.md$/i.test(path)).sort((a, b) => depth(a) - depth(b));
  if (!skill) {
    const parts = texts.map((one) => ({ path: one.name, body: bodyOf(one) })).filter(({ body }) => body);
    if (!parts.length) throw new Refusal(415, EMPTY);
    return { kind: 'notes', title: plain, about: `${parts.length} ghi chú trong một file nén`, text: parts.map(({ path, body }) => `# ${path}\n\n${body}`).join('\n\n') };
  }
  const { name: title, about, isClosed: isKept, body } = headOf(textOf(unpacked(skill)));
  const folder = skill.name.slice(0, skill.name.length - 'SKILL.md'.length);
  const known = new Map(texts.map((one) => [one.name, one]));
  const license = known.get(`${folder}LICENSE.txt`);
  if (isKept || (license && isClosed(unpacked(license).toString('utf8')))) throw new Refusal(403, KEPT);
  if (!body) throw new Refusal(415, EMPTY);
  const linked = linksIn(body).flatMap((link) => { const one = known.get(folder + link); return one && room > 0 ? [`# ${link}\n\n${bodyOf(one)}`] : []; });
  return { kind: 'skill', title: title || plain, about, text: [body, ...linked].join('\n\n') };
}
const SHUT = 'Không mở được file nén này. Giải nén rồi thêm file SKILL.md hoặc file .md bên trong.';
const KEPT = 'Giấy phép của skill này không cho dùng ở chương trình khác nên không thêm được.';

/** Older programs on Windows write two bytes for each letter, and say so with the first two. */
const wordsIn = (data: Buffer, fatal = false): string => new TextDecoder(data[0] === 0xff && data[1] === 0xfe ? 'utf-16le' : 'utf-8', { fatal }).decode(data);

function textOf(data: Buffer): string {
  try {
    const text = wordsIn(data, true);
    if (!text.includes('\0')) return text;
  } catch { /* no text */ }
  throw new Refusal(415, NO_TEXT);
}
