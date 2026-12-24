/** Letters over the picture: the tool that puts them there. How they look is in lettering.ts. */
import { h } from '../app/dom.ts';
import { hint } from './controls.ts';
import type { Studio, Tool } from './studio.ts';
import { wordBar } from './wordbar.ts';
import { wordHand } from './wordhand.ts';

export { drawWords, flat, sheetOf } from './lettering.ts';

export function wordTool(studio: Studio): Tool {
  const hand = wordHand(studio);
  const bar = wordBar(studio, hand);
  const help = hint('Bấm vào ảnh để đặt chữ. Bấm vào chữ đã có để sửa.').el;
  const update = () => { bar.update(); help.hidden = hand.line() !== null; };
  hand.listen(update);
  return {
    name: 'text', label: 'Chữ', key: 'T', icon: 'type', bar: h('div', { class: 'tool-set' }, bar.el, help), pointer: () => ({ cursor: 'text' }),
    press(at) {
      const wasBusy = hand.line() !== null;
      if (!hand.take(at)) {
        // A press beside the letters in hand only puts them down.
        if (wasBusy) { hand.letGo(); return null; }
        hand.add(at);
      }
      bar.write();
      return hand.carry(at);
    },
    hears: hand.hears, draw: hand.draw, update,
  };
}
