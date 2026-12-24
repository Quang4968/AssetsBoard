/** Cutting a part out of a picture, right on the canvas: a frame lies on the picture, and a bar stands in place of the box at the bottom. */
import { pictureOf } from '../../core/request.ts';
import type { AppState, Id, ViewState } from '../../shared/types.ts';
import type { CropView, Desk } from '../app/desk.ts';
import { READ_ONLY, sentence } from '../app/state.ts';
import { createCropBar } from './cropbar.ts';
import { firstFrame, isWhole, moved, shaped } from './cropframe.ts';
import { listenToCropHand, type Framing } from './crophand.ts';
import { listenToCropKeys } from './cropkeys.ts';
import { createCropLayer } from './croplayer.ts';
import { missingText } from './picture.ts';
import type { Ground } from './surface.ts';
import type { Layer } from './tiles.ts';

/** The picture is shown at most so many times its size on the canvas. */
const CLOSE = 3;

interface Work {
  picture: Id;
  /** Null until the file is open. */
  framing: Framing | null;
  isBusy: boolean;
  /** What the person was told when a cut failed. */
  told: string;
  /** The cards that are open beside it. */
  cards: Pick<ViewState, 'left' | 'right'>;
  /** Ends listening to the store. */
  deaf(): void;
}

export interface OwnCropView extends CropView {
  /** The canvas or a picture on it was drawn elsewhere. */
  follow(): void;
}

export function createCrop(desk: Desk, ground: Ground, tiles: Layer): OwnCropView {
  const { store } = desk;
  let now: Work | null = null;
  const layer = createCropLayer(ground);
  const free = () => (now && !now.isBusy ? now.framing : null);
  const hand = listenToCropHand(layer, free, (frame) => change({ frame }));
  const bar = createCropBar(desk, {
    leave, cut: () => void cut(),
    shape(shape) { const framing = free(); if (framing) change({ shape, frame: shape ? shaped(framing.frame, shape, framing.size) : framing.frame }); },
  });
  listenToCropKeys(desk, {
    layer, bar, isOn: () => now !== null, isHeld: hand.isHeld, leave: () => { if (!now?.isBusy) leave(); }, cut: () => void cut(),
    move(by) { const framing = free(); if (framing) change({ frame: moved(framing.frame, by, framing.size) }); },
  });

  function lay(): void {
    const tile = now?.framing && tiles.drawn(now.picture);
    if (tile) layer.lay(tile, now!.framing!.size, now!.framing!.frame);
  }
  function draw(): void {
    const [framing, isBusy] = [now?.framing ?? null, now?.isBusy === true];
    layer.el.hidden = !framing;
    layer.el.ariaBusy = String(isBusy);
    bar.el.hidden = !now;
    bar.update(framing, isBusy);
    lay();
  }
  function change(patch: Partial<Framing>): void {
    if (now?.framing) now.framing = { ...now.framing, ...patch };
    draw();
  }

  /** What it lies on is gone, or something else has come: another picture is chosen, or a card was opened. */
  function watch({ project, view }: AppState): void {
    if (!now) return;
    const { picture, cards } = now;
    const isThere = tiles.tile(picture) !== undefined && view.chosen.join() === picture;
    const isCovered = (['left', 'right'] as const).some((side) => view[side] && view[side] !== cards[side]);
    if (!project?.writer || !isThere || isCovered) leave(); else now.cards = view;
  }

  /** What went wrong the last time does not matter any more. */
  const hush = ({ told }: Work) => { for (const { id, text } of store.get().notices) if (text === told) store.dismiss(id); };
  function leave(): void {
    if (!now) return;
    const { activeElement: held } = document;
    now.deaf();
    hand.letGo();
    hush(now);
    now = null;
    layer.image.removeAttribute('src');
    draw();
    // A button that is off has let go of it already.
    if (held === document.body || layer.el.contains(held) || bar.el.contains(held)) desk.canvas.focus();
  }

  function start(picture: Id): void {
    leave();
    const { open, project } = store.get();
    const found = open && pictureOf(open, picture);
    if (!found) return;
    if (!project?.writer) { store.notify('info', READ_ONLY); return; }
    desk.prompt.fold();
    // On a small window a card lies over the pictures.
    store.setView({ chosen: [picture], ...(desk.room() === 'small' && { left: null, right: null }) });
    const mine: Work = now = { picture, framing: null, isBusy: false, told: '', cards: store.get().view, deaf: store.subscribe(watch) };
    draw();
    desk.canvas.look([picture], CLOSE);
    const { image } = layer;
    image.src = store.api.pictureUrl(open.slug, 'images', found.variant.file);
    image.decode().then(() => {
      if (now !== mine) return;
      const size = { w: image.naturalWidth, h: image.naturalHeight };
      mine.framing = { size, frame: firstFrame(size), shape: null };
      draw();
      layer.focus();
    }, () => { if (now === mine) { leave(); store.notify('error', missingText(found.variant.file)); } });
  }

  async function cut(): Promise<void> {
    const mine = now;
    if (!mine?.framing || mine.isBusy || hand.isHeld() || isWhole(mine.framing.frame, mine.framing.size)) return;
    mine.isBusy = true;
    hush(mine);
    draw();
    try {
      const made = await store.cropPicture(mine.picture, mine.framing.frame);
      const isOpen = now === mine;
      if (isOpen) leave();
      // Taken back already, or another board is open.
      if (!tiles.tile(made)) return;
      if (isOpen) { store.setView({ chosen: [made] }); desk.canvas.look([mine.picture, made]); }
      store.notify('done', 'Ảnh đã cắt nằm cạnh ảnh gốc, ảnh gốc giữ nguyên.', { undoes: true });
    } catch (error) {
      mine.isBusy = false;
      mine.told = sentence(error);
      draw();
      store.notify('error', mine.told);
    }
  }

  // In a smaller window the frame would lie outside, and only its bar would be left.
  window.addEventListener('resize', () => { if (now) desk.canvas.look([now.picture], CLOSE); });

  return { start, leave, isOn: () => now !== null, bar: bar.el, follow() { lay(); hand.follow(); } };
}
