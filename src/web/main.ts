import { createApi } from './app/api.ts';
import { createDesk, isInHand } from './app/desk.ts';
import { h } from './app/dom.ts';
import { createStore } from './app/store.ts';
import { listening, pageErrors } from './app/telling.ts';
import { followTheme } from './app/theme.ts';
import { mountCanvas } from './canvas/canvas.ts';
import { isAnyKept } from './edit/windowkept.ts';
import { connectHost } from './host/host.ts';
import { createPictures } from './image/pictures.ts';
import { mountPanels } from './panels/panels.ts';

const root = document.getElementById('app')!;
const host = connectHost();
const paint = (theme: string) => { document.documentElement.dataset.theme = theme; };

if (host.start.token) {
  const api = createApi(host.start.token);
  const store = listening(createStore({ api, pictures: createPictures(), host }), api.report, pageErrors);
  const follow = () => paint(store.get().theme);
  follow();
  store.subscribe(follow);
  const desk = createDesk(root, store);
  mountCanvas(desk);
  mountPanels(desk);
  host.waitFor(() => isInHand(desk) || isAnyKept());
  await store.start();
} else {
  // Opened by its bare address: without the token the server answers nothing.
  paint(followTheme(host, paint).theme);
  const text = h('p', { class: 'muted' }, 'Trang này chỉ mở được từ iVisual. Hãy đóng nó rồi mở Asset Board trong iVisual.');
  Object.assign(text.style, { display: 'grid', placeContent: 'center', height: '100%', padding: '24px', textAlign: 'center' });
  root.append(text);
}
