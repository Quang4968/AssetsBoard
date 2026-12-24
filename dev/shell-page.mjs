// The page of dev/shell.mjs: what iVisual does around the board, as far as the board can tell.

const STYLE = `
  :root { color-scheme: light; --bg: #f8f8f8; --card: #fff; --line: #ddd; --text: #333; --muted: #777; --main: #005fb8; }
  :root[data-theme=dark] { color-scheme: dark; --bg: #181818; --card: #262626; --line: #3a3a3a; --text: #ccc; --muted: #8a8a8a; --main: #0078d4; }
  * { box-sizing: border-box; }
  body { display: grid; grid-template-columns: 300px 1fr; height: 100vh; margin: 0;
    background: var(--bg); color: var(--text); font: 13px/1.5 -apple-system, "Segoe UI", system-ui, sans-serif; }
  aside { display: flex; flex-direction: column; gap: 10px; min-height: 0; padding: 12px; border-right: 1px solid var(--line); }
  header { display: flex; align-items: center; justify-content: space-between; }
  h1 { margin: 0; font-size: 14px; }
  ol { flex: 1; min-height: 0; margin: 0; padding: 0; overflow: auto; list-style: none; }
  li { margin-bottom: 8px; padding: 6px 10px; border-radius: 8px; overflow-wrap: anywhere; white-space: pre-wrap; }
  li.me { background: var(--card); border: 1px solid var(--line); }
  li.agent { color: var(--muted); }
  textarea { width: 100%; height: 96px; padding: 8px; border: 1px solid var(--line); border-radius: 8px; resize: vertical;
    background: var(--card); color: inherit; font: inherit; }
  label { display: flex; align-items: center; gap: 6px; }
  button { padding: 6px 12px; border: 1px solid var(--line); border-radius: 6px; background: var(--card); color: inherit; font: inherit; cursor: pointer; }
  button.main { border-color: var(--main); background: var(--main); color: #fff; }
  button:disabled { opacity: .5; }
  iframe { width: 100%; height: 100%; border: 0; }
  #dirty { color: var(--muted); font-size: 12px; }
`;

/** Runs in the browser. `start` holds the board's origin and its address for each theme. */
function host(start) {
  const $ = (id) => document.getElementById(id);
  const frame = $('board');
  const say = (who, text) => {
    const line = document.createElement('li');
    line.className = who;
    line.textContent = text;
    $('chat').append(line);
    line.scrollIntoView();
  };
  const post = (message) => frame.contentWindow.postMessage({ source: 'ikame-host', ...message }, start.origin);

  let theme = localStorage.theme ?? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  const paint = () => {
    document.documentElement.dataset.theme = localStorage.theme = theme;
    $('theme').textContent = theme === 'dark' ? 'Đổi sang nền sáng' : 'Đổi sang nền tối';
  };
  $('theme').onclick = () => { theme = theme === 'dark' ? 'light' : 'dark'; paint(); post({ type: 'theme', theme }); };

  addEventListener('message', ({ source, origin, data }) => {
    if (source !== frame.contentWindow || origin !== start.origin || data?.source !== 'ikame-asset-board') return;
    if (data.type === 'ready') post({ type: 'can', askAgent: true, reveal: true });
    if (data.type === 'askAgent') {
      // Below what is there: several requests can go to the agent together.
      $('text').value = [$('text').value.trimEnd(), data.text, ...data.files].filter(Boolean).join('\n');
      $('text').focus();
      $('text').scrollTop = $('text').scrollHeight;
    }
    if (data.type === 'reveal') say('agent', `iVisual sẽ mở thư mục này: ${data.path}`);
    if (data.type === 'dirty') $('dirty').textContent = data.dirty ? 'Board chưa lưu xong' : 'Board đã lưu';
  });

  $('send').onclick = async () => {
    const text = $('text').value.trim();
    if (text) say('me', text);
    $('text').value = '';
    $('send').disabled = true;
    try {
      const body = JSON.stringify({ delay: Number($('delay').value), failFirst: $('fail').checked });
      const { files, error } = await (await fetch('/agent', { method: 'POST', body })).json();
      say('agent', error ?? (files.length ? `Đã lưu vào inbox:\n${files.join('\n')}` : 'Không có ảnh nào đang chờ.'));
    } catch (error) { say('agent', `Agent giả không trả lời: ${error.message}`); } finally { $('send').disabled = false; }
  };
  paint();
  frame.src = start.addresses[theme];
}

/** JSON that cannot end the <script> it stands in. */
const inScript = (value) => JSON.stringify(value).replaceAll('<', '\\u003c');
const inText = (text) => text.replaceAll('&', '&amp;').replaceAll('<', '&lt;');

export const page = ({ origin, addresses, project }) => `<!doctype html>
<html lang="vi">
<meta charset="utf-8">
<title>Asset Board trong iVisual giả</title>
<link rel="icon" href="data:,">
<style>${STYLE}</style>
<aside>
  <header><h1>iVisual giả</h1><button id="theme" type="button"></button></header>
  <ol id="chat"><li class="agent">Project: ${inText(project)}</li></ol>
  <span id="dirty">Board đã lưu</span>
  <textarea id="text" aria-label="Khung chat" placeholder="Dán yêu cầu của board vào đây"></textarea>
  <label>Mỗi ảnh mất
    <select id="delay"><option value="300">0,3 giây</option><option value="3000">3 giây</option><option value="45000">45 giây như thật</option></select>
  </label>
  <label><input id="fail" type="checkbox"> Ảnh đầu tiên bị lỗi</label>
  <button id="send" class="main" type="button">Giả làm agent</button>
</aside>
<iframe id="board" title="Asset Board" allow="clipboard-read; clipboard-write"></iframe>
<script>(${host})(${inScript({ origin, addresses })});</script>
</html>
`;
