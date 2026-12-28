/** The window that ties the board to ChatGPT: it says what is still missing, with one button for the next step, and in the end which account draws and what that costs. */
import type { Painter } from '../../shared/types.ts';
import { h, setText } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import { recall, remember } from '../app/prefs.ts';
import { sentence } from '../app/state.ts';
import { cardHead } from './kit.ts';
import { moment } from './words.ts';

/** ms between two looks while the window is open: when the person is at it, in the app or in the browser, and when only time can help. */
const [SOON, SELDOM] = [4000, 60_000];
/** ms. What was so this long ago is still so. */
const FRESH = 60_000;
const SENT = 'Mô tả, ảnh mẫu và ảnh cần vẽ lại được gửi tới ChatGPT bằng tài khoản của bạn.';
const TRAINS = ' Với gói cá nhân, OpenAI có thể dùng chúng để huấn luyện AI nếu bạn chưa tắt việc đó trong cài đặt của ChatGPT.';
const SWITCH = 'Muốn dùng tài khoản khác thì đổi trong app ChatGPT rồi quay lại đây.';
/** The names people know. All others are for the books of OpenAI. */
const PLANS: Record<string, string> = { go: 'Go', plus: 'Plus', pro: 'Pro', prolite: 'Pro', promax: 'Pro', team: 'Business', business: 'Business', enterprise: 'Enterprise', edu: 'Edu' };
const PERSONAL = ['free', 'go', 'plus', 'pro', 'prolite', 'promax'];

type Do = 'app' | 'signIn' | 'use';
interface Step { title: string; text: string; button?: [text: string, act: Do]; isBusy?: boolean }

const back = ({ back: at }: Painter, before: string, behind = '.'): string => (at ? `${before} ${moment(at)}${behind}` : '');
const who = ({ account }: Painter): string => (account ? ` ${account}` : ' này');

/** What a person has to do in each state. One thing at a time. */
function stepFor(painter: Painter | null): Step {
  switch (painter?.state) {
    case 'missing': return { title: 'Cần app ChatGPT để vẽ', text: 'Tải app ChatGPT về, mở lên và đăng nhập. Xong thì quay lại đây, Asset Board tự nhận ra.', button: ['Tải app ChatGPT', 'app'] };
    case 'old': return { title: 'App ChatGPT trên máy này chưa vẽ giúp được', text: 'Có thể nó là bản cũ. Mở app ChatGPT để nó tự cập nhật, hoặc tải bản mới.', button: ['Tải bản mới', 'app'] };
    case 'out': return { title: 'ChatGPT chưa đăng nhập', text: 'Bấm nút dưới, trình duyệt mở trang đăng nhập của ChatGPT. Xong thì quay lại đây.', button: ['Đăng nhập ChatGPT', 'signIn'] };
    case 'signing': return { title: 'Đang chờ bạn đăng nhập', text: 'Đăng nhập ở trang vừa mở trong trình duyệt. Xong thì quay lại đây.', button: ['Mở lại trang đăng nhập', 'signIn'], isBusy: true };
    case 'offline': return { title: 'Chưa nối được với ChatGPT', text: 'Kiểm tra mạng và VPN. Có mạng lại là Asset Board tự nhận ra.', isBusy: true };
    case 'free': return { title: 'Gói miễn phí chưa vẽ ảnh ở đây được', text: `Tài khoản${who(painter)} đang dùng gói miễn phí. Cần gói Plus trở lên, hoặc tài khoản công ty. ${SWITCH}` };
    case 'spent': return { title: 'ChatGPT đã hết lượt', text: `${back(painter, 'Có lại lúc', '. ')}Mọi thứ trên board vẫn còn nguyên. ${SWITCH}` };
    case 'capped': return { title: 'Tài khoản công ty đã hết hạn mức', text: `Nhờ người quản lý tài khoản ChatGPT của công ty nạp thêm hoặc nâng hạn mức. ${SWITCH}` };
    case 'ready': return readyStep(painter);
    default: return { title: 'Đang tìm ChatGPT trên máy này', text: '', isBusy: true };
  }
}

