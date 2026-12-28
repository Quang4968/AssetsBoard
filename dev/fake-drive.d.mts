export interface FakeSheet { name: string; cells: unknown[][]; formats: string[][]; getMaxRows(): number; getMaxColumns(): number; insertColumnsAfter(after: number, count: number): void }
export interface FakeDrive {
  /** 'page': a page of Google comes in place of the answer. 'silent': no answer. 'slow': none either, and nobody can tell. 'lost': it wrote, but the answer got lost. */
  trouble: 'page' | 'silent' | 'slow' | 'lost' | null;
  /** The body of every call. */
  calls: string[];
  sheets: FakeSheet[];
  /** The rows of a tab as objects, by the titles of its columns. */
  rows(name: string): Record<string, any>[];
  address: string;
  stop(): Promise<void>;
}
export function fakeDrive(options?: { isSetUp?: boolean; port?: number }): Promise<FakeDrive>;
