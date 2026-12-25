/** What came of an export: how much was written, the folder, and files in it that need a word. */
import { listed } from '../../core/text.ts';
import type { ExportResult } from '../../shared/types.ts';
import { h, icon, setText, type IconName } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import { folderLine } from './folder.ts';

export interface Came { el: HTMLElement; update(result: ExportResult | null, isOff: boolean): void }

/** `rewrite` writes the pictures of the board over those that were changed by hand, `clear` puts the other files of the folder away. */
export function cameOf(desk: Desk, { rewrite, clear }: { rewrite(): void; clear(): void }): Came {
  const said = h('p');
  const folder = folderLine(desk);
  const kept = note('pencil', 'Chuyển ảnh đã sửa vào asset-board/trash của project, rồi ghi ảnh của board vào chỗ đó', rewrite);
  const moved = note('alert');
  const old = note('alert', 'Chuyển vào asset-board/trash của project, cần lại thì lấy từ đó', clear);
  const all = h('div', { class: 'came', hidden: true }, said, folder.el, kept.el, moved.el, old.el);
  return {
    // Around it a place that is always there: only so a screen reader tells what comes into it.
    el: h('div', { 'aria-live': 'polite' }, all),
    update(result, isOff) {
      all.hidden = !result;
      if (!result) return;
      setText(said, summary(result));
      folder.update(result.folder);
      kept.el.hidden = !result.kept.length;
      kept.say(retouched(result), 'Ghi lại từ board', isOff);
      moved.el.hidden = !result.moved.length;
      moved.say(replaced(result));
      old.el.hidden = !result.old.length;
      old.say(others(result), `Bỏ ${result.old.length} ảnh này`, isOff);
    },
  };
}

/** All of it in one text, for a notice. */
export const cameText = (result: ExportResult): string => [summary(result), retouched(result), replaced(result), others(result)].filter(Boolean).join(' ');

/** Files of the folder that need a word, and a button when something can be done about them. */
function note(mark: IconName, title = '', act?: () => void) {
  const words = h('p');
  const button = act ? h('button', { type: 'button', class: 'btn small', title, onclick: act }) : null;
  /** Every second part of the sentence is the name of a file. */
  const nameOrWords = (part: string, n: number) => (n % 2 ? h('span', { class: 'file-name' }, part) : part);
  return {
    el: h('div', { class: 'came-note small' }, icon(mark), h('div', null, words, button)),
    say(sentence: string, label = '', isOff = false) {
      if (words.textContent !== sentence) words.replaceChildren(...sentence.split(/(\S+\.png)/).map(nameOrWords));
      if (!button) return;
      setText(button, label);
      button.disabled = isOff;
    },
  };
}

/** Pictures that were changed by hand are neither written nor the same: `retouched` speaks of them. */
function summary({ written, same, kept }: ExportResult): string {
  if (!written && !kept.length) return `Không ảnh nào thay đổi, giữ nguyên cả ${same} ảnh.`;
  const rest = same ? `, ${same} ảnh ${kept.length ? '' : 'còn lại '}không đổi` : '';
  return `${written ? `Đã ghi ${written} ảnh` : 'Không ảnh nào cần ghi lại'}${rest}.`;
}
const retouched = ({ kept }: ExportResult): string => (kept.length ? `Giữ nguyên ${kept.length} ảnh đã sửa tay: ${listed(kept, 'ảnh nữa', 3)}.` : '');
const replaced = ({ moved }: ExportResult): string => (moved.length
  ? `Đã chuyển ${moved.length} ảnh sửa tay hoặc có sẵn vào asset-board/trash, vì board có ảnh mới cho tên đó: ${listed(moved, 'ảnh nữa', 3)}.` : '');
const others = ({ old }: ExportResult): string => (old.length ? `Còn ${old.length} ảnh khác trong thư mục: ${listed(old, 'ảnh nữa', 3)}.` : '');
