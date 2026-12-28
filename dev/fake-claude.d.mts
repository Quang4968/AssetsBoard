import type { ClaudeApp } from '../src/server/claudeapp.ts';

export interface Message { id: number | string | null; result?: any; error?: { code: number; message: string; data?: unknown } }
/** The connector as a program of its own, and whoever has started it. */
export interface Line {
  /** What it said to stderr, and what of stdout answers no question. */
  log: string;
  strange: string[];
  ended: Promise<unknown>;
  raw(line: string): void;
  tell(method: string, params?: object): void;
  ask(method: string, params?: object, id?: number | string): Promise<Message>;
  /** Greets it the old way, and gives back how it greets. */
  greet(name?: string, version?: string): Promise<any>;
  call(tool: string, args?: object): Promise<{ isError: boolean; text: string; pictures: { type: string; mimeType: string; data: string }[] }>;
  /** Leaves the line, as most apps do. */
  hangUp(): Promise<unknown>;
  /** Ends it, as the Claude app does. */
  end(): Promise<unknown>;
}
export function connect(home: string, options?: { script?: string }): Line;

/** Whatever can be changed changes how it behaves from then on. */
export interface FakeClaude {
  /** The app is on this machine, and the connector in it. */
  isInstalled: boolean;
  isJoined: boolean;
  isInFront: boolean;
  /** ms before the person presses Enter or installs something, and once more before the words are there. */
  thinks: number;
  /** false: the person leaves the sentence lying in the app. */
  sends: boolean;
  /** From what it has read. */
  writes(text: string): { id: string; text: string }[];
  /** What the server has had opened, one after the other: addresses, `app` for the app alone, and the path of the connector. */
  readonly opened: string[];
  /** What Claude has read, with the types of the pictures. */
  readonly asked: { text: string; pictures: string[] }[];
  readonly failures: Error[];
  /** In place of the real app, for `writers.claude`. */
  readonly app: ClaudeApp;
  /** In place of the system, for `writers.openAddress`. */
  open(address: string): void;
  line(): Line | null;
  quit(): Promise<void>;
}
export function fakeClaude(home: string, behaviour?: Partial<FakeClaude>): FakeClaude;
export function written(text: string, more?: string): { id: string; text: string }[];
