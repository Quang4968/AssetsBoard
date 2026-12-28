/**
 * The window with the library of a style: all its pictures, what each of them is found by, and what it is used for. From here files and folders are added, and an AI looks at
 * all of it. It can also be opened to choose one picture.
 */
import { LETTERS } from '../../core/defaults.ts';
import { baseOf, byName, shelfIn, type Shelf } from '../../core/library.ts';
import { fold } from '../../core/text.ts';
import { MAX_REFS } from '../../shared/types.ts';
import type { AppState, Id, Notice, Sample } from '../../shared/types.ts';
import { h, icon, iconButton, keyed, setText, setValue, showRef, type Part } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import { filesIn } from '../app/dropped.ts';
import { REFS_FULL } from '../app/library.ts';
import { createMenus, type MenuLine, type Menus } from '../app/menu.ts';
import { isMac } from '../app/shortcuts.ts';
import { styleWith } from '../app/state.ts';
import { writerOf } from '../app/way.ts';
import { attempt, cardHead } from './kit.ts';
import { adderOf, calledIn, fileButtons, KEEPS } from './libraryadd.ts';
import { isInApp, leftIn, lookingOf, looks, sends } from './looking.ts';
import { WHO, withWay } from './promptwords.ts';

const INTRO = 'Mỗi lần vẽ, AI chỉ xem được nhiều nhất 4 ảnh, nó không học thuộc cả kho. Board chọn giúp những ảnh hợp món nhất, còn quy tắc vẽ nói thay cho phần còn lại.';
/** So many notices at once: adding a folder may have three things to say. */
const TOLD = 3;

/** A menu of the page would lie under a window that is modal. So this window has one of its own, and it is the same one each time it opens. */
const menusIn = new WeakMap<Desk, { place: HTMLElement; menus: Menus }>();
function menusOf(desk: Desk): { place: HTMLElement; menus: Menus } {
  const known = menusIn.get(desk);
  if (known) return known;
  const place = h('div', { class: 'library-menus' });
  const made = { place, menus: createMenus(place) };
  menusIn.set(desk, made);
  return made;
}

/** To choose one picture: a press on it takes it, and the window is gone. `except`: those that make no sense here. */
export interface Choice { title: string; except: readonly string[]; take(file: string): void }

