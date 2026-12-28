/** The window where the person gives a key for Gemini or Claude, and hears what that means. */
import type { Keyed } from '../../shared/types.ts';
import { h, setText } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import { sentence } from '../app/state.ts';
import { cardHead, EARLY, ignoreHeld, onceInEach, toCopy } from './kit.ts';
import { SENT } from './linkwords.ts';

/** `page`: where keys are made, for those who have to type it. The server opens it, see KEY_PAGES there. `steps`: what to do on it. */
interface About { name: string; maker: string; site: string; page: string; steps: string[]; costs: string; sent: string }
const ABOUT: Record<Keyed, About> = {
  gemini: {
    name: 'Gemini', maker: 'Google', site: 'Google AI Studio', page: 'aistudio.google.com/apikey',
    steps: ['Đăng nhập bằng tài khoản Google. Lần đầu thì đọc rồi đồng ý điều khoản của họ.', 'Chép khoá đang có, hoặc bấm “Create API key” rồi chép khoá mới. Khoá mới có thể cần một phút mới dùng được.'],
    costs: 'Khoá miễn phí thì không mất tiền, có giới hạn số lần mỗi ngày. Khoá trả tiền thì Google tính tiền từng lần viết.',
    sent: `${SENT} được gửi tới Google. Với khoá miễn phí, Google dùng chúng để cải thiện sản phẩm và có thể có người đọc, nên đừng gửi điều cần giữ kín. Khoá trả tiền thì không bị dùng như vậy.`,
  },
  claude: {
    name: 'Claude', maker: 'Anthropic', site: 'Claude Console', page: 'platform.claude.com/keys/api-keys',
    steps: ['Đăng nhập hoặc tạo tài khoản. Chưa có tiền trong đó thì vào “Billing”, bấm “Buy credits”.',
      'Bấm “Create key”. Ở “Scope” chọn một workspace, đừng chọn “Organization”. Chép khoá ngay, vì trang chỉ hiện nó một lần.'],
    costs: 'Mỗi lần viết khoảng 400 đến 3.200 đồng tuỳ số skill dùng kèm, tả nhiều món một lúc thì tốn hơn. Tiền trừ ở Claude Console, gói Claude Pro không gồm khoản này. Gói Max, Ultra và Team có sẵn một khoản mỗi tháng, nhận ở mục Billing trên claude.ai.',
    sent: `${SENT} được gửi tới Anthropic, hãng làm ra Claude. Họ mặc định không dùng chúng để huấn luyện AI.`,
  },
};

