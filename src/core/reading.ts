/** What a person seems to mean with the words they type: something new or a change, and whether a path or a link stands among them, which no AI can open. */

/** "Vẽ cho nhân vật một cái mũ" is about somebody who is there. */
const ORDER = /^\s*(?:(?:hãy|giúp|cho|giờ|bây giờ|(?:tôi|mình|em|tớ)\s+(?:muốn|cần))\s+)*(?:tạo|vẽ|làm|thiết kế|gen|generate|create|draw|make|design)(?:\s+(?:ra|thêm|giúp|cho|tôi|mình|em|tớ|t|me))*\s+(?:(?:một|1|an?|another)\s+(?:new\s+)?|(?<!cho\s+)(?=(?:nhân vật|vật phẩm|character|item)(?!\p{L})))/iu;
/** Without such a word only a whole somebody or an item is something new: "thêm một cái nơ" is a bow for the one who is there. */
const WANTED = /^\s*(?:(?:giờ|bây giờ)\s+)?(?:(?:tôi|mình|em|tớ)\s+(?:muốn|cần)(?:\s+(?:thêm|có))?|thêm)\s+(?:một|1)\s+(?=(?:nhân vật|vật phẩm)(?!\p{L}))/iu;
const NEWLY = /^\s*(?:một\s+)?(?:món|nhân vật|vật phẩm|item|character)\s+(?:mới|khác)(?!\p{L})/iu;
/** "Tạo một bản khác" is another version, "vẽ một lần nữa" and "tạo một tư thế khác" as well, and "một chút bóng" is no thing. */
const SAME = /^(?:phiên bản|bản|version|variant|biến thể|lần|chút|ít|vài|bit|one\s*$|(?:ảnh|hình|tấm|kiểu|màu|góc|tư thế|dáng)\s+(?:[\p{L}]+\s+)?khác)(?!\p{L})/iu;
/** Words that speak of what is there already, or say how something differs from it. */
const THERE = /(?<!\p{L})(?:giữ nguyên|ảnh này|món này|nhân vật này|như cũ|hơn|cho nó|version|to it|on it|on top)(?!\p{L})/iu;
/** Words that put a thing onto it. A somebody has a sword in the hand and a scarf around the neck of their own, an animal may still sit down on a shoulder. */
const ONTO = /(?<!\p{L})(?:lên|vào|trên đầu|trên tay)(?!\p{L})/iu;
const AROUND = /(?<!\p{L})quanh(?!\p{L})/iu;
const SOMEBODY = /^\s*(?:nhân vật|vật phẩm|cô gái|cô bé|chàng trai|cậu bé|em bé|người|ông|bà|hiệp sĩ|chiến binh|phù thu[ỷỹ]|phù th[ủũ]y|pháp sư|công chúa|hoàng tử|nhà vua|nữ hoàng)(?!\p{L})/iu;
const ANIMAL = /^\s*con(?!\p{L})/iu;
const CHANGE = /^\s*(?:hãy\s+)?(?:đổi|sửa|bỏ|xoá|xóa|chỉnh|giữ|thay|tô lại|to hơn|nhỏ hơn|change|remove|keep|replace)(?!\p{L})/iu;

/** Without the order in front of it: "tạo một nhân vật nam" is a "nhân vật nam". The very text when there is none, or nothing would be left. */
export function unordered(text: string): string {
  const whole = text.normalize('NFC');
  const [order] = ORDER.exec(whole) ?? WANTED.exec(whole) ?? [];
  return (order && whole.slice(order.length).trim()) || text;
}
export function beginsNew(text: string): boolean {
  const whole = text.normalize('NFC');
  const [order] = ORDER.exec(whole) ?? WANTED.exec(whole) ?? [];
  const rest = order === undefined ? '' : whole.slice(order.length);
  const isPart = !SOMEBODY.test(rest) && (ONTO.test(rest) || (!ANIMAL.test(rest) && AROUND.test(rest)));
  return NEWLY.test(whole) || (rest.trim() !== '' && !SAME.test(rest) && !THERE.test(rest) && !isPart);
}
export const beginsChange = (text: string): boolean => CHANGE.test(text.normalize('NFC'));

