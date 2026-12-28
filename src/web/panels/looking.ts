/**
 * Has an AI look at the library of a style, sheet after sheet. It belongs to the page and not to the window: that one can be closed meanwhile. The words of each sheet are
 * kept at once. The rules it proposes lie here until the person takes them or leaves them, or the page is loaded anew.
 */
import { ON_SHEET, roundsOf } from '../../core/librarylook.ts';
import { shelfIn, type Shelf } from '../../core/library.ts';
import type { Id, Keyed, Proposal, Terms, Writer } from '../../shared/types.ts';
import { ApiError, isUnlinked, NeverMind } from '../app/api.ts';
import type { Desk } from '../app/desk.ts';
import { sentence } from '../app/state.ts';
import { writerOf } from '../app/way.ts';
import { linkTo } from './link.ts';
import { ABOUT } from './linkwords.ts';
import { followInApp, type InApp } from './promptapp.ts';
import { WHO } from './promptwords.ts';
import { termsFor, wayOf } from './promptwriting.ts';

type By = Writer['id'];
/** `done` of `all` pictures. `app`: see InApp, null when nobody has to do anything in the Claude app for it. */
export interface Look { style: Id; by: By; done: number; all: number; app: InApp | null }
export interface Trouble { style: Id; by: By; text: string; isOfLink: boolean }
export interface Looking {
  begin(style: Id): void;
  stop(): void;
  job(): Readonly<Look> | null;
  problem(style: Id): Trouble | null;
  proposal(style: Id): (Proposal & { by: By }) | null;
  /** Taken, or not wanted. */
  settle(style: Id): void;
  /** The window that connects this AI. */
  link(by: Keyed): void;
  /** Whether the person sees by themselves how it goes: then nobody has to tell them. */
  watched: boolean;
}

/** What is still to do in a library, in words. `isAll`: every picture has some already, and only the rules are asked for once more. */
export interface Left { count: number; rounds: string[][]; wantsRules: boolean; isAll: boolean }
export function leftIn({ library, lost }: Shelf): Left {
  const there = library?.pictures.filter(({ file }) => !lost.includes(file)) ?? [];
  const count = there.filter(({ words }) => !words.trim()).length;
  const isAll = count === 0;
  // Whoever adds a few pictures has rules by then.
  const wantsRules = isAll || count === there.length;
  return { count, rounds: library ? roundsOf(library, lost, wantsRules) : [], wantsRules, isAll };
}

/** What it is doing, or what it waits for. `what`: what it looks at, where that does not stand beside it. */
export function looks({ by, app, done, all }: Look, what = ''): string {
  if (app === 'away') return 'Vào app Claude, thấy câu gõ sẵn ở đó thì bấm gửi.';
  if (app === 'sent') return done ? `Đã xem ${done}/${all} ảnh. Bấm gửi câu mới trong app Claude để xem tiếp.` : 'Bấm gửi câu có sẵn trong app Claude.';
  const says = `${WHO[by]} đang xem${what && ` ${what}`}, ${done}/${all} ảnh`;
  return app === 'late' ? `${says}. Lâu quá thì xem app Claude, có thể nó đang hỏi bạn.` : `${says}${what && '.'}`;
}
/** Before it begins: what goes to whom, and how often. */
export function sends(by: By, { rounds, wantsRules }: Left, hasRules: boolean, isInApp: boolean): string {
  const maker = by === 'chatgpt' ? 'OpenAI' : ABOUT[by].maker;
  const times = rounds.length;
  const what = `Gửi ảnh thu nhỏ${wantsRules && hasRules ? ', tên file của kho và quy tắc đang có' : ' và tên file của kho'}`;
  const often = times > 1 ? `, mỗi lượt ${ON_SHEET} ảnh, ${times} lượt` : '';
  const hands = isInApp && times > 1 ? ` Có ${times} lượt nên bạn phải bấm gửi ${times} lần trong app Claude.${wantsRules ? ' Làm lượt đầu là đã có quy tắc vẽ, dừng ở đó cũng được.' : ''}` : '';
  return `${what} tới ${maker}${often}.${hands}`;
}
export const isInApp = (desk: Desk, by: By): boolean => by === 'claude' && wayOf(desk.store.get(), 'claude') === 'here';

const all = new WeakMap<Desk, Looking>();
export function lookingOf(desk: Desk): Looking {
  const known = all.get(desk);
  if (known) return known;
  const { store } = desk;
  let job: (Look & { stop: AbortController }) | null = null;
  const troubles = new Map<Id, Trouble>();
  const proposals = new Map<Id, Proposal & { by: By }>();
  /** The card and the window draw again. */
  const changed = () => store.setView({});
  const shelf = (style: Id) => { const { project } = store.get(); return project ? shelfIn(project, style) : { library: null, lost: [] }; };

  async function look(mine: NonNullable<typeof job>): Promise<void> {
    const { signal } = mine.stop;
    const terms: Terms | null = await termsFor(desk, mine.by);
    signal.throwIfAborted();
    const { rounds, wantsRules } = leftIn(shelf(mine.style));
    mine.all = rounds.flat().length;
    for (const [n, round] of rounds.entries()) {
      const isFirst = wantsRules && n === 0;
      // Somebody may have taken some off meanwhile, or written the words themselves.
      const { library } = shelf(mine.style);
      const files = round.filter((file) => library?.pictures.some((one) => one.file === file && (isFirst || !one.words.trim())));
      changed();
      if (files.length) {
        const rest = isInApp(desk, mine.by) ? followInApp(store, (now) => { mine.app = now; changed(); }) : null;
        try {
          const came = await store.lookAtLibrary(mine.style, mine.by, files, isFirst, terms, signal);
          if (came) proposals.set(mine.style, { ...came, by: mine.by });
        } finally { rest?.(); mine.app = null; }
      }
      signal.throwIfAborted();
      mine.done += round.length;
    }
  }

  async function begin(style: Id): Promise<void> {
    if (job) return;
    const mine = job = { style, by: writerOf(store.get()), done: 0, all: 0, app: null, stop: new AbortController() };
    troubles.delete(style);
    const before = proposals.get(style);
    changed();
    let failed: unknown = null;
    try { await look(mine); } catch (error) { failed = error; }
    if (job !== mine) return;
    job = null;
    const who = WHO[mine.by];
    if (failed && !(failed instanceof NeverMind)) {
      const why = sentence(failed);
      const text = mine.done ? `Mới xem được ${mine.done}/${mine.all} ảnh. ${why}` : why;
      troubles.set(style, { style, by: mine.by, text, isOfLink: mine.by !== 'chatgpt' && isUnlinked(failed as ApiError) });
      if (!looking.watched) store.notify('error', text);
    } else if (!failed && !looking.watched) {
      store.notify('done', `${who} đã xem xong kho ảnh mẫu.${proposals.get(style) !== before ? ' Mở kho để xem quy tắc nó đề xuất.' : ''}`);
    }
    changed();
  }

  const looking: Looking = {
    watched: false,
    begin(style) { void begin(style); },
    stop() { job?.stop.abort(new NeverMind()); job = null; changed(); },
    job: () => job, problem: (style) => troubles.get(style) ?? null, proposal: (style) => proposals.get(style) ?? null,
    settle(style) { proposals.delete(style); changed(); },
    link(by) { void linkTo(desk, by).then((isLinked) => { if (isLinked) { for (const [style, one] of troubles) if (one.isOfLink) troubles.delete(style); changed(); } }); },
  };
  all.set(desk, looking);
  return looking;
}