export function openLibrary(desk: Desk, style: Id, choice?: Choice): void {
  const { root, store } = desk;
  if (root.querySelector('dialog.library')) return;
  const { place, menus } = menusOf(desk);
  const looking = lookingOf(desk);
  const adder = adderOf(desk);
  /** Files of the pictures that are selected, and the one that a press with Shift goes on from. */
  let selected = new Set<string>();
  let from: string | null = null;
  /** The one that the Tab key goes to. */
  let stop: string | null = null;
  let shown: Sample[] = [];
  /** Notices from before have nothing to do with this window. */
  const first = store.get().notices.at(-1)?.id ?? 0;
  let newest = 0;

  const shelf = (state: AppState = store.get()): Shelf => (state.project ? shelfIn(state.project, style) : { library: null, lost: [] });
  const writes = () => store.get().project?.writer === true;
  const select = (files: string[]) => { selected = new Set(files); draw(); };

  const pressed = (file: string, { shiftKey, metaKey, ctrlKey }: { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean }) => {
    if (choice) { dialog.close(); choice.take(file); return; }
    stop = file;
    const at = shown.findIndex((one) => one.file === file);
    const start = shown.findIndex((one) => one.file === from);
    if (shiftKey && start >= 0) { select(shown.slice(Math.min(at, start), Math.max(at, start) + 1).map((one) => one.file)); return; }
    from = file;
    if (metaKey || ctrlKey) select(selected.has(file) ? [...selected].filter((one) => one !== file) : [...selected, file]);
    else select([file]);
  };

  // ---------------------------------------------------------------- the pictures

  interface Tile { one: Sample; badges: string[]; isLost: boolean; isStop: boolean }
  const tileOf = ({ one: { file } }: Tile): Part<Tile> => {
    const img = h('img', { alt: '', loading: 'lazy', draggable: 'false' });
    const name = h('span', { class: 'library-name small cut' });
    const marks = h('span', { class: 'library-badges' });
    const el = h('button', { type: 'button', class: 'library-tile', role: 'option', dataset: { file }, onclick: (event: MouseEvent) => pressed(file, event) }, h('span', { class: 'library-picture' }, img, marks), name);
    return {
      el,
      update({ one, badges, isLost, isStop }) {
        showRef(img, store.api.refUrl(style, file), isLost);
        // The folder would leave no room for what tells two of them apart.
        setText(name, calledIn(one).split('/').at(-1)!);
        el.title = [calledIn(one), one.words].filter(Boolean).join('\n');
        el.classList.toggle('lost', isLost);
        el.setAttribute('aria-selected', String(selected.has(file)));
        el.tabIndex = isStop ? 0 : -1;
        el.disabled = choice !== undefined && isLost;
        keyed(marks, badges, (badge) => badge, (badge) => ({ el: h('span', { class: `library-badge${badge === LOST ? ' bad' : ''}` }, badge), update() {} }));
      },
    };
  };
  const [ALWAYS, BASE, LOST] = ['Luôn đi kèm', 'Khuôn chung', 'Thiếu file'];
  /** The arrows go from picture to picture, in the way they lie there. */
  const walk = (event: KeyboardEvent) => {
    const tiles = [...grid.children] as HTMLElement[];
    const at = tiles.indexOf(document.activeElement as HTMLElement);
    if (at < 0) return;
    if (!choice && ['Delete', 'Backspace'].includes(event.key) && selected.size) { event.preventDefault(); remove(); return; }
    if (!choice && event.key.toLowerCase() === 'a' && (isMac ? event.metaKey : event.ctrlKey)) { event.preventDefault(); select(shown.map(({ file }) => file)); return; }
    const across = Math.max(1, tiles.findIndex((one) => one.offsetTop > tiles[0]!.offsetTop));
    const to = { ArrowRight: at + 1, ArrowLeft: at - 1, ArrowDown: at + across, ArrowUp: at - across, Home: 0, End: tiles.length - 1 }[event.key];
    if (to === undefined) return;
    event.preventDefault();
    const next = tiles[to];
    if (!next) return;
    if (choice) stop = next.dataset.file!; else pressed(next.dataset.file!, { shiftKey: event.shiftKey, metaKey: false, ctrlKey: false });
    draw();
    next.focus();
  };
  const grid = h('div', { class: 'library-grid', role: 'listbox', 'aria-label': 'Ảnh trong kho', 'aria-multiselectable': String(!choice), onkeydown: walk });

  // ---------------------------------------------------------------- what is on the side for those that are selected

  const picture = h('img', { alt: '', draggable: 'false' });
  const title = h('strong', { class: 'library-title' });
  const words = h('textarea', {
    class: 'field', id: 'library-words', rows: 3, maxlength: LETTERS.words, spellcheck: 'false', placeholder: 'Ví dụ: tóc dài, nữ, áo đỏ',
    oninput: () => { const [file] = selected; if (file) store.describeSample(style, file, words.value); },
  });
  const about = h('div', null, h('label', { class: 'label', for: 'library-words' }, 'Từ để tìm ảnh này'), words);
  const button = (label: string, onclick: () => void, look = '') => h('button', { type: 'button', class: `btn ${look}`.trim(), onclick }, label);
  const always = button(ALWAYS, () => {
    const [file] = selected;
    if (!file) return;
    if (styleWith(store.get(), style)?.refs.includes(file)) void attempt(store, () => store.removeRef(style, file)); else store.alwaysAlong(style, file);
  });
  const based = button('Dùng làm khuôn chung', () => {
    const [file] = selected;
    const { open } = store.get();
    if (file && open) store.useBase(baseOf(shelf(), open.board.id) === file ? null : file);
  });
  const remove = () => {
    const files = [...selected];
    if (!files.length || !writes()) return;
    // The keyboard goes on with the picture behind them.
    const next = shown.slice(shown.findIndex(({ file }) => file === files.at(-1)) + 1).find(({ file }) => !selected.has(file));
    store.removeSamples(style, files);
    select([]);
    stop = next?.file ?? null;
    draw();
    (grid.querySelector<HTMLElement>('[tabindex="0"]') ?? field).focus();
  };
  const away = button('Bỏ khỏi kho', () => remove());
  const hint = h('p', { class: 'muted small' }, `Bấm một ảnh để xem nó được tìm bằng từ nào. Giữ Shift hoặc ${isMac ? '⌘' : 'Ctrl'} để chọn nhiều ảnh.`);
  const chosen = h('div', { class: 'library-chosen' }, h('div', { class: 'library-look' }, picture), title, about, h('div', { class: 'library-does' }, always, based, away));
  const side = h('aside', { class: 'library-side', hidden: choice !== undefined, 'aria-label': 'Ảnh đang chọn' }, hint, chosen);

  // ---------------------------------------------------------------- the AI

  const askLabel = h('span');
  const ask = h('button', { type: 'button', class: 'btn small', onclick: ({ detail }: MouseEvent) => { if (detail < 2) looking.begin(style); } }, icon('spark'), askLabel);
  const lines = (): MenuLine[] => {
    const by = writerOf(store.get());
    return [
      ...(store.get().writers ?? []).map((one): MenuLine => ({ text: withWay(one), on: one.id === by, act: () => { if (one.id === 'chatgpt' || one.way) store.setView({ writer: one.id }); else looking.link(one.id); } })),
      ...(by === 'chatgpt' ? [] : ['-' as const, { text: `Cách nối ${WHO[by]}…`, act: () => looking.link(by) }]),
    ];
  };
  const more: HTMLButtonElement = iconButton('down', 'Chọn AI xem kho', () => menus.open(more, lines()), { class: 'btn small', 'aria-haspopup': 'menu' });
  const both = h('span', { class: 'prompt-ask' }, ask, more);
  const spin = h('span', { class: 'spin', 'aria-hidden': 'true' });
  const says = h('p', { class: 'small', 'aria-live': 'polite' });
  const again = h('button', { type: 'button', class: 'btn small', onclick: () => void attempt(store, () => store.stepTo('claude', 'open')) }, 'Mở lại Claude');
  const halt = h('button', { type: 'button', class: 'btn small', onclick: () => looking.stop() }, 'Dừng');
  const why = h('p', { class: 'bad-text small', role: 'alert' });
  const link = h('button', { type: 'button', class: 'btn small', onclick: () => { const { by } = looking.problem(style)!; if (by !== 'chatgpt') looking.link(by); } });
  const wrong = h('div', { class: 'library-wrong' }, why, link);
  const helper = h('div', { class: 'library-ai', role: 'group', 'aria-label': 'Nhờ AI xem kho' }, both, spin, says, again, halt, wrong);

  const whose = h('h3');
  const rules = h('textarea', { class: 'field', rows: 4, spellcheck: 'false', 'aria-label': 'Quy tắc vẽ được đề xuất' });
  const meaning = h('p', { class: 'small' });
  const instead = h('p', { class: 'small warn-text' }, 'Quy tắc đang có sẽ được thay.');
  const take = button('Dùng quy tắc này', () => {
    const text = rules.value.trim();
    if (!text) return;
    store.takeRules(style, text);
    looking.settle(style);
    field.focus();
  }, 'main');
  const offer = h('section', { class: 'library-offer', 'aria-label': 'Quy tắc vẽ được đề xuất' }, whose, rules, meaning, instead,
    h('div', { class: 'library-does' }, take, button('Bỏ qua', () => { looking.settle(style); field.focus(); })));
  /** The proposal that stands there. What a hand has changed in it stays until another one comes. */
  let offered: object | null = null;

  // ---------------------------------------------------------------- the window

  const add = (files: Parameters<typeof adder.add>[1]) => adder.add(style, files);
  const files = fileButtons('', add);
  const start = fileButtons('', add);
  const field = h('input', { class: 'field', type: 'text', role: 'searchbox', 'aria-label': 'Tìm trong kho', placeholder: 'Tìm theo tên, theo từ', autocomplete: 'off', spellcheck: 'false', oninput: () => { scroll.scrollTop = 0; draw(); } });
  const count = h('span', { class: 'muted small nowrap' });
  const none = h('div', { class: 'library-none' }, h('p', null, 'Kho chưa có ảnh nào. Thả cả thư mục ảnh của game vào đây.'),
    h('p', { class: 'muted' }, 'Tờ ghép nhiều món thì cắt rời từng món trước, vì trên tờ đó AI chỉ thấy các món rất nhỏ.'), h('div', { class: 'library-does' }, start.all));
  const nothing = h('p', { class: 'muted small library-nothing' }, 'Không có ảnh nào khớp. Thử từ khác, hoặc xoá chữ đang tìm để thấy tất cả.');
  const scroll = h('div', { class: 'library-scroll' }, offer, none, nothing, grid);

  const adding = h('span', { class: 'small' });
  const busy = h('div', { class: 'library-busy' }, h('span', { class: 'spin', 'aria-hidden': 'true' }), adding, h('button', { type: 'button', class: 'btn small', onclick: () => adder.stop() }, 'Dừng'));
  // Notices of the page lie under this window: the last ones stand here.
  const told = h('div', { class: 'library-told', 'aria-live': 'polite' });
  const telling = ({ id, kind, text, undoes }: Notice): Part<Notice> => ({
    el: h('div', null, h('p', { class: `small${kind === 'error' ? ' bad-text' : kind === 'done' ? ' ok-text' : ''}` }, text),
      undoes && h('button', { type: 'button', class: 'btn small', onclick: () => store.undo(true) }, 'Hoàn tác'),
      kind === 'error' && iconButton('close', 'Đóng thông báo', () => store.dismiss(id))),
    update() {},
  });
  const foot = h('footer', { class: 'library-foot' }, busy, told, h('button', { type: 'button', class: 'btn big main', onclick: () => dialog.close() }, 'Xong'));
  const name = h('h2', { class: 'title cut', id: 'library-title' });

  const closed = () => {
    looking.watched = false;
    menus.close();
    deaf();
    dialog.remove();
    if (document.activeElement === document.body) desk.canvas.focus();
  };
  const outside = (event: Event) => { if (event.target === dialog) { event.preventDefault(); dialog.close(); } };
  const dialog: HTMLDialogElement = h('dialog', { class: `library${choice ? ' choosing' : ''}`, 'aria-labelledby': 'library-title', onclose: closed, onpointerdown: outside },
    cardHead(h('div', { class: 'library-head' }, name, count), () => dialog.close()),
    h('p', { class: 'library-intro small', hidden: choice !== undefined }, INTRO),
    h('div', { class: 'library-tools' }, field, ...(choice ? [] : [...files.all, ...files.inputs])), helper,
    h('div', { class: 'library-body' }, scroll, side), foot, place);

  function drawAi(state: AppState, now: Shelf): void {
    const { project } = state;
    const job = looking.job();
    const mine = job?.style === style ? job : null;
    const problem = looking.problem(style);
    helper.hidden = choice !== undefined || !project?.writes || (!now.library?.pictures.length && !mine);
    if (helper.hidden) return;
    const by = writerOf(state);
    const left = leftIn(now);
    both.hidden = mine !== null;
    setText(askLabel, left.isAll ? `Nhờ ${WHO[by]} đề xuất lại quy tắc` : left.wantsRules ? `Nhờ ${WHO[by]} xem kho` : `Nhờ ${WHO[by]} xem ${left.count} ảnh mới`);
    ask.disabled = !project!.writer || job !== null || !left.rounds.length;
    more.disabled = !project!.writer;
    spin.hidden = halt.hidden = mine === null;
    again.hidden = !mine?.app;
    says.classList.toggle('muted', !['away', 'sent'].includes(mine?.app ?? ''));
    setText(says, mine ? looks(mine) : left.rounds.length ? sends(by, left, Boolean(styleWith(state, style)?.rules.trim()), isInApp(desk, by)) : '');
    wrong.hidden = !problem || mine !== null;
    setText(why, problem?.text ?? '');
    link.hidden = !problem?.isOfLink;
    setText(link, problem ? `Cách nối ${WHO[problem.by]}…` : '');
  }

  function drawOffer(state: AppState): void {
    const proposal = choice ? null : looking.proposal(style);
    offer.hidden = !proposal;
    if (!proposal) { offered = null; return; }
    if (offered !== proposal) { offered = proposal; rules.value = proposal.rules; scroll.scrollTop = 0; }
    setText(whose, `${WHO[proposal.by]} đề xuất quy tắc vẽ`);
    setText(meaning, `Nghĩa là: ${proposal.meaning}`);
    meaning.hidden = !proposal.meaning;
    instead.hidden = !styleWith(state, style)?.rules.trim();
    take.disabled = rules.readOnly = !state.project?.writer;
  }

  function drawSide(state: AppState, now: Shelf, base: string | null): void {
    const mine = now.library?.pictures.filter(({ file }) => selected.has(file)) ?? [];
    const [one] = mine;
    const canWrite = state.project?.writer === true;
    side.classList.toggle('empty', !one);
    hint.hidden = Boolean(one);
    chosen.hidden = !one;
    if (!one) return;
    const isOne = mine.length === 1;
    const src = store.api.refUrl(style, one.file);
    if (picture.getAttribute('src') !== src) words.value = one.words;
    showRef(picture, src, now.lost.includes(one.file));
    picture.parentElement!.hidden = about.hidden = always.hidden = based.hidden = !isOne;
    setText(title, isOne ? calledIn(one) : `${mine.length} ảnh đang chọn`);
    // The same picture may have got other words from an AI.
    if (isOne) setValue(words, one.words);
    words.readOnly = !canWrite;
    const refs = styleWith(state, style)?.refs ?? [];
    const isAlways = refs.includes(one.file);
    always.setAttribute('aria-pressed', String(isAlways));
    always.disabled = !canWrite || (!isAlways && refs.length >= MAX_REFS);
    always.title = !isAlways && refs.length >= MAX_REFS ? REFS_FULL : '';
    setText(based, base === one.file ? 'Tắt khuôn chung' : 'Dùng làm khuôn chung');
    based.title = KEEPS;
    based.disabled = !canWrite || (now.lost.includes(one.file) && base !== one.file);
    away.disabled = !canWrite;
    setText(away, isOne ? 'Bỏ khỏi kho' : `Bỏ ${mine.length} ảnh khỏi kho`);
  }

  function draw(): void {
    const state = store.get();
    const { project, open, notices, working } = state;
    const mine = styleWith(state, style);
    // The board has another style by now, or this one is gone: the base of what would it be.
    if (!project || !mine || (open && open.board.styleId !== style)) { dialog.close(); return; }
    const now = shelf(state);
    const all = byName(now.library?.pictures ?? []).filter(({ file }) => !choice?.except.includes(file));
    const search = fold(field.value).split(/\s+/).filter(Boolean);
    shown = all.filter((one) => { const text = fold(`${one.name} ${one.words}`); return search.every((word) => text.includes(word)); });
    for (const file of selected) if (!all.some((one) => one.file === file)) selected.delete(file);
    const base = open ? baseOf(now, open.board.id) : null;
    const stops = [stop, [...selected].at(-1)].find((file) => shown.some((one) => one.file === file)) ?? shown[0]?.file;
    setText(name, choice?.title ?? `Kho ảnh mẫu của bộ “${mine.name}”`);
    setText(count, all.length ? (search.length ? `${shown.length}/${all.length} ảnh` : `${all.length} ảnh`) : '');
    keyed(grid, shown.map((one): Tile => {
      const isLost = now.lost.includes(one.file);
      return { one, isLost, isStop: one.file === stops, badges: [mine.refs.includes(one.file) && ALWAYS, base === one.file && BASE, isLost && LOST].filter((badge) => badge !== false) };
    }), ({ one }) => one.file, tileOf);
    none.hidden = all.length > 0;
    nothing.hidden = !all.length || shown.length > 0;
    for (const one of [...files.all, ...start.all]) one.disabled = !project.writer;
    drawAi(state, now);
    drawOffer(state);
    drawSide(state, now, base);
    busy.hidden = !adder.isAt();
    setText(adding, working ?? 'Đang thêm ảnh vào kho');
    const last = notices.filter(({ id }) => id > first).slice(-TOLD);
    told.hidden = !last.length;
    keyed(told, last, ({ id }) => String(id), telling);
    // In a low window not all of them fit.
    if ((last.at(-1)?.id ?? 0) > newest) { newest = last.at(-1)!.id; told.scrollTop = told.scrollHeight; }
    foot.hidden = choice !== undefined;
  }

  // Every part of the window that is passed says enter and leave: the pointer is gone when as many were left as entered.
  let inside = 0;
  const mark = (by: number) => { inside = by ? Math.max(0, inside + by) : 0; dialog.classList.toggle('dropping', inside > 0); };
  const drag = (kind: 'dragenter' | 'dragleave' | 'dragover' | 'drop', act: (data: DataTransfer) => void) =>
    dialog.addEventListener(kind, (event) => { if (choice || !writes() || !event.dataTransfer?.types.includes('Files')) return; event.preventDefault(); event.stopPropagation(); act(event.dataTransfer); });
  drag('dragenter', () => mark(1));
  drag('dragleave', () => mark(-1));
  drag('dragover', (data) => { data.dropEffect = 'copy'; });
  drag('drop', (data) => { mark(0); void filesIn(data).then(add); });

  root.append(dialog);
  const deaf = store.subscribe(draw);
  looking.watched = !choice;
  dialog.showModal();
  draw();
  field.focus();
  if (!choice && store.get().project?.writes) store.lookAtWriters().catch(() => undefined);
}