function openWindow({ root, store }: Desk, id: Keyed): Promise<boolean> {
  return new Promise((done) => {
    const { name, maker, site, page, steps, costs, sent } = ABOUT[id];
    const { way = null, key: tail = null } = store.get().writers?.find((one) => one.id === id) ?? {};
    /** There is one, but the AI on this machine is asked without it. */
    const isResting = tail !== null && way !== 'key';
    const held = isResting ? `Khoá có đuôi ${tail} vẫn còn trên máy này, hiện ${name} không dùng tới.` : `Đang dùng khoá có đuôi ${tail}.`;
    let isEarly = true;
    let isBusy = false;
    let isKept = false;
    let ripe: ReturnType<typeof setTimeout> | undefined;

    const fail = (error: unknown) => { setText(problem, sentence(error)); problem.hidden = false; };
    const outside = (event: Event) => { if (event.target === dialog) { event.preventDefault(); if (!isEarly) dialog.close(); } };
    const refresh = () => { for (const one of buttons) one.disabled = isEarly || isBusy; };
    /** Other buttons stand where the hand may be already. */
    const wait = () => {
      isEarly = true;
      clearTimeout(ripe);
      ripe = setTimeout(() => { isEarly = false; refresh(); }, EARLY);
      refresh();
    };
    async function finish(act: () => Promise<void>, said: string, isGiven: boolean): Promise<void> {
      isBusy = true;
      problem.hidden = true;
      refresh();
      try {
        await act();
        // Also for whoever has put the window away meanwhile: the key is there now.
        store.notify('info', said);
        isKept = isGiven;
        dialog.close();
      } catch (error) { fail(error); } finally { isBusy = false; refresh(); }
    }
    async function keep(): Promise<void> {
      if (isEarly || isBusy) return;
      const key = field.value.trim();
      if (!key) { fail(new Error('Dán khoá vào ô ở trên rồi bấm lại.')); field.focus(); return; }
      field.readOnly = true;
      spin.hidden = false;
      setText(state, `Đang hỏi ${maker} xem khoá có dùng được không…`);
      await finish(() => store.keepKey(id, key), `Khoá ${name} dùng được và đã lưu trên máy này.`, true);
      field.readOnly = false;
      spin.hidden = true;
      setText(state, '');
      // Of dots nobody sees that the next key would only be put behind this one.
      if (dialog.open) { field.focus(); field.select(); }
    }
    const show = (isGiving: boolean) => {
      setText(title, !isGiving ? `Khoá ${name}` : tail ? `Đổi khoá ${name}` : `Thêm khoá ${name}`);
      setText(intro, !isGiving ? held : tail
        ? `Khoá đang có, đuôi ${tail}, giữ nguyên cho tới khi khoá mới dùng được.`
        : `Khoá là một dãy chữ và số ${maker} cấp cho bạn, để Asset Board nhờ được ${name} viết mô tả. Chỉ phải lấy một lần.`);
      for (const one of [list, go]) one.hidden = !isGiving;
      for (const one of [change, forget, after]) one.hidden = isGiving;
      take.hidden = isGiving || !isResting;
      problem.hidden = true;
      wait();
    };

    // It takes the keyboard, like the one in connect.ts.
    const title = h('h2', { class: 'title', id: 'key-title', tabindex: -1 });
    const intro = h('p');
    const problem = h('p', { class: 'bad-text', id: 'key-problem', role: 'alert', hidden: true });
    const spin = h('span', { class: 'spin', 'aria-hidden': 'true', hidden: true });
    const state = h('span', { class: 'muted', role: 'status' });
    // Not a field for passwords: the browser would offer to keep what is typed there. The dots come from keys.css.
    const field = h('input', {
      class: 'field key-field', id: 'key-text', type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', 'aria-describedby': 'key-problem',
      onkeydown: (event: KeyboardEvent) => { if (event.key === 'Enter' && !event.isComposing && !event.repeat) void keep(); },
    });
    const button = (text: string, look: string, onclick: () => void) => h('button', { type: 'button', class: `btn ${look}`, onclick }, text);
    // Whoever comes back from the page has the key in the clipboard.
    const open = button(`Mở ${site}`, '', () => { problem.hidden = true; field.focus(); store.openKeyPage(id).catch(fail); });
    const go = button('Thử và lưu khoá', 'big main', () => void keep());
    const take = button('Dùng khoá này', 'big main', () => void finish(() => store.useWay(id, 'key'), `Từ giờ ${name} viết bằng khoá có đuôi ${tail}.`, true));
    const change = button('Đổi khoá', isResting ? 'big' : 'big main', () => { show(true); title.focus(); });
    const forget = button('Quên khoá này', 'big', () => void finish(() => store.keepKey(id, null), `Đã xoá khoá ${name} khỏi máy này.`, false));
    const buttons = [open, go, take, change, forget];
    const facts = [['Tiền', costs], ['Gửi đi', sent], ['Nơi giữ khoá', `Chỉ trên máy này, trong file chỉ bạn đọc được. Khoá không nằm trong project nên không lên Git, và chỉ gửi tới ${maker}.`]] as const;
    const list = h('ol', { class: 'key-steps' },
      h('li', null, h('div', { class: 'key-page' }, open, h('span', { class: 'small' }, 'hoặc tự gõ ', toCopy(page)))),
      steps.map((step) => h('li', null, step)),
      h('li', null, h('label', { for: 'key-text' }, 'Dán khoá vào đây, rồi bấm nút ở dưới.'), field));
    const after = h('p', { class: 'muted small' }, `Quên khoá là xoá nó khỏi máy này. Khoá vẫn còn ở ${site}, muốn huỷ hẳn thì xoá ở đó: `, toCopy(page));
    const dialog = h('dialog', { class: 'connect key', 'aria-labelledby': 'key-title', onpointerdown: outside, onkeydown: ignoreHeld, onclose: () => { clearTimeout(ripe); dialog.remove(); done(isKept); } },
      cardHead(title, () => dialog.close()),
      h('div', { class: 'connect-body' }, intro, h('dl', { class: 'key-facts' }, facts.map(([what, words]) => h('div', null, h('dt', null, what), h('dd', null, words)))),
        list, problem, h('div', { class: 'connect-ways' }, go, take, change, forget, spin, state), after));
    show(!tail);
    root.append(dialog);
    dialog.showModal();
    title.focus();
  });
}

/** Resolves to true once this AI is asked with a key that was given or chosen here. False: the person put the window away, or had the key that is there forgotten. */
export const askForKey = onceInEach(async (desk: Desk, id: Keyed): Promise<boolean> => {
  // Without an answer the window opens all the same, and what is wrong is told when a key is tried.
  if (!desk.store.get().writers) await desk.store.lookAtWriters().catch(() => undefined);
  return openWindow(desk, id);
});
