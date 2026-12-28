/** What the window that connects Gemini and Claude says, see link.ts. */
import type { Keyed, Local, LocalStep, Writer } from '../../shared/types.ts';
import { WHO } from './promptwords.ts';
import { moment } from './words.ts';

/** look: sees once more how it is. use: the one on this machine writes from now on. */
export type Do = LocalStep | 'look' | 'use';
export type Fact = [what: string, words: string];
/** One thing at a time. `facts`: what a person reads before they press. `again`: what else to do when nothing has come of that. `isBusy`: it goes on by itself, or somewhere else. */
export interface Step { title: string; text: string; button?: [text: string, act: Do]; facts?: Fact[]; again?: string; isBusy?: boolean }

/** `intro`: how it writes without a key. `facts`: all there is to know before it writes. */
interface About { maker: string; intro: string; facts: Fact[] }
/** All that goes along with a question, see jobFor in core/writing.ts, or with a look at a library, see librarylook.ts. */
export const SENT = 'Mô tả, tên board và món, quy tắc và ảnh mẫu của bộ phong cách, ảnh đang chọn, ảnh trong kho kèm tên file, khuôn chung, skill và ghi nhớ bạn chọn dùng kèm';
const SECRET = 'Điều cần giữ kín thì đừng gửi.';
/** Whoever would rather not has to hear it before they fetch anything or sign in, and not only in the end. */
const RISK: Fact = ['Nên biết', 'Gần đây vài người dùng cách tương tự báo bị Google chặn Antigravity mà không rõ lý do. Muốn chắc thì dùng khoá.'];
export const ABOUT: Record<Keyed, About> = {
  gemini: {
    maker: 'Google', intro: 'Gemini viết bằng tài khoản Google của bạn, không cần khoá.',
    facts: [
      ['Tiền', 'Không phải trả thêm, gói miễn phí cũng được. Mỗi lần viết trừ vào lượt của tài khoản Google bạn đăng nhập. Nếu bạn đã bật AI credits trong Antigravity thì hết lượt là trừ vào credits.'],
      ['Gửi đi', `${SENT} được gửi tới Google. Với tài khoản cá nhân, Google có thể dùng chúng để cải thiện sản phẩm và có thể có người đọc, trừ khi bạn đã tắt việc đó trong cài đặt của Antigravity. ${SECRET}`],
      RISK,
    ],
  },
  claude: {
    maker: 'Anthropic', intro: 'Claude viết trong app Claude bằng tài khoản của bạn, không cần khoá.',
    facts: [
      ['Tiền', 'Không phải trả thêm, gói miễn phí cũng được. Mỗi lần viết trừ vào lượt của gói Claude bạn đang dùng. Nếu bạn đã bật usage credits trong Claude thì hết lượt là trừ vào credits.'],
      ['Gửi đi', `${SENT} được gửi tới Anthropic, hãng làm ra Claude. Với tài khoản cá nhân, họ có thể dùng chúng để cải thiện sản phẩm và có thể có người đọc, trừ khi bạn đã tắt việc đó trong cài đặt của Claude. ${SECRET}`],
    ],
  },
};

const SIZE = 'khoảng 110 MB trên Mac, 330 MB trên Windows';
const RED = 'Khung đỏ ở đó là lời nhắc Claude hiện với mọi thứ cài từ file.';
/** Windows cannot always hand the file to the app. The second time the page for it opens there, and the folder with the file. No line breaks in its name. */
const BY_HAND = 'Không thấy gì thì bấm nút này lần nữa. Nếu có thư mục với file “Asset\u2011Board” hiện ra thì kéo file đó vào trang Extensions của app Claude.';

