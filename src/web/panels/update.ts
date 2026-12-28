/** A new version of this app: the button in the bar, there only while there is something to say, and the window that tells what it brings, fetches it and installs it. */
import type { AppState, Update, UpdateStep } from '../../shared/types.ts';
import { h, icon, setText } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import { sentence } from '../app/state.ts';
import { cardHead, EARLY, ignoreHeld, type Panel } from './kit.ts';

/** MB the way Finder and a browser count them. */
const large = (size: number): string => `${Math.max(1, Math.round(size / 1_000_000))} MB`;
const versionOf = ({ next }: Update): string => next?.version ?? '';

/** The words on the button, and what a pointer over it or a screen reader says. Null: there is nothing to say. */
export function shortOf(update: Update | null): { words: string; title: string } | null {
  if (!update) return null;
  const [version, done] = [versionOf(update), `${update.done ?? 0}%`];
  switch (update.state) {
    case 'there': return { words: 'Có bản mới', title: `Có bản Asset Board ${version}, bấm để xem` };
    case 'getting': return { words: `Đang tải ${done}`, title: `Đang tải bản ${version}, ${done}` };
    case 'ready': return { words: 'Cài bản mới', title: `Đã tải xong bản ${version}, bấm để cài` };
    case 'installing': return { words: 'Đang cài', title: `Đang cài bản ${version}` };
    default: return update.trouble ? { words: 'Chưa cập nhật được', title: update.trouble } : null;
  }
}

/** What a button does: a step, or it only closes the window. */
type Do = UpdateStep | 'close';
interface Words { title: string; lines: string[]; isBusy?: boolean; /** Below the notes, in small letters. */ small?: string; buttons: [label: string, does: Do][] }

const [CLOSE, LATER, PAGE]: [string, Do][] = [['Đóng', 'close'], ['Để sau', 'close'], ['Mở trang tải về', 'page']];
const AHEAD = 'Asset Board sẽ lưu mọi thứ, đóng lại, thay bản mới rồi tự mở đúng thư mục này. Mất chưa tới một phút.';
const ON_WINDOWS = 'Asset Board sẽ lưu mọi thứ rồi đóng lại. Cửa sổ “Đang cài Asset Board” hiện ra khoảng một phút, xong thì Asset Board tự mở đúng thư mục này.';
const MOVING = 'Bản mới sẽ nằm trong thư mục Applications. Từ lần sau hãy mở Asset Board ở đó.';
const TYPED = 'Chữ đang gõ dở trong khung mô tả sẽ mất, hãy gửi hoặc chép lại trước.';

/** `isTyping`: words stand in the box that were not sent. */
export function wordsOf(update: Update, isTyping: boolean): Words {
  const { version: own, state, next, trouble, isUndone, system } = update;
  const version = versionOf(update);
  switch (state) {
    case 'looking': return { title: 'Đang xem có bản mới không', lines: [], isBusy: true, buttons: [] };
    case 'none': return trouble
      ? { title: isUndone ? 'Chưa cài xong bản mới' : 'Chưa xem được có bản mới không', lines: [], buttons: [['Thử lại', 'look'], PAGE!] }
      : { title: 'Bạn đang dùng bản mới nhất', lines: [`Asset Board ${own}.`], buttons: [CLOSE!] };
    case 'there': return {
      title: `Có Asset Board ${version}`, lines: [`Bạn đang dùng bản ${own}. Board và ảnh giữ nguyên khi lên bản mới.`],
      ...(!update.isByHand && { small: 'Tải xong bạn mới chọn lúc cài, nên cứ làm tiếp trong lúc đợi.' }),
      buttons: update.isByHand ? [PAGE!, LATER!] : trouble ? [['Tải lại', 'get'], PAGE!] : [[`Tải bản mới (${large(next?.size ?? 0)})`, 'get'], LATER!],
    };
    case 'getting': return { title: `Đang tải Asset Board ${version}`, lines: [], small: 'Đóng cửa sổ này rồi làm tiếp cũng được, việc tải vẫn chạy.', buttons: [CLOSE!] };
    case 'ready': return {
      title: `Đã tải xong Asset Board ${version}`, lines: [system === 'mac' ? AHEAD : ON_WINDOWS, ...(update.isMoving ? [MOVING] : []), ...(isTyping ? [TYPED] : [])],
      ...(system === 'mac' && { small: 'macOS có thể hỏi lại quyền vào thư mục, khi đó bấm Cho phép (Allow).' }),
      buttons: trouble ? [['Cài lại', 'install'], PAGE!] : [['Cài và mở lại', 'install'], LATER!],
    };
    case 'installing': return { title: `Đang cài Asset Board ${version}`, lines: ['Asset Board sắp đóng rồi tự mở lại. Đừng tắt máy.'], isBusy: true, buttons: [] };
  }
}

/** What each version has brought. The number stands there only when there are several. */
const newsOf = ({ next }: Update): HTMLElement[] => (next?.news ?? []).filter(({ lines }) => lines.length).flatMap(({ version, lines }, _n, all) =>
  [...(all.length > 1 ? [h('h4', null, `Bản ${version}`)] : []), h('ul', null, lines.map((line) => h('li', null, line)))]);

