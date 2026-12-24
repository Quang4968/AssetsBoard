/** A small window that asks one thing, for the few steps that need a name or cannot be taken back. */
import { h, setText, type Child } from '../app/dom.ts';
import { sentence } from '../app/state.ts';

export interface Question {
  title: string;
  text?: Child[];
  /** Asks for a name as well. */
  field?: { label: string; value?: string; example?: string };
  button: string;
}

/**
 * When `act` fails the window stays and says why. The browser gives the keyboard back to what had it before, so close a menu with
 * `close(true)` first. A function that `act` returns runs after that, e.g. to send the keyboard elsewhere.
 */
export function ask(layer: HTMLElement, { title, text, field, button }: Question, act: (name: string) => unknown): void {
  const input = field ? h('input', {
    class: 'field', id: 'ask-name', type: 'text', value: field.value ?? '', placeholder: field.example, maxlength: 80, autocomplete: 'off', spellcheck: 'false',
  }) : null;
  const problem = h('p', { class: 'bad-text small', role: 'alert', hidden: true });
  const go = h('button', { type: 'submit', class: 'btn big main' }, button);
  const leave = h('button', { type: 'button', class: 'btn big', onclick: () => dialog.close() }, 'Thôi');
  const say = (why: string) => { setText(problem, why); problem.hidden = false; input?.focus(); };

  const submit = async (event: Event) => {
    event.preventDefault();
    const name = input?.value.trim() ?? '';
    if (input && !name) { say('Cần có tên.'); return; }
    go.disabled = true;
    try {
      const then = await act(name);
      dialog.close();
      if (typeof then === 'function') then();
    } catch (error) { say(sentence(error)); } finally { go.disabled = false; }
  };

  const dialog = h('dialog', { class: 'ask', 'aria-labelledby': 'ask-title', onclose: () => dialog.remove() },
    h('form', { onsubmit: submit },
      h('h2', { class: 'title', id: 'ask-title' }, title),
      text && h('p', { class: 'muted' }, text),
      field && h('div', null, h('label', { class: 'label', for: 'ask-name' }, field.label), input),
      problem,
      h('div', { class: 'ask-buttons' }, leave, go)));
  layer.append(dialog);
  dialog.showModal();
  // Without a name to type it is about taking something away: an Enter that is held down must not say yes.
  if (input) input.select(); else leave.focus();
}
