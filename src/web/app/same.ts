/** Keeps the identity of what did not change, so that screens can compare with ===. */
import { same } from '../../core/merge.ts';
import type { BoardFull, Id, Project } from '../../shared/types.ts';

const keep = <T>(old: T, next: T): T => (same(old, next) ? old : next);

function keepEach<T extends { id: Id }>(old: T[], next: T[]): T[] {
  const known = new Map(old.map((one) => [one.id, one]));
  const list = next.map((one) => { const was = known.get(one.id); return was ? keep(was, one) : one; });
  return list.length === old.length && list.every((one, at) => one === old[at]) ? old : list;
}

/** The board as it was read again, with the old objects wherever they say the same. */
export function keepBoard(old: BoardFull, next: BoardFull): BoardFull {
  const full: BoardFull = {
    slug: next.slug, board: keep(old.board, next.board), problems: keep(old.problems, next.problems),
    items: keepEach(old.items, next.items), requests: keepEach(old.requests, next.requests), layout: keep(old.layout, next.layout),
    unreadable: keep(old.unreadable, next.unreadable), elsewhere: keep(old.elsewhere, next.elsewhere), missing: keep(old.missing, next.missing),
  };
  return (Object.keys(full) as (keyof BoardFull)[]).every((name) => full[name] === old[name]) ? old : full;
}

export function keepProject(old: Project | null, next: Project): Project {
  if (!old) return next;
  return keep(old, { ...next, boards: keep(old.boards, next.boards), styles: keepEach(old.styles, next.styles), libraries: keepEach(old.libraries, next.libraries), unread: keep(old.unread, next.unread), lost: keep(old.lost, next.lost) });
}
