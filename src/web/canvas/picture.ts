/** The picture in a frame: the small file, or the whole one where somebody looks closely. A file that is not there is tried again. */
import { h } from '../app/dom.ts';

/** The small file, or the whole one. */
export type Detail = 'thumbs' | 'images';
/** What cannot be opened: the whole file while the small one is shown, or both. */
export type Lack = 'whole' | 'both' | null;

/** For a picture whose file is not there. It may be on its way, e.g. with a pull in Git, so nobody should pay for a new one yet. */
export const missingText = (file: string): string =>
  `Không mở được file ${file} trong thư mục images của board. File có thể đang tải về; khi có file, ảnh sẽ tự hiện.`;
/** ms until a file that could not be opened is tried again. Twice as long each time: a board may lack hundreds of them. */
const AGAIN = 4000;
const LATEST = 60_000;

export interface Picture {
  el: HTMLImageElement;
  /** The small file comes first in any case. */
  load(detail: Detail): void;
  /** The file may be there now: it is tried at once, and not when the pause is over. */
  retry(): void;
  /** Nobody can see it now: nothing is tried again, and a whole picture gives its memory back. */
  rest(): void;
}

/** `url`: address of the file. `lacks`: hears what cannot be opened, and when it can. */
export function makePicture(url: (detail: Detail) => string, lacks: (what: Lack) => void): Picture {
  const el = h('img', { alt: '', draggable: 'false' });
  let wanted: Detail | null = null;
  let shown: Detail | null = null;
  /** The one the browser is opening for the frame. */
  let given: Detail | null = null;
  /** Without the small file the whole one has to do. */
  let hasSmall = true;
  let timer = 0;
  let pause = AGAIN;

  const give = (detail: Detail) => { given = detail; el.src = url(detail); };
  const later = () => { clearTimeout(timer); timer = window.setTimeout(bring, pause); pause = Math.min(2 * pause, LATEST); };
  const bring = async () => {
    if (!wanted || given) return;
    if (!shown) { hasSmall = true; give('thumbs'); return; }
    if (shown === wanted || (shown === 'images' && !hasSmall)) return;
    const detail = wanted;
    const next = new Image();
    next.src = url(detail);
    // What is there stays until the other one can be drawn at once.
    const found = await next.decode().then(() => true, () => false);
    if (wanted !== detail || given) return;
    if (found) { give(detail); return; }
    if (detail === 'images') lacks('whole');
    later();
  };
  el.addEventListener('load', () => {
    [shown, given] = [given, null];
    pause = AGAIN;
    if (shown === 'images' || wanted !== 'images') lacks(null);
    void bring();
  });
  el.addEventListener('error', () => {
    if (given === 'thumbs') { hasSmall = false; give('images'); return; }
    shown = given = null;
    lacks('both');
    later();
  });

  return {
    el,
    load(detail) { if (detail !== wanted) { wanted = detail; void bring(); } },
    retry() { clearTimeout(timer); pause = AGAIN; void bring(); },
    rest() {
      wanted = null;
      clearTimeout(timer);
      if (shown === 'images' && !given) { shown = null; el.removeAttribute('src'); }
    },
  };
}
