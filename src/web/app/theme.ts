/** Light or dark: what the host says wins, without it the page follows the system. */
import type { AppState, Host } from '../../shared/types.ts';

type Theme = AppState['theme'];

export function followTheme(host: Host, change: (theme: Theme) => void): { theme: Theme; stop(): void } {
  const system = globalThis.matchMedia?.('(prefers-color-scheme: dark)');
  let told = host.start.theme;
  const now = (): Theme => told ?? (system?.matches ? 'dark' : 'light');
  const onSystem = () => change(now());
  const deaf = host.listen((message) => { if (message.type === 'theme') { told = message.theme; change(now()); } });
  system?.addEventListener('change', onSystem);
  return { theme: now(), stop() { deaf(); system?.removeEventListener('change', onSystem); } };
}
