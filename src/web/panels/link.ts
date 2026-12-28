/** The window that connects Gemini or Claude: through what is on this machine, one step at a time, or with a key, see keys.ts. */
import type { Keyed } from '../../shared/types.ts';
import { ApiError } from '../app/api.ts';
import { h, setText } from '../app/dom.ts';
import type { Desk } from '../app/desk.ts';
import { sentence } from '../app/state.ts';
import { askForKey } from './keys.ts';
import { cardHead, EARLY, ignoreHeld, keepLooking, onceInEach } from './kit.ts';
import { ABOUT, SENT, stepFor, type Do } from './linkwords.ts';
import { WHO } from './promptwords.ts';

/** ms between two looks: while it is being fetched, while the person is at it somewhere else, and once all is well. */
const [QUICK, SOON, SELDOM] = [1000, 2000, 60_000];

function openWindow(desk: Desk, id: Keyed): Promise<boolean> {
  const { root, store } = desk;
  return new Promise((done) => {
    const { maker, intro, facts } = ABOUT[id];
    let isLinked = false;
    let act: Do | undefined;
    /** This was begun, and goes on in another window for as long as the same step stands here. */
    let begun: Do | undefined;
    let isEarly = true;
    let isBusy = false;
    /** The last thing that went wrong was a look, and the next one may clear it away. */
    let isOfLook = false;
    let ripe: ReturnType<typeof setTimeout> | undefined;
    const now = () => store.get().locals[id];
    const writer = () => store.get().writers?.find((one) => one.id === id);

    const fail = (error: unknown) => { setText(problem, sentence(error)); problem.hidden = false; };
    const refresh = () => { for (const one of [go, key]) one.disabled = isEarly || isBusy; };
    /** Another button stands where the hand may be already. */
    const wait = () => {
      isEarly = true;
      clearTimeout(ripe);
      ripe = setTimeout(() => { isEarly = false; refresh(); }, EARLY);
      refresh();
    };
    const look = async () => {
      // There each look is a new try, and what was wrong with the last one counts no longer.
      if (act === 'look') { begun = act; isOfLook = true; draw(); }
      try { await store.lookAtLocal(id); if (isOfLook) problem.hidden = true; } catch (error) {
        fail(error);
        // Of a step that nobody waited for any more, e.g. the fetching, the server tells once why it came to nothing, with the next look. That stays to be read.
        isOfLook = !(error instanceof ApiError && [424, 502].includes(error.status));
        // How it is now, and with that what there is to do about it, only the one after that tells.
        if (!isOfLook) await store.lookAtLocal(id).catch(() => undefined);
      }
      if (begun === 'look') begun = undefined;
      draw();
    };
    const pause = (): number => {
      const { state = 'looking' } = now() ?? {};
      if (state === 'getting') return QUICK;
      // To see how it is the server starts the program of Google, and Google wants nothing done by the clock. So that takes a press, or somebody who comes back.
      if (id === 'gemini') return state === 'looking' || state === 'signing' ? SOON : Infinity;
      // The Claude app comes and goes by itself, and so does its connector.
      return state === 'ready' ? SELDOM : SOON;
    };

    const leave = () => { isLinked = true; store.setView({ writer: id }); dialog.close(); };
    const press = async () => {
      const does = act;
      if (!does || isBusy) return;
      // The button is off in a moment, and the keyboard would be nowhere.
      title.focus();
      if (does === 'look') { lookAgain(); return; }
      isBusy = true;
      isOfLook = false;
      problem.hidden = true;
      if (does !== 'use') begun = does;
      draw();
      try {
        if (does !== 'use') { await store.stepTo(id, does); return; }
        if (writer()?.way !== 'here') await store.useWay(id, 'here');
        leave();
      } catch (error) { begun = undefined; fail(error); } finally { isBusy = false; draw(); }
    };
    const outside = (event: Event) => { if (event.target === dialog) { event.preventDefault(); if (!isEarly) dialog.close(); } };

    // It takes the keyboard, like the one in connect.ts.
    const title = h('h2', { class: 'title', id: 'link-title', tabindex: -1 }, `Nối với ${WHO[id]}`);
    const how = h('p', { class: 'muted' });
    const spin = h('span', { class: 'spin', 'aria-hidden': 'true' });
    const what = h('h3');
    const text = h('p');
    const more = h('p');
    const bar = h('progress', { max: 100, 'aria-label': 'Đã tải' });
    const percent = h('span', { class: 'muted small' });
    const got = h('div', { class: 'linking-got' }, bar, percent);
    const lines = facts.map(([name, words]) => h('div', null, h('dt', null, name), h('dd', null, words)));
    const table = h('dl', { class: 'key-facts' }, lines);
    const problem = h('p', { class: 'bad-text small', role: 'alert', hidden: true });
    const go = h('button', { type: 'button', class: 'btn big main', onclick: () => void press() });
    const key = h('button', { type: 'button', class: 'btn big', onclick: () => void askForKey(desk, id).then((isGiven) => { if (isGiven) leave(); }) });
    const small = h('p', { class: 'muted small' }, `${SENT} sẽ được gửi tới ${maker} bằng tài khoản của bạn.`);
    const close = () => {
      clearTimeout(ripe);
      deaf();
      rest();
      dialog.remove();
      done(isLinked);
    };
    const dialog = h('dialog', { class: 'connect linking', 'aria-labelledby': 'link-title', 'aria-describedby': 'link-step', onclose: close, onpointerdown: outside, onkeydown: ignoreHeld },
      cardHead(title, () => dialog.close()),
      h('div', { class: 'connect-body' }, how, h('div', { class: 'linking-step', id: 'link-step', 'aria-live': 'polite' }, h('div', { class: 'connect-title' }, spin, what), text, more),
        got, table, problem, h('div', { class: 'connect-ways' }, go, key), small));

    const draw = () => {
      const local = now();
      const { way = null, key: tail = null } = writer() ?? {};
      const { title: name, text: words, button: [label = '', does] = [], facts: told = [], again = '', isBusy: isGoing = false } = stepFor(id, local, way);
      if (label !== go.textContent) { wait(); begun = undefined; if (does === 'use') problem.hidden = true; }
      act = does;
      setText(how, way === 'key' ? `Đang dùng khoá có đuôi ${tail}.${does && does !== 'look' ? ' Làm bước dưới đây thì không cần khoá nữa.' : ''}` : intro);
      setText(what, name);
      setText(text, words);
      setText(more, begun ? again : '');
      setText(go, label);
      setText(key, way === 'key' ? 'Khoá đang dùng' : 'Dùng khoá');
      const isGetting = local?.state === 'getting' && local.done !== null;
      if (isGetting) { bar.value = local.done!; setText(percent, `${local.done}%`); }
      spin.hidden = !isGoing && !begun;
      // Whatever else keeps it from beginning is told there as well, and has nothing to do with the network.
      what.hidden = does === 'look' && !problem.hidden;
      text.hidden = !words || what.hidden;
      more.hidden = !more.textContent;
      got.hidden = !isGetting;
      go.hidden = !does;
      table.hidden = !told.length;
      for (const [n, line] of lines.entries()) line.hidden = !told.includes(facts[n]!);
      // The facts say it at length in the end.
      small.hidden = does === 'use';
      refresh();
    };
    const deaf = store.subscribe(draw);
    root.append(dialog);
    draw();
    wait();
    dialog.showModal();
    title.focus();
    const [lookAgain, rest] = keepLooking(look, pause);
  });
}

/** Resolves to true once this AI is connected, in whichever way, and writes from now on. False: the person put the window away. */
export const linkTo = onceInEach(async (desk: Desk, id: Keyed): Promise<boolean> => {
  // Without an answer the window opens all the same, and what is wrong is told in it.
  if (!desk.store.get().writers) await desk.store.lookAtWriters().catch(() => undefined);
  return openWindow(desk, id);
});
