/** The options are for tests. `app`: what runs. `write`: fails when nobody may write there, with the word of the system as its code. */
export interface Place { app?: string; applications?: string; write?: (path: string) => Promise<unknown>; onMac?: boolean }
export interface Preparing extends Place {
  /** The installer. */
  file: string;
  version: string;
  /** Where updates.ts keeps its files, and the note it writes there. */
  folder: string;
  note: string;
  /** Names the process of the app that runs, see SingletonLock of Chromium. As long as that one lives the old version does not come back. */
  lock?: string;
  /** s until the old version comes back when the new one does not start. */
  patience?: number;
  /** What opens the app that lies there, on a Mac. */
  opener?: (app: string) => string[];
}
export const BESIDE: string;
export const SWAP: string;
export function where(place?: Place): Promise<{ obstacle: string | null; isMoving: boolean; target: string }>;
/** Both fail with an error called Trouble when the person can read its sentence. */
export function prepare(what: Preparing): Promise<{ drop(): Promise<void>; start(): Promise<void> }>;
export function clear(app?: string): Promise<void>;
