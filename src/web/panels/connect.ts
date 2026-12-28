/** The window that ties the board to ChatGPT: it says what is still missing, with one button for the next step, and in the end which account draws and what that costs. */
import type { Painter, Terms } from '../../shared/types.ts';
import { h, setText } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import { recall, remember } from '../app/prefs.ts';
import { sentence } from '../app/state.ts';
import { cardHead, EARLY, ignoreHeld, onceInEach } from './kit.ts';
import { SENT } from './linkwords.ts';
import { moment } from './words.ts';

/** ms between two looks while the window is open: when the person is at it, in the app or in the browser, and when only time can help. */
const [SOON, SELDOM] = [4000, 60_000];
/** ms. What was so this long ago is still so. */
const FRESH = 60_000;
/** What the account is wanted for, and what a person reads about that. */
type Work = 'draw' | 'write';
const WORDS: Record<Work, { does: string; Does: string; free: string; each: string; byEach: string; sent: string }> = {
  draw: { does: 'vẽ', Does: 'Vẽ', free: 'chưa vẽ ảnh', each: 'mỗi ảnh', byEach: 'theo ảnh', sent: 'Tên món, mô tả, quy tắc và ảnh mẫu của bộ phong cách, ảnh cần vẽ lại, ảnh nhắc bằng @, vài ảnh trong kho kèm tên file và khuôn chung' },
  write: { does: 'viết', Does: 'Viết', free: 'chưa viết', each: 'mỗi lần viết', byEach: 'theo lần', sent: SENT },
};
const TRAINS = ' Với gói cá nhân, OpenAI có thể dùng chúng để huấn luyện AI nếu bạn chưa tắt việc đó trong cài đặt của ChatGPT.';
/** Nobody else draws here, but others write. */
const OTHERS = ' Hoặc đóng cửa sổ này, bấm mũi tên cạnh nút nhờ viết rồi chọn AI khác.';
const SWITCH = 'Muốn dùng tài khoản khác thì đổi trong app ChatGPT rồi quay lại đây.';
/** The names people know. All others are for the books of OpenAI. */
const PLANS: Record<string, string> = { go: 'Go', plus: 'Plus', pro: 'Pro', prolite: 'Pro', promax: 'Pro', team: 'Business', business: 'Business', enterprise: 'Enterprise', edu: 'Edu' };
/** Any other plan may be one of the person's own, also one that has come since. */
const OF_COMPANIES = ['team', 'business', 'enterprise', 'edu'];

type Do = 'app' | 'signIn' | 'use';
interface Step { title: string; text: string; button?: [text: string, act: Do]; isBusy?: boolean }

const back = ({ back: at }: Painter, before: string, behind = '.'): string => (at ? `${before} ${moment(at)}${behind}` : '');
const who = ({ account }: Painter): string => (account ? ` ${account}` : ' này');
/** The same address may be one of the person's own and one of a company, and each has its own plan. */
const planOf = ({ plan, company }: Painter): string => {
  const name = PLANS[plan ?? ''];
  return name ? `, gói ${name}${company ? ` của ${company}` : ''}` : company ? `, của ${company}` : '';
};