function readyStep(painter: Painter): Step {
  const { pays, plan, used } = painter;
  if (pays === 'api') return { title: 'Đã nối với ChatGPT', text: `ChatGPT trên máy này đăng nhập bằng API key: mỗi ảnh tính tiền theo giá API. ${SWITCH}`, button: ['Vẽ, trả tiền theo ảnh', 'use'] };
  if (pays === 'credits') {
    return { title: 'Đã hết lượt trong gói', text: `Vẽ tiếp sẽ trừ vào credit đã mua của tài khoản${who(painter)}. ${back(painter, 'Gói có lại lượt lúc', '. ')}${SWITCH}`, button: ['Vẽ bằng credit', 'use'] };
  }
  const name = PLANS[plan ?? ''];
  const left = used === null ? '' : ` Đã dùng ${used}% lượt của đợt này${back(painter, ', đợt mới bắt đầu lúc', '')}.`;
  return { title: 'Đã nối với ChatGPT', text: `Tài khoản${who(painter)}${name ? `, gói ${name}` : ''}.${left} ${SWITCH}`, button: ['Vẽ bằng tài khoản này', 'use'] };
}

/** What the person agrees to: this account, and this way to pay. With another one they are asked again. */
const AGREED = 'agreed';
const termsOf = ({ pays, account, plan }: Painter): string => `${pays} ${account ?? plan ?? ''}`;

/** `isLook`: only to look at the account. Resolves to whether something may be asked for now. */
function openWindow({ root, store }: Desk, isLook: boolean): Promise<boolean> {
  return new Promise((done) => {
    let answer = false;
    let act: Do | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const now = () => store.get().painter;
    const leave = (isReady: boolean) => { answer = isReady; dialog.close(); };
    const fail = (error: unknown) => { setText(problem, sentence(error)); problem.hidden = false; };
    /** What changes in the app nobody tells. While the browser has the page to sign in, Codex does. */
    const look = async () => {
      if (now()?.state !== 'signing') await store.lookAtPainter().then(() => { problem.hidden = true; }, fail);
      if (dialog.isConnected) timer = setTimeout(() => void look(), ['spent', 'capped', 'ready'].includes(now()?.state ?? '') ? SELDOM : SOON);
    };
    const press = () => {
      problem.hidden = true;
      if (act !== 'use') { (act === 'app' ? store.getApp() : store.signIn()).catch(fail); return; }
      remember(AGREED, termsOf(now()!));
      store.setView({ artist: 'chatgpt' });
      leave(true);
    };
    const outside = (event: Event) => { if (event.target === dialog) { event.preventDefault(); leave(false); } };

    const title = h('h2', { class: 'title', id: 'connect-title', 'aria-live': 'polite' });
    const spin = h('span', { class: 'spin', 'aria-hidden': 'true' });
    const text = h('p');
    const problem = h('p', { class: 'bad-text small', role: 'alert', hidden: true });
    const go = h('button', { type: 'button', class: 'btn big main', onclick: press });
    const other = h('button', { type: 'button', class: 'btn big', hidden: isLook, onclick: () => { store.setView({ artist: 'chat' }); leave(true); } }, 'Dùng iVisual');
    const small = h('p', { class: 'muted small' });
    const close = () => { clearTimeout(timer); deaf(); dialog.remove(); done(answer); };
    const dialog = h('dialog', { class: 'connect', 'aria-labelledby': 'connect-title', onclose: close, onpointerdown: outside },
      cardHead(h('div', { class: 'connect-title' }, spin, title), () => leave(false)),
      h('div', { class: 'connect-body' }, text, problem, h('div', { class: 'connect-ways' }, go, other), small));

    const draw = () => {
      const painter = now();
      const { title: what, text: words, button: [label = '', does] = [], isBusy = false } = stepFor(painter);
      act = does;
      setText(title, what);
      setText(text, words);
      setText(go, label);
      setText(small, `${SENT}${PERSONAL.includes(painter?.plan ?? '') ? TRAINS : ''}`);
      text.hidden = !words;
      spin.hidden = !isBusy;
      go.hidden = !does || (isLook && does === 'use');
    };
    const deaf = store.subscribe(draw);
    root.append(dialog);
    draw();
    dialog.showModal();
    if (!go.hidden) go.focus();
    void look();
  });
}

/**
 * Whether a request may be made now. Whoever has agreed to this account and to what it costs is asked nothing as long as it can draw. False when the person
 * put the window away: then nothing shall be made.
 */
export async function connect(desk: Desk): Promise<boolean> {
  const { store } = desk;
  const isAgreed = () => { const { painter } = store.get(); return painter?.state === 'ready' && recall(AGREED) === termsOf(painter); };
  // Whoever has never said yes sees the window at once, and in it how it looks for ChatGPT.
  if (recall(AGREED)) await store.lookAtPainter(isAgreed() ? FRESH : 0);
  return isAgreed() || openWindow(desk, false);
}

export const showAccount = (desk: Desk): void => { void openWindow(desk, true); };
