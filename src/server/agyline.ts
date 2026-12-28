/**
 * The Antigravity CLI while it runs. Editors talk to it like this too, see https://antigravity.google/docs/ide/extensions/acp. Here it answers as an agent of ours that has no
 * tools: the usual one reads and writes files anywhere without asking, and takes along what the person has set up for their own work.
 */
import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { envFor, type Agy } from './agyprogram.ts';
import { LineError, talkTo, type Talk } from './line.ts';
import { writeOwn } from './own.ts';
import { sleep } from './tasks.ts';
import { Trouble } from './trouble.ts';

export interface Model { id: string; name: string }
/** One conversation, which takes one question. */
export interface Session { id: string; models: Model[]; /** Who answers in it. */ use(model: string): Promise<void> }
/** `end`: how the conversation has ended. `tokens`: how much it has read. With an agent that is not ours that is thousands more than the question has. */
export interface Said { text: string; end: string; tokens: number | null }

/** All of it fails with LineError when the program does not do its part. */
export interface AgyLine extends Pick<Talk, 'gone'> {
  /** `version`: of this program. Google wants to know who is asking. */
  greet(version: string): Promise<void>;
  /** Resolves once somebody is signed in. When nobody is, their page opens in the browser, so only a press may lead here. */
  signIn(patience: number): Promise<void>;
  /** For all programs of Google that share this sign-in. Without it whoever is signed in is taken again, and no other account can come in. */
  signOut(): Promise<void>;
  open(): Promise<Session>;
  /** Fails with Trouble when it begins with something else than an answer, or with what `signal` was aborted with. By then it has stopped. */
  put(session: Session, question: object[], signal: AbortSignal): Promise<Said>;
  /** It ends when nobody is on the line any more. After `patience` ms it is ended by force, with all that it has started. */
  end(patience: number): void;
}

const NAME = 'asset-board-writer';
const AGENT = `---
name: ${NAME}
description: Writes short descriptions of game items for Asset Board.
mainAgent: true
subagent: false
tools: []
excludeDefaultComponents: true
inheritCustomizations: false
inheritMcp: false
commandExecutionPolicy: "off"
---
You write short texts for a tool in which game artists describe items for 2D pictures. Each message says what to write and shows the pictures it is about.
Answer with exactly one JSON object that fits the schema in the message: nothing before it, nothing after it, no Markdown.
You have no tools here and need none: everything you need stands in the message.
`;
/** ms. A question that nobody waits for any more has stopped by then, or the program is ended. */
const STOPPING = 2000;
/** ms. Whoever puts a question says themselves how long they wait. */
const LONG = 3_600_000;
const isWindows = process.platform === 'win32';

/** What it says when a conversation begins. Models stand in one place or in the other, and the choices there may be in groups. What is not there can also be null. */
interface Begun {
  sessionId: string;
  models?: { availableModels?: { modelId: string; name?: string }[] } | null;
  configOptions?: { id: string; options?: (Choice | { options: Choice[] })[] }[] | null;
}
interface Choice { value: string; name?: string }
interface Greeting { agentCapabilities?: { auth?: { logout?: object | null } | null } }
interface Update { sessionUpdate?: string; content?: { text?: string } }

/** Quick, good with words, and in every plan. Names come and go, so others will do as well, as long as it is a Gemini. */
const WANTED = [/helium.*low/i, /helium/i, /hydrogen.*low/i, /hydrogen/i, /gemini.*low/i, /gemini/i];
/** This one has others work for it. */
const UNFIT = /orchestrator/i;
/** How much a model thinks stands at the end of its name. */
export const familyOf = (id: string): string => id.replace(/-(?:none|minimal|low|medium|high|xhigh|extra|max)$/, '');
/** Who shall answer. `spoilt`: families of which one was not there when it was asked. */
export function pick(models: Model[], spoilt: Set<string>): string | undefined {
  const open = models.filter(({ id, name }) => !UNFIT.test(id + name) && !spoilt.has(familyOf(id)));
  for (const wanted of WANTED) { const found = open.find(({ id, name }) => wanted.test(`${id} ${name}`)); if (found) return found.id; }
  return undefined;
}

/** Fails with the reason as soon as there is one. */
export const aborted = (signal: AbortSignal): Promise<never> => new Promise((_, fail) => {
  if (signal.aborted) fail(signal.reason); else signal.addEventListener('abort', () => fail(signal.reason), { once: true });
});

/** The folder that it works in. There is nothing in it but the agent. */
export async function makeDesk(desk: string): Promise<void> {
  const file = join(desk, '.agents/agents', `${NAME}.md`);
  const isThere = async () => await readFile(file, 'utf8').catch(() => null) === AGENT;
  // Another board may be at it as well, and one of the two comes too late.
  if (!await isThere()) await writeOwn(file, AGENT).catch(async (error: unknown) => { if (!await isThere()) throw error; });
}

