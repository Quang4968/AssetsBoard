/** The tools at the left of the window, and the bar over the table with the settings of the one in hand. */
import { h, iconButton } from '../app/dom.ts';
import { group } from './controls.ts';
import { sideways } from './sideways.ts';
import type { Tool, ToolName } from './studio.ts';

const ORDER: ToolName[] = ['move', 'lasso', 'wand', 'brush', 'stamp', 'eraser', 'restore', 'text', 'pick'];

export function windowRail(tools: ReadonlyMap<ToolName, Tool>, use: (name: ToolName) => void): { rail: HTMLElement; bar: HTMLElement; update(name: ToolName): void } {
  const all = ORDER.map((name) => tools.get(name)!);
  const buttons = all.map(({ name, icon, label, key }) => iconButton(icon, `${label} (${key})`, () => use(name), { dataset: { tool: name } }));
  const rail = h('div', { class: 'edit-rail', role: 'toolbar', 'aria-orientation': 'vertical', 'aria-label': 'Công cụ' }, buttons);
  const { mark } = group(rail, buttons);

  const own = all.map(({ name, label, bar }) => h('div', { class: 'edit-own', dataset: { tool: name }, hidden: true }, h('strong', null, label), bar));
  const bar = h('div', { class: 'edit-bar', role: 'group', 'aria-label': 'Thiết lập của công cụ' }, own);
  sideways(bar);

  return {
    rail, bar,
    update(name) {
      const at = ORDER.indexOf(name);
      if (!own[at]!.hidden) return;
      mark(at);
      for (const [n, one] of own.entries()) one.hidden = n !== at;
      bar.scrollLeft = 0;
    },
  };
}
