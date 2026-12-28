/** How a request gets to whoever draws it. */
import type { AppState, Writer } from '../../shared/types.ts';

/** chatgpt: the board asks ChatGPT on this machine by itself. chat: the chat box of the app around the page. copy: the clipboard, and the person takes it on from there. */
export type Way = 'chatgpt' | 'chat' | 'copy';

/** Whom the person writes with: whoever they have said, else one they have connected by themselves, else ChatGPT where it can be asked. */
export function writerOf({ writers, view: { writer } }: Pick<AppState, 'writers' | 'view'>): Writer['id'] {
  const known = writers ?? [];
  return known.find(({ id }) => id === writer)?.id ?? known.find(({ id, way }) => id !== 'chatgpt' && way !== null)?.id ?? known[0]?.id ?? 'gemini';
}

export function wayOf({ project, can, view: { artist } }: Pick<AppState, 'project' | 'can' | 'view'>): Way {
  if (project?.paints && (artist ?? project.usual) === 'chatgpt') return 'chatgpt';
  return can.askAgent ? 'chat' : 'copy';
}
