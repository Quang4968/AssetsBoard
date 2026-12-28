/** How the skills and notes of this machine are put in order, searched and spoken of, see panels/lore.ts. */
import { LONGEST, MOST } from '../../core/lore.ts';
import { fold, listed } from '../../core/text.ts';
import { alike } from '../../core/words.ts';
import type { Id, Lore } from '../../shared/types.ts';

const WHOSE: Record<Lore['from'], string> = { claude: 'của Claude', chatgpt: 'của ChatGPT', gemini: 'của Gemini', shared: 'dùng chung', own: 'bạn thêm' };

/** `isMixed`: of several programs, so that each line says whose it is. */
export interface Group { id: string; title: string; isMixed: boolean; all: Lore[] }
/** ChatGPT before the others: it brings what OpenAI says about the words of a picture, and nobody shall have to look for that below a hundred skills for programmers. */
const GROUPS: [id: string, title: string, isMixed?: true][] = [
  ['before', 'Bạn đã chọn từ trước', true], ['here', 'Của project này', true], ['chatgpt', 'ChatGPT'],
  ['claude', 'Claude'], ['gemini', 'Gemini'], ['shared', 'Dùng chung cho mọi AI'], ['own', 'Bạn thêm vào'],
];

/** Words of whoever speaks of pictures. Accents count: "về" is in every other sentence. */
const PICTURES = /(?<![\p{L}\p{N}])(?:vẽ|ảnh|tranh|màu|nét|hoạ sĩ|minh hoạ|art|artists?|artwork|sprites?|icons?|illustrat\w+|images?|imagegen|pictures?|photos?|draw(?:n|ings?)?|paint(?:ings?)?|visuals?|colou?rs?|palettes?|sketch\w*|logos?)(?![\p{L}\p{N}])/iu;
export const isOfPictures = ({ name, about }: Pick<Lore, 'name' | 'about'>): boolean => PICTURES.test(`${name} ${about}`.normalize('NFC'));

/** `before`: what was chosen when the window opened. In each group those that speak of pictures come first: most of the others are for writing programs. */
export function groupsOf(all: Lore[], before: ReadonlySet<Id>): Group[] {
  const groupOf = ({ id, isHere, from }: Lore) => (before.has(id) ? 'before' : isHere ? 'here' : from);
  const sorted = all.map((one) => ({ one, late: isOfPictures(one) ? 0 : 1 })).sort((a, b) => a.late - b.late || a.one.name.localeCompare(b.one.name, 'vi')).map(({ one }) => one);
  return GROUPS.map(([id, title, isMixed = false]) => ({ id, title, isMixed, all: sorted.filter((one) => groupOf(one) === id) })).filter((group) => group.all.length > 0);
}

/** Every word with a blank before it. */
const spread = (text: string): string => ` ${text.replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')}`;
const known = new WeakMap<Lore, { plain: string; exact: string; name: string }>();
function textsOf(one: Lore) {
  let texts = known.get(one);
  if (!texts) {
    const text = spread(`${one.name} ${one.about} ${one.of ?? ''}`);
    known.set(one, (texts = { plain: fold(text), exact: alike(text), name: fold(one.name) }));
  }
  return texts;
}
/** All words have to be there, each at the beginning of one, or anywhere in the name. Typed without marks they are found with any, typed with marks only with those. */
export function finder(search: string): (one: Lore) => boolean {
  const words = spread(search).split(' ').filter(Boolean).map((word) => ({ plain: fold(word), exact: fold(word) === word.toLowerCase() ? null : alike(word) }));
  return (one) => {
    const { plain, exact, name } = textsOf(one);
    return words.every((word) => (word.exact ? exact.includes(` ${word.exact}`) : plain.includes(` ${word.plain}`) || name.includes(word.plain)));
  };
}

const letters = (n: number): string => (n < 1000 ? n : Math.round(n / 100) * 100).toLocaleString('vi');
const kindOf = ({ kind }: Lore): string => (kind === 'skill' ? 'Skill' : 'Ghi nhớ');
/** The quiet line: "Skill của Claude · plugin office · 1.200 ký tự". */
export function detailsOf(one: Lore, isMixed: boolean): string {
  const { from, of, isHere, size, isCut } = one;
  return [
    `${kindOf(one)}${isMixed ? ` ${WHOSE[from]}` : ''}`, of && (one.kind === 'skill' ? `plugin ${of}` : !isHere && `project ${of}`), isCut ? `chỉ gửi ${letters(size)} ký tự đầu` : `${letters(size)} ký tự`,
  ].filter(Boolean).join(' · ');
}

/** What goes along of these, in this order, just as the server counts it. */
export function sumOf(chosen: Lore[]): { letters: number; part: Lore | null; out: Lore[] } {
  let left = MOST;
  let part: Lore | null = null;
  const out: Lore[] = [];
  for (const one of chosen) {
    const size = Math.min(one.size, LONGEST);
    if (left <= 0) { out.push(one); continue; }
    if (size > left) part = one;
    left = Math.max(0, left - size);
  }
  return { letters: MOST - left, part, out };
}
/** `more`: what will not go along although it is marked. */
export function saySum(chosen: Lore[]): { text: string; more: string } {
  if (!chosen.length) return { text: 'Chưa kèm mục nào.', more: '' };
  const { letters: all, part, out } = sumOf(chosen);
  const named = (these: Lore[]) => listed(these.map(({ name }) => `“${name}”`), 'mục khác', 3);
  const lost = [part && `“${part.name}” chỉ đi phần đầu`, out.length > 0 && `${named(out)} không đi kèm`].filter(Boolean).join(', ');
  return {
    text: `Đang kèm ${chosen.length - out.length} mục, khoảng ${letters(all)} ký tự.`,
    more: lost && `Mỗi lần chỉ gửi được khoảng ${letters(MOST)} ký tự: ${lost}. Bỏ dấu ở mục ít cần hơn.`,
  };
}
