export interface Build { archive: string; cmd: string; args: unknown; sha256: string }
export interface Entry { id: string; version: string; distribution: { binary: Record<string, Partial<Build>> } }
export interface Google { program: Buffer; version?: string; change?: (build: Build, entry: Entry) => void; way?: 'well' | 'cut' | 'gone'; half?: () => Promise<void> }
export function programFor(scenario: string): Buffer;
export function fakeGoogle(google: Google): { fetch: typeof fetch; asked: string[]; sha256: string };