// None of these takes < or >: no name of a file has them, and the marks of a sentence stand in them.
const LINK = /(?:https?|ftp|file):\/\/[^\s"'”’<>]+|(?<![\p{L}\p{N}@.])www\.[^\s"'”’<>]+|(?<![\p{L}\p{N}@.])(?:drive|docs)\.google\.com\/[^\s"'”’<>]+/giu;
/** Windows with a letter or a share, also with blanks in a folder as long as a \ follows, or in quotes as "Copy as path" and the Finder give it. macOS from the home folder or a disk. */
const PATH = /["“'](?:[A-Za-z]:[\\/]|\\\\|~\/|\/(?:Users|Volumes|home)\/)[^"“”'<>\n]*["”']|(?<![\p{L}\p{N}])[A-Za-z]:(?:\\|\/(?=[\p{L}\p{N}_.]{2,}))[^\s<>]*(?:[^\S\n]+[^\s\\<>]*\\[^\s<>]*)*|\\\\[\p{L}\p{N}_.$-]+\\[^\s<>]*(?:[^\S\n]+[^\s\\<>]*\\[^\s<>]*)*|(?<![\p{L}\p{N}\/])(?:~\/|\/(?:Users|Volumes|home)\/)[^\s<>]+/giu;
/**
 * The last folder of a path may have blanks in its name, and nobody can see where it ends: "D:\Game\Nhan vat". So a line that is a path and up to three words behind it is
 * only that path, whatever signs stand in front of it. A picture that is named behind it is none of its words.
 */
const ALONE = /^[^\p{L}\p{N}\n"“”'<>@~\\/]*(?:[A-Za-z]:(?:\\|\/(?=[\p{L}\p{N}_.]{2,}))|\\\\|~\/|\/(?:Users|Volumes|home)\/)[^\n,;"“”<>]*[\\/][^\s\\/,;"“”<>]*(?:[^\S\n]+(?!@\[)[^\s\\/,;"“”<>]+){0,3}[^\S\n]*$/gimu;
/** The same right below the disk or the home folder. */
const NEAR = /^[^\p{L}\p{N}\n"“”'<>@~\\/]*(?:[A-Za-z]:(?:\\|\/(?=[\p{L}\p{N}_.]{2,}))|~\/)[^\s\\/,;"“”<>]*(?:[^\S\n]+(?!@\[)[^\s\\/,;"“”<>]+){0,3}[^\S\n]*$/gimu;
/** Each sign it may begin with is looked for behind it as well, or a long row of them would be gone through again from every one. */
const FILE = /(?<![\p{L}\p{N}_()\-./])[\p{L}\p{N}_()\-./]*[\p{L}\p{N}_)]\.(?:png|jpe?g|webp|gif|psd|tga|svg|zip|rar|pdf|fbx|blend)(?![\p{L}\p{N}])/iu;

export interface Place { kind: 'link' | 'path' | 'file'; text: string }
/** The first link in the text, else the first path, else the first name of a file. */
export function placeIn(text: string): Place | null {
  const whole = text.normalize('NFC');
  const first = (...ways: RegExp[]) => { for (const way of ways) for (const [found] of whole.matchAll(way)) return found.trim(); return null; };
  const [link, path] = [first(LINK), first(ALONE, NEAR, PATH)];
  if (link) return { kind: 'link', text: link };
  if (path) return { kind: 'path', text: path };
  const [file] = FILE.exec(whole) ?? [];
  return file ? { kind: 'file', text: file } : null;
}
/** A bracket that was opened before it stays closed. */
const gone = (found: string): string => ` ${/^[^(]*(\)[.,;:]*)$/.exec(found)?.[1] ?? ''}`;
/**
 * Without links and paths: a blank stands for each, and brackets with nothing left in them go as well. A mere file name stays, it may be a word of the sentence. Every other letter
 * stays as it is.
 */
export function withoutPlaces(text: string): string {
  const left = [ALONE, NEAR, LINK, PATH].reduce((rest, way) => rest.replace(way, gone), text);
  return left === text ? text : left.replace(/\(\s*\)/g, ' ').replace(/^\s+[.,;:]+/, ' ');
}
