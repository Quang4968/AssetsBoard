/**
 * The AIs that can write what a picture is drawn from. ChatGPT on this machine is asked with the account that is signed in there, see chatgpt.ts. Gemini and Claude
 * are asked either through what is on this machine, or over the web with a key of the person's own. Such a key lies in a folder of this program that only this person
 * can read, never in the project, and never goes to a page again.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createQueue } from '../core/queue.ts';
import type { Keyed, Local, LocalStep, Terms, Writer } from '../shared/types.ts';
import type { ChatGpt, Question } from './chatgpt.ts';
import type { Program } from './codex.ts';
import type { DeskOptions } from './desk.ts';
import { askClaude, askGemini, type Asker } from './keyed.ts';
import { Refusal } from './errors.ts';
import { writeOwn } from './own.ts';
import { obstacleTo } from './painting.ts';
import { noLine } from './trouble.ts';

export interface WritersOptions {
  /** A folder of this program alone. */
  folder: string;
  /** Default: the one of Node, which knows nothing of a proxy that the system has. */
  fetch?: typeof fetch;
  /** Opens the page where a key is made, in the person's browser, and also what belongs to an app of this machine. Default: that of `chatgpt`. */
  openAddress?: (address: string) => void;
  /** A stand-in for the Antigravity CLI, for tests. */
  agy?: Program;
  /** A stand-in for the Claude app, and how long somebody waits for it, for tests. */
  claude?: Pick<DeskOptions, 'app' | 'times'>;
  /** Makes a JPEG on a light ground of a PNG, `side` px at its longest side. The Claude app takes only so much at once: without this it gets no large pictures. */
  shrink?: (png: Buffer, side: number) => Buffer;
  /**
   * The words are there that the person had to go to the Claude app for, and the board comes to the front again. Unless `isAwaited` they are busy elsewhere by now, and
   * shall only be told.
   */
  comeBack?: (isAwaited: boolean) => void;
  /** Seconds since the person has touched the keyboard or the mouse: nothing comes to the front while they type. */
  idle?: () => number;
}
/** One that is on this machine and needs no key. */
export interface LocalWriter {
  /** Looks anew. */
  look(): Promise<Local>;
  /** Fails with a sentence for the person. What takes longer goes on, and `look` tells how far it is. */
  step(step: LocalStep): Promise<Local>;
  /** JSON by the schema of the question. `about`: the name of the board, for whoever has to know it again. Fails with Trouble, or with what `signal` was aborted with. */
  ask(question: Question, about: string, signal: AbortSignal): Promise<string>;
  stop(): Promise<void>;
}
export interface Writers {
  list(): Promise<Writer[]>;
  /** Tries the key and keeps it when it opens the door. Null: the one that is there is forgotten. */
  keep(id: Keyed, key: string | null): Promise<void>;
  use(id: Keyed, way: 'here' | 'key'): Promise<void>;
  /** The one on this machine. */
  local(id: Keyed): LocalWriter;
  /** The answer as it was asked for. `about`: see LocalWriter. `terms`: what the person has agreed to, for ChatGPT. Fails with a sentence for them. */
  ask(id: Writer['id'], question: Question, about: string, terms: Terms | null, signal: AbortSignal): Promise<unknown>;
  stop(): Promise<void>;
}

const ASKERS: Record<Keyed, Asker> = { gemini: askGemini, claude: askClaude };
/** How keys begin that somebody else has given out. To try one would hand it to a company it is not for. */
const FOREIGN: Record<Keyed, RegExp> = { gemini: /^sk-/, claude: /^(?:AIza|AQ\.|sk-(?!ant-))/ };
/** Where their makers give out keys. */
export const KEY_PAGES: Record<Keyed, string> = { gemini: 'https://aistudio.google.com/apikey', claude: 'https://platform.claude.com/keys/api-keys' };
/** Nobody has said yet how this one is asked, or its key is gone. The page shows the button of that name beside it, see UNLINKED in errors.ts. */
const noWay = (id: Keyed, isOfKey: boolean): Refusal =>
  new Refusal(424, `${isOfKey ? 'Chưa có khoá để hỏi AI này' : 'Chưa nối với AI này'}. Bấm “Cách nối ${id === 'claude' ? 'Claude' : 'Gemini'}…” để ${isOfKey ? 'thêm khoá' : 'nối'}.`);
