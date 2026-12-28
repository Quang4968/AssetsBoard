/** How a request gets to whoever draws it. */
import type { AppState } from '../../shared/types.ts';

/** chatgpt: the board asks ChatGPT on this machine by itself. chat: the chat box of the app around the page. copy: the clipboard, and the person takes it on from there. */
export type Way = 'chatgpt' | 'chat' | 'copy';

export function wayOf({ project, can, view: { artist } }: Pick<AppState, 'project' | 'can' | 'view'>): Way {
  if (project?.paints && (artist ?? project.usual) === 'chatgpt') return 'chatgpt';
  return can.askAgent ? 'chat' : 'copy';
}