/** What a person has to do in each state. One thing at a time. */
function stepFor(painter: Painter | null, work: Work): Step {
  const { does, free } = WORDS[work];
  const others = work === 'write' ? OTHERS : '';
  switch (painter?.state) {
    case 'missing': return { title: `Cần app ChatGPT để ${does}`, text: 'Tải app ChatGPT về, mở lên và đăng nhập. Máy đòi quyền quản trị mà bạn không có thì nhờ người quản lý máy cài giúp. Xong thì quay lại đây, Asset Board tự nhận ra.', button: ['Tải app ChatGPT', 'app'] };
    case 'old': return { title: `App ChatGPT trên máy này chưa ${does} giúp được`, text: 'Mở app ChatGPT để nó tự cập nhật. Trên máy chỉ có ChatGPT Classic thì bấm nút dưới để tải app ChatGPT mới.', button: ['Tải bản mới', 'app'] };
    case 'out': return { title: 'ChatGPT chưa đăng nhập', text: 'Bấm nút dưới, trình duyệt mở trang đăng nhập của ChatGPT. Xong thì quay lại đây.', button: ['Đăng nhập ChatGPT', 'signIn'] };
    case 'signing': return { title: 'Đang chờ bạn đăng nhập', text: 'Đăng nhập ở trang vừa mở trong trình duyệt. Xong thì quay lại đây.', button: ['Mở lại trang đăng nhập', 'signIn'], isBusy: true };
    case 'offline': return { title: 'Chưa nối được với ChatGPT', text: 'Kiểm tra mạng và VPN. Có mạng lại là Asset Board tự nhận ra.', isBusy: true };
    case 'free': return { title: `Gói miễn phí ${free} ở đây được`, text: `Tài khoản${who(painter)} đang dùng gói miễn phí. Cần gói Plus trở lên, hoặc tài khoản công ty. ${SWITCH}${others}` };
    case 'spent': return { title: 'ChatGPT đã hết lượt', text: `${back(painter, 'Có lại lúc', '. ')}Mọi thứ trên board vẫn còn nguyên. ${SWITCH}${others}` };
    case 'capped': return { title: 'Tài khoản công ty đã hết hạn mức', text: `Nhờ người quản lý tài khoản ChatGPT của công ty nạp thêm hoặc nâng hạn mức. ${SWITCH}${others}` };
    case 'ready': return readyStep(painter, work);
    default: return { title: 'Đang tìm ChatGPT trên máy này', text: '', isBusy: true };
  }
}

function readyStep(painter: Painter, work: Work): Step {
  const { Does, each, byEach } = WORDS[work];
  const { pays, used } = painter;
  if (pays === 'api') return { title: 'Đã nối với ChatGPT', text: `ChatGPT trên máy này đăng nhập bằng API key: ${each} tính tiền theo giá API. ${SWITCH}`, button: [`${Does}, trả tiền ${byEach}`, 'use'] };
  if (pays === 'credits') {
    return { title: 'Đã hết lượt trong gói', text: `${Does} tiếp sẽ trừ vào credit đã mua của tài khoản${who(painter)}${planOf(painter)}. ${back(painter, 'Gói có lại lượt lúc', '. ')}${SWITCH}`, button: [`${Does} bằng credit`, 'use'] };
  }
  const left = pays === 'unknown' ? ' ChatGPT chưa nói còn bao nhiêu lượt. Hết lượt trong gói thì Asset Board dừng và hỏi bạn trước khi dùng tới credit.'
    : used === null ? '' : ` Đã dùng ${used}% lượt của đợt này${back(painter, ', đợt mới bắt đầu lúc', '')}.`;
  return { title: 'Đã nối với ChatGPT', text: `Tài khoản${who(painter)}${planOf(painter)}.${left} ${SWITCH}`, button: [`${Does} bằng tài khoản này`, 'use'] };
}

/** What the person agreed to last. With another account, or when it costs something else, they are asked again. */
const AGREED = 'agreed';
/** Where it costs money of its own, a yes to a few words is none to a picture, which costs far more. */
const said = ({ pays, who: whose }: Terms, work: Work): string => `${work === 'write' && ['api', 'credits'].includes(pays) ? 'write ' : ''}${pays} ${whose}`;
const termsOf = (painter: Painter | null): Terms | null => (painter?.state === 'ready' && painter.who !== null ? { who: painter.who, pays: painter.pays } : null);

/** `chat`: the agent of iVisual shall draw. Null: the person put the window away, and nothing shall be made. */
type Answer = Terms | 'chat' | null;

