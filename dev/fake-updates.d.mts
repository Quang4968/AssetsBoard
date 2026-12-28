import type { KeyObject } from 'node:crypto';
export interface Keys { key: string; privateKey: KeyObject }
export interface FakeUpdates {
  /** What latest.json holds. Null: the last release has none. */
  latest: string | null;
  /** By name: the bytes of a file, or where it lies. */
  files: Map<string, Buffer | string>;
  /** 'no line': nobody answers. 'html': the page of a hotel. 'busy': 503. 'cut' and 'silent': what becomes of a file in the middle of it. */
  trouble: 'no line' | 'html' | 'busy' | 'cut' | 'silent' | null;
  /** The path of every call. */
  asked: string[];
  /** Waited for in the middle of a file. */
  after(): Promise<void>;
  address: string;
  stop(): Promise<void>;
}
export function newKeys(): Keys;
export function signed(about: object | string, ...privateKeys: KeyObject[]): string;
export function entryOf(file: Buffer | string, least?: string): { size: number; sha256: string; least: string };
export function aboutOf(version: string, file: Buffer | string, change?: object): any;
export function fakeUpdates(): Promise<FakeUpdates>;
