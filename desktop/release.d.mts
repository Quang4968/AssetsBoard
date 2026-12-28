export interface News { version: string; lines: string[] }
export interface Releasing {
  /** It goes out for everybody. */
  isPublic?: boolean;
  /** The key of the release that is out is gone for good. */
  isLost?: boolean;
  root?: string;
  keyFile?: string;
  run?: (command: string, ...args: string[]) => string;
  say?: (line: string) => void;
  fetch?: typeof fetch;
  /** ms between two looks at whether the apps find it. */
  between?: number;
}
export function newsOf(text: string, version: string): News[];
export function pageOf(version: string, macOS: string, lines: string[]): string;
export function versionIn(exe: Buffer): string | null;
export function newKey(path?: string): string;
export function release(options?: Releasing): Promise<boolean>;