/** `looks`: the person wants to know whether there is one, and did not come because the button said so. */
export function openUpdate({ root, store, prompt }: Desk, looks = false): void {
  if (!store.get().update || root.querySelector('dialog.update')) return;
  let shown: Update | null = null;
  /** Asked for a look, and nobody has answered yet. What was known before says nothing about now. */
  let isAsking = false;
  let isEarly = true;
  let isBusy = false;
  let failure = '';
  let label = '';
  let ripe: ReturnType<typeof setTimeout> | undefined;

  const refresh = () => { for (const button of ways.querySelectorAll('button')) button.disabled = isEarly || isBusy; };
  /** Another button stands where the hand may be already. */
  const wait = () => {
    isEarly = true;
    clearTimeout(ripe);
    ripe = setTimeout(() => { isEarly = false; refresh(); }, EARLY);
  };
  const take = async (step: UpdateStep) => {
    isBusy = true;
    failure = '';
    draw();
    try { await store.stepUpdate(step); } catch (error) { failure = sentence(error); isAsking = false; } finally { isBusy = false; draw(); }
  };
  const press = (does: Do) => {
    if (does === 'close') { dialog.close(); return; }
    // The button is off in a moment, and the keyboard would be nowhere.
    title.focus();
    void take(does);
  };
  const outside = (event: Event) => { if (event.target === dialog) { event.preventDefault(); if (!isEarly) dialog.close(); } };

  const title = h('h2', { class: 'title', id: 'update-title', tabindex: -1 });
  const spin = h('span', { class: 'spin', 'aria-hidden': 'true' });
  const lines = h('div', { class: 'update-lines' });
  const bar = h('progress', { max: 100, 'aria-label': 'Đã tải' });
  const percent = h('span', { class: 'muted small' });
  const got = h('div', { class: 'update-got' }, bar, percent);
  const list = h('div', { class: 'update-list', tabindex: 0, 'aria-labelledby': 'update-news' });
  const news = h('section', { class: 'update-news' }, h('h3', { id: 'update-news' }, 'Có gì mới'), list);
  const small = h('p', { class: 'muted small' });
  const problem = h('p', { class: 'small', role: 'alert' });
  const ways = h('div', { class: 'connect-ways' });
  const dialog = h('dialog', { class: 'connect update', 'aria-labelledby': 'update-title', onclose: () => { clearTimeout(ripe); deaf(); dialog.remove(); }, onpointerdown: outside, onkeydown: ignoreHeld },
    cardHead(h('div', { class: 'connect-title' }, spin, title), () => dialog.close()),
    h('div', { class: 'connect-body' }, lines, got, news, small, problem, ways));

  function draw(): void {
    const { update } = store.get();
    if (!update) { dialog.close(); return; }
    if (update !== shown) isAsking &&= shown === null;
    const now: Update = isAsking ? { ...update, state: 'looking' } : update;
    const words = wordsOf(now, prompt.isInUse());
    const why = failure || (isAsking || now.state === 'looking' ? '' : now.trouble ?? '');
    setText(title, words.title);
    spin.hidden = !words.isBusy;
    if (lines.textContent !== words.lines.join('')) lines.replaceChildren(...words.lines.map((line) => h('p', null, line)));
    lines.hidden = !words.lines.length;
    got.hidden = now.state !== 'getting';
    if (!got.hidden) { bar.value = now.done ?? 0; setText(percent, `${now.done ?? 0}% của ${large(now.next?.size ?? 0)}`); }
    // Not again with each percent: somebody may have scrolled in it.
    if (update.next?.version !== shown?.next?.version || !shown) list.replaceChildren(...newsOf(update));
    news.hidden = now.state !== 'there' || !list.childElementCount;
    setText(small, words.small ?? '');
    small.hidden = !words.small;
    setText(problem, why);
    problem.hidden = !why;
    problem.classList.toggle('bad-text', Boolean(failure) || !now.isByHand);
    const labels = words.buttons.map(([text]) => text).join();
    if (labels !== label) {
      label = labels;
      ways.replaceChildren(...words.buttons.map(([text, does], n) => h('button', { type: 'button', class: `btn big${n || does === 'close' ? '' : ' main'}`, onclick: () => press(does) }, text)));
      wait();
      // Whoever goes by keys stood on a button that is gone.
      if (dialog.open && !dialog.contains(document.activeElement)) title.focus();
    }
    ways.hidden = !words.buttons.length;
    shown = update;
    refresh();
  }

  const deaf = store.subscribe(draw);
  root.append(dialog);
  const { state } = store.get().update!;
  // What is known already is shown. A look that runs by itself hears that somebody waits for it now.
  if (looks && (state === 'none' || state === 'looking')) { isAsking = true; void take('look'); } else draw();
  dialog.showModal();
  title.focus();
}

export function updateButton(desk: Desk): Panel {
  const words = h('span', { class: 'update-words' });
  const el = h('button', { type: 'button', class: 'icon-btn update-button', hidden: true, onclick: () => openUpdate(desk) }, icon('download'), words);
  let before: Update | null = null;
  return {
    el,
    update({ update }: AppState) {
      if (update === before) return;
      before = update;
      const short = shortOf(update);
      el.hidden = !short;
      if (!short) return;
      setText(words, short.words);
      el.title = short.title;
      el.setAttribute('aria-label', short.title);
    },
  };
}
