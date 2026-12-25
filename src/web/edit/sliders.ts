/** The sliders for colours: of the whole picture, or only of the area. All of them together are one step, made from the picture as it was before the first. */
import type { Frame, Pixels } from '../../shared/types.ts';
import { h, setText } from '../app/dom.ts';
import { isStill, recolour, STILL, type Shift } from './adjust.ts';
import { slider } from './controls.ts';
import type { Look, Mask } from './look.ts';
import { boxOf, grown, isShort } from './mask.ts';
import { recolourRim, rimOf, type Rim } from './rim.ts';
import type { Studio } from './studio.ts';

const SLIDERS: readonly [name: keyof Shift, label: string, most: number][] = [['light', 'Độ sáng', 60], ['contrast', 'Tương phản', 60], ['colour', 'Bão hoà', 100], ['hue', 'Tông màu', 180]];

/** A slider in somebody's hand. `copy` is what the table shows meanwhile; only `part` of it differs from `from`. */
interface Hand { look: Look; mask: Mask | null; rim: Rim | null; from: Pixels; copy: Pixels; part: Frame; shift: Shift }

export function slidersPart({ work, table }: Studio): { el: HTMLElement; update(): void } {
  let hand: Hand | null = null;
  /** Escape gave it up, and the mouse still has the slider: until it lets go nothing counts. */
  let isOff = false;
  let frame = 0;

  const take = (): Hand => {
    const look = work.now();
    const { light, contrast, colour, hue } = look.adjust ?? STILL;
    const from = look.adjust?.from ?? look.picture;
    const whole = { left: 0, top: 0, right: from.width, bottom: from.height };
    const mask = look.area?.mask ?? null;
    const before = look.area?.before ?? null;
    const rim = mask && isShort(mask) ? rimOf(from, mask, before && !isShort(before) ? before : null) : null;
    // An area that was moved out of the picture is there without a pixel.
    const part = mask ? boxOf(rim ? grown(mask) : mask) ?? { ...whole, right: 0, bottom: 0 } : whole;
    table.quiet(true);
    return { look, mask, rim, from, copy: { ...from, data: from.data.slice() }, part, shift: { light, contrast, colour, hue } };
  };
  const paint = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    if (!hand) return;
    const { mask, rim, from, copy, part, shift } = hand;
    recolour(from, copy.data, shift, mask, part);
    if (rim) recolourRim(from, copy.data, shift, rim);
    table.show(copy, part);
  };
  const move = (name: keyof Shift, value: number) => {
    if (isOff) { update(); return; }
    hand ??= take();
    hand.shift = { ...hand.shift, [name]: value };
    frame ||= requestAnimationFrame(paint);
  };
  /** Back to what the look says, as if no slider had been touched. */
  const giveUp = () => {
    if (!hand) return;
    hand = null;
    table.quiet(false);
    table.show(work.now().picture);
    update();
  };
  const letGo = () => {
    isOff = false;
    if (!hand) return;
    if (frame) paint();
    const { look, from, copy, shift } = hand;
    if (isStill(shift)) { giveUp(); if (look.adjust) reset(); return; }
    hand = null;
    table.quiet(false);
    work.step({ picture: copy, adjust: { from, ...shift } }, 'adjust');
  };
  const reset = () => {
    work.drop('adjust');
    // After an undo or a redo the step cannot be taken back for good: then this is one more.
    const { adjust } = work.now();
    if (adjust) work.step({ picture: adjust.from });
  };

  const rows = SLIDERS.map(([name, label, most]) => {
    const control = slider({ label, min: -most, max: most }, (value) => move(name, value), letGo);
    control.input.addEventListener('blur', letGo);
    return { name, control };
  });
  const title = h('h3');
  const back = h('button', { type: 'button', class: 'edit-link', onclick() { reset(); rows[0]!.control.input.focus({ preventScroll: true }); } }, 'Đặt lại');
  const onkeydown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !hand) return;
    event.preventDefault();
    event.stopPropagation();
    giveUp();
    isOff = true;
  };

  function update(): void {
    const { area, adjust } = work.now();
    // Somebody undid something with a slider still in the hand.
    if (hand && hand.look !== work.now()) { hand = null; table.quiet(false); }
    const shift = hand?.shift ?? adjust ?? STILL;
    for (const { name, control } of rows) control.set(shift[name]);
    setText(title, area ? 'Chỉnh màu trong vùng chọn' : 'Chỉnh màu cả ảnh');
    back.hidden = !adjust;
  }
  update();
  return { el: h('section', { onkeydown }, h('div', { class: 'edit-title' }, title, back), h('div', { class: 'edit-sliders' }, rows.map(({ control }) => control.el))), update };
}
