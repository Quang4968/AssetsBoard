/**
 * The AIs that can write what a picture is drawn from. ChatGPT on this machine is asked with the account that is signed in there, see chatgpt.ts. Gemini and Claude
 * are asked with a key of the person's own: their makers do not want the sign-in of a plan used by other programs. Such a key lies in a folder of this program that
 * only this person can read, never in the project, and never goes to a page again.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createQueue } from '../core/queue.ts';
import type { Keyed, Terms, Writer } from '../shared/types.ts';
import type { ChatGpt, Question } from './chatgpt.ts';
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
  /** Opens the page where a key is made, in the person's browser. Default: that of `chatgpt`. */
  openAddress?: (address: string) => void;
}
export interface Writers {
  list(): Promise<Writer[]>;
  /** Tries the key and keeps it when it opens the door. Null: the one that is there is forgotten. */
  keep(id: Keyed, key: string | null): Promise<void>;
  /** The answer as it was asked for. `terms`: what the person has agreed to, for ChatGPT. Fails with a sentence for them. */
  ask(id: Writer['id'], question: Question, terms: Terms | null, signal: AbortSignal): Promise<unknown>;
}

const ASKERS: Record<Keyed, Asker> = { gemini: askGemini, claude: askClaude };
/** How keys begin that somebody else has given out. To try one would hand it to a company it is not for. */
const FOREIGN: Record<Keyed, RegExp> = { gemini: /^sk-/, claude: /^(?:AIza|AQ\.|sk-(?!ant-))/ };
/** Where their makers give out keys. */
export const KEY_PAGES: Record<Keyed, string> = { gemini: 'https://aistudio.google.com/apikey', claude: 'https://platform.claude.com/keys/api-keys' };
const NO_KEY = 'Chưa có khoá để hỏi AI này. Bấm vào tên AI trong khung mô tả để thêm khoá.';
/** So much of a key is shown: enough to tell it from another one. */
const TAIL = 4;

export function createWriters({ folder, fetch: call = fetch }: WritersOptions, chatgpt: ChatGpt | null): Writers {
  const file = join(folder, 'keys.json');
  const inTurn = createQueue();
  const keys = async (): Promise<Partial<Record<Keyed, string>>> => {
    try { return Object(JSON.parse(await readFile(file, 'utf8'))) as Partial<Record<Keyed, string>>; } catch { return {}; /* nobody has given one yet */ }
  };
  return {
    async list() {
      const mine = await keys();
      return [...(chatgpt ? [{ id: 'chatgpt' as const, key: null }] : []), ...(Object.keys(ASKERS) as Keyed[]).map((id) => ({ id, key: mine[id] ? mine[id].slice(-TAIL) : null }))];
    },
    async keep(id, key) {
      const next = key?.trim();
      // Whatever else was on the clipboard shall not be sent to anybody.
      if (next && !/^[\w.-]{20,300}$/.test(next)) throw new Refusal(400, 'Đây không giống một khoá. Chép lại khoá rồi dán vào, không kèm chữ nào khác.');
      if (next && FOREIGN[id].test(next)) throw new Refusal(400, 'Đây là khoá của hãng khác nên Asset Board không gửi nó đi. Chép khoá lấy từ trang ở bước 1 rồi dán vào.');
      if (next) await ASKERS[id].check(call, next);
      await inTurn(async () => { const { [id]: _, ...others } = await keys(); await writeOwn(file, JSON.stringify(next ? { ...others, [id]: next } : others)); });
    },
    async ask(id, question, terms, signal) {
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
        const key = (await keys())[id];
        if (!key) throw new Refusal(409, NO_KEY);
        answer = await ASKERS[id].ask(call, key, question, signal);
      }
      try { return JSON.parse(answer); } catch { throw new Refusal(502, 'AI trả lời không đúng dạng cần thiết. Thử lại lần nữa.'); }
    },
  };
}
