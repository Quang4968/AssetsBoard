/** Another window on the same project: what it writes or takes away under the hands of somebody at this page. */
import { js } from '../page.ts';

/** Runs this with `api`, its way to the server, and `item`, an item as it reads it now. Then this page hears that something changed. */
export const elsewhere = (code: string) => js<void>(`{ const api = disk.api(); const { items } = await api.loadBoard('do-choi');
  const item = (id) => items.find((one) => one.id === id); ${code}; disk.tell(); }`);