/** `isLook`: only to look at the account. */
function openWindow({ root, store }: Desk, work: Work, isLook = false): Promise<Answer> {
  return new Promise((done) => {
    let answer: Answer = null;
    let act: Do | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let ripe: ReturnType<typeof setTimeout> | undefined;
    let isEarly = true;
    /** The last thing that went wrong was a look, and the next one may clear it away. */
    let isOfLook = false;
    const now = () => store.get().painter;
    const leave = (what: Answer) => { answer = what; dialog.close(); };
    const fail = (error: unknown) => { setText(problem, sentence(error)); problem.hidden = false; };
    /** What changes in the app nobody tells. While the browser has the page to sign in Codex does, so then only the return of the person is worth a look. */
    const look = async (isBack = false) => {
      clearTimeout(timer);
      if (isBack || now()?.state !== 'signing') {
        await store.lookAtPainter().then(() => { if (isOfLook) problem.hidden = true; }, (error: unknown) => { fail(error); isOfLook = true; });
      }
      clearTimeout(timer);
      if (dialog.isConnected) timer = setTimeout(() => void look(), ['spent', 'capped', 'ready'].includes(now()?.state ?? '') ? SELDOM : SOON);
    };
    const press = () => {
      problem.hidden = true;
      isOfLook = false;
      if (act !== 'use') { (act === 'app' ? store.getApp() : store.signIn()).catch(fail); return; }
      const terms = termsOf(now());
      if (!terms) return;
      remember(AGREED, said(terms, work));
      if (work === 'draw') store.setView({ artist: 'chatgpt' });
      leave(terms);
    };
    const outside = (event: Event) => { if (event.target === dialog) { event.preventDefault(); if (!isEarly) leave(null); } };
    /** From the ChatGPT app, or from the page to sign in. */
    const seen = () => { if (document.visibilityState !== 'hidden') void look(true); };

    // It takes the keyboard: on a button the next key of whoever is typing would press that one.
    const title = h('h2', { class: 'title', id: 'connect-title', tabindex: -1, 'aria-live': 'polite' });
    const spin = h('span', { class: 'spin', 'aria-hidden': 'true' });
    const text = h('p');
    const problem = h('p', { class: 'bad-text small', role: 'alert', hidden: true });
    const go = h('button', { type: 'button', class: 'btn big main', onclick: press });
    const other = h('button', { type: 'button', class: 'btn big', hidden: isLook || work === 'write', onclick: () => { store.setView({ artist: 'chat' }); leave('chat'); } }, 'Dùng iVisual');
    const small = h('p', { class: 'muted small' });
    const close = () => {
      for (const one of [timer, ripe]) clearTimeout(one);
      deaf();
      removeEventListener('focus', seen);
      document.removeEventListener('visibilitychange', seen);
      dialog.remove();
      done(answer);
    };
    const dialog = h('dialog', { class: 'connect', 'aria-labelledby': 'connect-title', onclose: close, onpointerdown: outside, onkeydown: ignoreHeld },
      cardHead(h('div', { class: 'connect-title' }, spin, title), () => leave(null)),
      h('div', { class: 'connect-body' }, text, problem, h('div', { class: 'connect-ways' }, go, other), small));

    const draw = () => {
      const painter = now();
      const { title: what, text: words, button: [label = '', does] = [], isBusy = false } = stepFor(painter, work);
      // Another button, or another price, stands where the hand may be already.
      if (label !== go.textContent) {
        go.disabled = isEarly = true;
        clearTimeout(ripe);
        ripe = setTimeout(() => { go.disabled = isEarly = false; }, EARLY);
      }
      act = does;
      setText(title, what);
      setText(text, words);
      setText(go, label);
      setText(small, `${WORDS[work].sent} được gửi tới ChatGPT bằng tài khoản của bạn.${painter?.plan && !painter.company && !OF_COMPANIES.includes(painter.plan) ? TRAINS : ''}`);
      text.hidden = !words;
      spin.hidden = !isBusy;
      go.hidden = !does || (isLook && does === 'use');
    };
    const deaf = store.subscribe(draw);
    root.append(dialog);
    draw();
    dialog.showModal();
    title.focus();
    addEventListener('focus', seen);
    document.addEventListener('visibilitychange', seen);
    void look();
  });
}

/**
 * Who shall draw what is about to be asked for, and on which terms. Whoever has agreed to this account and to what it costs is asked nothing as long as it can
 * draw. `work`: what it is wanted for. The same yes holds for both.
 */
export const connect = onceInEach(async (desk: Desk, work: Work = 'draw'): Promise<Answer> => {
  const { store } = desk;
  const agreed = () => { const terms = termsOf(store.get().painter); return terms && [said(terms, work), said(terms, 'draw')].includes(recall(AGREED) ?? '') ? terms : null; };
  // Whoever has never said yes sees the window at once, and in it how it looks for ChatGPT.
  if (recall(AGREED)) await store.lookAtPainter(agreed() ? FRESH : 0);
  const terms = agreed();
  if (!terms) return openWindow(desk, work);
  // They may come back from iVisual.
  if (work === 'draw') store.setView({ artist: 'chatgpt' });
  return terms;
});

export const showAccount = (desk: Desk): void => { void openWindow(desk, 'draw', true); };