/** Gemini answers through a program of Google that the server fetches and starts by itself. */
function forGemini({ state }: Local): Step | null {
  switch (state) {
    case 'missing': return {
      title: 'Cần tải Gemini về máy này', button: ['Tải về từ Google', 'get'], facts: [RISK],
      text: `Gemini chạy bằng Antigravity CLI, một chương trình của Google (${SIZE}). Asset Board cất nó trong thư mục riêng và tự mở khi cần, bạn không phải gõ lệnh nào.`,
    };
    // Also when it does not start, and then the server says so beside it.
    case 'old': return { title: 'Cần tải bản Gemini mới', text: `Bản trên máy này đã cũ hoặc không chạy được. Tải bản mới là dùng tiếp được (${SIZE}).`, button: ['Tải bản mới', 'get'] };
    case 'out': return {
      title: 'Gemini chưa đăng nhập', button: ['Đăng nhập Google', 'signIn'], facts: [RISK],
      text: 'Bấm nút dưới, trình duyệt mở trang đăng nhập của Google. Tài khoản công ty chỉ dùng được khi công ty đã bật Antigravity. Xong thì quay lại đây.',
    };
    case 'signing': return { title: 'Đang chờ bạn đăng nhập', text: 'Đăng nhập ở trang vừa mở trong trình duyệt. Xong thì quay lại đây.', button: ['Mở lại trang đăng nhập', 'signIn'], isBusy: true };
    case 'ready': return { title: 'Gemini đã sẵn sàng', text: 'Bấm nút nhờ viết là Gemini viết ngay trong khung mô tả.', button: ['Dùng Gemini này', 'use'], facts: ABOUT.gemini.facts };
    default: return null;
  }
}

/** Claude answers in its own app, where the person sends each question and says yes to the connector once. */
function forClaude({ state }: Local): Step | null {
  switch (state) {
    case 'missing': return { title: 'Cần app Claude', text: 'Tải app Claude về, mở lên và đăng nhập, gói miễn phí cũng được. Xong thì quay lại đây, Asset Board tự nhận ra.', button: ['Tải app Claude', 'get'] };
    case 'apart': return {
      title: 'App Claude chưa nối với Asset Board', button: ['Thêm vào app Claude', 'join'], again: BY_HAND,
      text: `Chỉ làm một lần: bấm nút dưới, app Claude mở trang giới thiệu “Asset Board”. Bấm “Install” ở đó, rồi bấm “Install” lần nữa ở hộp hỏi lại. ${RED}`,
    };
    // It is the connector that is too old. The app brings itself up to date.
    case 'old': return {
      title: 'Phần nối trong app Claude đã cũ', button: ['Cập nhật phần nối', 'join'], again: BY_HAND,
      text: `Bấm nút dưới, rồi bấm “Update” trong app Claude, và bấm lần nữa ở hộp hỏi lại. ${RED}`,
    };
    case 'asleep': return { title: 'App Claude đang đóng', text: 'Mở app Claude lên là dùng được.', button: ['Mở app Claude', 'open'], again: 'Chờ app Claude mở xong. Claude đòi đăng nhập thì đăng nhập.' };
    case 'out': return { title: 'App Claude chưa đăng nhập', text: 'Mở app Claude, đăng nhập, rồi quay lại đây.', button: ['Mở app Claude', 'open'] };
    case 'ready': return {
      title: 'Claude đã sẵn sàng', button: ['Dùng Claude này', 'use'], facts: ABOUT.claude.facts,
      text: 'Mỗi lần nhờ, app Claude mở ra với một câu gõ sẵn. Bạn bấm gửi, Claude viết xong là mô tả tự về Asset Board. Claude hỏi cho phép thì chọn “Always allow”.',
    };
    default: return null;
  }
}

/** `way`: how this AI is asked by now. */
export function stepFor(id: Keyed, local: Local | undefined, way: Writer['way']): Step {
  const own = local && { gemini: forGemini, claude: forClaude }[id](local);
  if (own) return way === 'here' && local.state === 'ready' ? { ...own, title: `Đang dùng ${WHO[id]} trên máy này`, button: ['Xong', 'use'] } : own;
  const back = local?.back ? `Có lại lúc ${moment(local.back)}. ` : '';
  switch (local?.state) {
    case 'getting': return { title: `Đang tải ${WHO[id]} về`, text: 'Đóng cửa sổ này thì việc tải vẫn tiếp tục.', isBusy: true };
    case 'offline': return { title: `Chưa nối được với ${ABOUT[id].maker}`, text: 'Kiểm tra mạng và VPN rồi thử lại.', button: ['Thử lại', 'look'] };
    // Of the plan alone. A key has nothing to do with it.
    case 'spent': return way === 'key' ? { title: `${WHO[id]} trên máy này đã hết lượt`, text: `${back}Bạn đang dùng khoá nên vẫn nhờ viết được.` } : {
      title: `${WHO[id]} đã hết lượt`, text: `${back}Cần viết ngay thì dùng khoá, hoặc đóng cửa sổ này, bấm mũi tên cạnh nút nhờ viết rồi chọn AI khác.`,
    };
    default: return { title: `Đang tìm ${id === 'claude' ? 'app Claude' : 'Gemini'} trên máy này`, text: '', isBusy: true };
  }
}