/** So much of a key is shown: enough to tell it from another one. */
const TAIL = 4;

export function createWriters({ folder, fetch: call = fetch }: WritersOptions, chatgpt: ChatGpt | null, locals: Record<Keyed, LocalWriter>): Writers {
  const [file, waysFile] = ['keys.json', 'ways.json'].map((name) => join(folder, name)) as [string, string];
  const inTurn = createQueue();
  const read = async <T>(path: string): Promise<Partial<Record<Keyed, T>>> => {
    try { return Object(JSON.parse(await readFile(path, 'utf8'))) as Partial<Record<Keyed, T>>; } catch { return {}; /* nobody has chosen anything yet */ }
  };
  const keys = () => read<string>(file);
  /** Whoever has a key from before there were two ways goes on with it. */
  const wayOf = (chosen: Partial<Record<Keyed, unknown>>, mine: Partial<Record<Keyed, string>>, id: Keyed): Writer['way'] => (chosen[id] === 'here' ? 'here' : mine[id] ? 'key' : null);
  const use = (id: Keyed, way: 'here' | 'key') => inTurn(async () => writeOwn(waysFile, JSON.stringify({ ...await read(waysFile), [id]: way })));
  return {
    use, local: (id) => locals[id],
    async list() {
      const [chosen, mine] = await Promise.all([read(waysFile), keys()]);
      const others = (Object.keys(ASKERS) as Keyed[]).map((id): Writer => ({ id, way: wayOf(chosen, mine, id), key: mine[id]?.slice(-TAIL) ?? null }));
      return [...(chatgpt ? [{ id: 'chatgpt', way: 'here', key: null } as const] : []), ...others];
    },
    async keep(id, key) {
      const next = key?.trim();
      // Whatever else was on the clipboard shall not be sent to anybody.
      if (next && !/^[\w.-]{20,300}$/.test(next)) throw new Refusal(400, 'Đây không giống một khoá. Chép lại khoá rồi dán vào, không kèm chữ nào khác.');
      if (next && FOREIGN[id].test(next)) throw new Refusal(400, 'Đây là khoá của hãng khác nên Asset Board không gửi nó đi. Chép khoá lấy từ trang ở bước 1 rồi dán vào.');
      if (next) await ASKERS[id].check(call, next);
      await inTurn(async () => { const { [id]: _, ...others } = await keys(); await writeOwn(file, JSON.stringify(next ? { ...others, [id]: next } : others)); });
      if (next) await use(id, 'key');
    },
    async stop() { await Promise.all(Object.values(locals).map((one) => one.stop())); },
    async ask(id, question, about, terms, signal) {
      let answer: string;
      if (id === 'chatgpt') {
        if (!chatgpt) throw new Refusal(404, 'Ở đây không nhờ ChatGPT được.');
        // Nobody may have asked how it is since this program has started, or since the line was gone.
        if (['looking', 'offline'].includes(chatgpt.account().state)) await chatgpt.look();
        if (chatgpt.account().state === 'offline') throw noLine();
        const no = obstacleTo(chatgpt.account(), terms);
        if (no) throw no;
        answer = await chatgpt.write(question, terms?.who ?? null, signal);
      } else {
        const [chosen, mine] = await Promise.all([read(waysFile), keys()]);
        const way = wayOf(chosen, mine, id);
        if (!way) throw noWay(id, chosen[id] === 'key');
        answer = way === 'here' ? await locals[id].ask(question, about, signal) : await ASKERS[id].ask(call, mine[id]!, question, signal);
      }
      try { return JSON.parse(answer); } catch { throw new Refusal(502, 'AI trả lời không đúng dạng cần thiết. Thử lại lần nữa.'); }
    },
  };
}