export function startAgy({ program: [command, ...before], args }: Agy, desk: string): AgyLine {
  const child = spawn(command, [...before, ...args, '--agent', NAME, '--disable-telemetry'], { cwd: desk, env: envFor(), stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true, detached: !isWindows });
  // It is known to leave helpers of the person behind, see agytraces.ts, and nobody else would ever end them.
  child.on('exit', () => endByForce(child));
  let hear: (from: string, update: Update) => void = () => {};
  let canSignOut = false;
  const { ask, tell, gone } = talkTo(child, ({ method, params }) => { if (method === 'session/update') hear(params.sessionId, params.update ?? {}); }, { jsonrpc: '2.0' },
    (method) => (method === 'session/request_permission' ? { outcome: { outcome: 'cancelled' } } : null));

  const end = (patience: number) => {
    child.stdin.end();
    const force = setTimeout(() => endByForce(child), patience);
    void gone.then(() => clearTimeout(force));
  };
  return {
    gone, end,
    async greet(version) {
      const clientCapabilities = { fs: { readTextFile: false, writeTextFile: false }, terminal: false };
      const { agentCapabilities } = await ask<Greeting>('initialize', { protocolVersion: 1, clientCapabilities, clientInfo: { name: 'asset-board', title: 'Asset Board', version } });
      canSignOut = Boolean(agentCapabilities?.auth?.logout);
    },
    async signOut() { if (canSignOut) await ask('logout'); },
    async signIn(patience) { await ask('authenticate', { methodId: 'oauth-personal' }, patience); },
    async open() {
      const { sessionId, models, configOptions } = await ask<Begun>('session/new', { cwd: desk, mcpServers: [] });
      const named = (models?.availableModels ?? []).map(({ modelId: id, name = '' }) => ({ id, name }));
      const choices = (configOptions?.find(({ id }) => id === 'model')?.options ?? []).flatMap((one) => ('options' in one ? one.options : [one]));
      const choose = (configId: string, value: string) => ask('session/set_config_option', { sessionId, configId, value });
      return {
        id: sessionId, models: named.length ? named : choices.map(({ value: id, name = '' }) => ({ id, name })),
        async use(modelId) {
          if (named.length) { await ask('session/set_model', { sessionId, modelId }); return; }
          await choose('model', modelId);
          // Not every model knows more than one way to think.
          await choose('thought_level', 'low').catch(() => undefined);
        },
      };
    },
    async put({ id: sessionId }, prompt, signal) {
      signal.throwIfAborted();
      let text = '';
      const strange = new AbortController();
      hear = (from, { sessionUpdate = '', content }) => {
        // The last question may still have something to say.
        if (from !== sessionId) return;
        if (sessionUpdate === 'agent_message_chunk') text += content?.text ?? '';
        if (sessionUpdate.startsWith('tool_call')) strange.abort(new Trouble('Gemini định làm việc khác thay vì viết nên Asset Board đã dừng nó. Thử lại lần nữa.', 'one', 'tool'));
      };
      const asked = ask<{ stopReason?: string; usage?: { inputTokens?: number } }>('session/prompt', { sessionId, prompt }, LONG);
      try {
        const { stopReason = '', usage } = await Promise.race([asked, aborted(signal), aborted(strange.signal)]);
        // Its answer may have come together with the tool.
        strange.signal.throwIfAborted();
        return { text, end: stopReason, tokens: usage?.inputTokens ?? null };
      } catch (error) {
        const isIn = (some: Promise<unknown>) => Promise.race([some.then(() => true, () => true), sleep(STOPPING).then(() => false)]);
        if (signal.aborted) tell('session/cancel', { sessionId });
        // With a tool it is not our agent, and whatever that one has begun shall not go on.
        if (strange.signal.aborted || (signal.aborted && !await isIn(asked))) { end(0); await isIn(gone); }
        // The words are in order, so it can only be about the rest.
        throw error instanceof LineError && error.code === -32602 ? new Trouble('Gemini không nhận ảnh đi kèm. Bỏ bớt ảnh rồi thử lại.', 'one', 'pictures') : error;
      } finally {
        hear = () => {};
        ask('session/close', { sessionId }).catch(() => undefined);
      }
    },
  };
}

/**
 * With all that it has started, also what is left of that when it has ended by itself: for this it is the first of a group of its own, see `detached`. Windows knows what
 * belongs to it only as long as it runs, and after that its number may be the one of anybody.
 */
export function endByForce({ pid, exitCode, signalCode }: ChildProcess): void {
  if (!pid) return;
  if (!isWindows) try { process.kill(-pid, 'SIGKILL'); } catch { /* nothing is left */ }
  else if (exitCode === null && signalCode === null) execFile(join(process.env.SystemRoot ?? 'C:/Windows', 'System32/taskkill.exe'), ['/pid', String(pid), '/t', '/f'], { windowsHide: true }, () => undefined);
}
