/**
 * The words in the box. The field shows the names of pictures, everybody else gets the words the way files keep them, with an id in place of
 * each name. With a mark of the items in them they are the board's own sentence, and are saved with it.
 */
import { hasMark } from '../../core/prompt.ts';
import { ownMarks } from '../../core/words.ts';
import type { BoardFull, Store } from '../../shared/types.ts';
import { markField, type MarkField } from './marks.ts';
import { createNames, marksIn, type Names } from './names.ts';

export interface PromptText {
  field: MarkField;
  names: Names;
  words(): string;
  isEmpty(): boolean;
  /** The text speaks of every item. */
  isBatch(): boolean;
  /** The marks in it that a person made up. */
  own(): string[];
  /** Other words take the place of those that stand there. `before`: see `stood`. */
  put(words: string, before?: string | null): void;
  /** The same thing said otherwise: whatever it names stays known. */
  say(words: string): void;
  /** The sentence that the board had before another one was begun here. Null when none was. */
  stood(): string | null;
  /** The board's sentence is the one that stands here, or the one it had when that was given up. */
  share(): void;
  /** Items may be called otherwise, and another window may have changed the sentence. Both are shown when nobody is typing here. */
  follow(open: BoardFull): void;
}

/** `typed`: a hand changed the text, and `adds` when it wrote something. `isHeld`: the board has to keep the sentence it has for now. */
export function promptText({ get, setBoard }: Store, typed: (adds: boolean) => void, isHeld: () => boolean): PromptText {
  const names = createNames();
  let words = '';
  let own: string[] = [];
  let stood: string | null = null;
  const field = markField({
    id: 'prompt-text', marks: (text) => marksIn(text, names),
    oninput(adds) {
      read();
      if (isBatch()) stood ??= get().open?.board.template ?? null;
      share();
      typed(adds);
    },
  });
  field.input.setAttribute('aria-label', 'Mô tả ảnh cần vẽ');

  const isBatch = () => hasMark(words);
  const read = () => {
    const { value } = field.input;
    names.read(value);
    words = names.stored(value);
    own = ownMarks(words);
  };
  function share(): void {
    if (!get().project?.writer || isHeld()) return;
    if (isBatch()) setBoard({ template: words });
    else if (stood !== null) { setBoard({ template: stood }); stood = null; }
  }

  return {
    field, names, isBatch, share, words: () => words, isEmpty: () => !words.trim(), own: () => own, stood: () => stood,
    put(next, before = null) {
      names.begin();
      field.put(names.spoken(next));
      read();
      stood = before;
    },
    say(next) { field.put(names.spoken(next)); read(); },
    follow(open) {
      const isRenamed = names.follow(open);
      const { template } = open.board;
      const isElsewhere = isBatch() && hasMark(template) && !isHeld() && template !== words;
      if (isElsewhere) stood = null;
      if (!isRenamed && !isElsewhere) return;
      field.set(names.spoken(isElsewhere ? template : words));
      field.paint();
      read();
    },
  };
}
