// Tries the way to the sheet that whoever makes this app has set up, see docs/gui-ve-drive.md: node dev/drive.mjs [address]
// Without an address it takes the one in package.json. It adds one row to the tab "Quyết định".
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const address = process.argv[2] ?? JSON.parse(readFileSync(join(import.meta.dirname, '../package.json'), 'utf8')).reports?.address;
const end = (code, ...lines) => { console[code ? 'error' : 'log'](lines.join('\n')); process.exit(code); };
if (!address) end(1, 'Chưa có địa chỉ. Dán URL ứng dụng web vào ô reports.address trong package.json, hoặc viết nó sau lệnh này.');
if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(address) && !/^http:\/\/127\.0\.0\.1:/.test(address)) {
  end(1, `Đây không phải URL ứng dụng web: ${address}`, 'URL đúng bắt đầu bằng https://script.google.com/macros/s/ và kết thúc bằng /exec.');
}

async function ask(more) {
  const answer = await fetch(address, { ...more, signal: AbortSignal.timeout(30_000) }).catch((error) => end(1, `Không nối được tới Google: ${error.cause?.message ?? error.message}`));
  const text = await answer.text();
  try { return JSON.parse(text); } catch {
    return end(1, `Google trả về một trang web (mã ${answer.status}) thay vì câu trả lời của script.`,
      'Vào Triển khai > Quản lý các bản triển khai, xem lại “Ai có quyền truy cập” đã là “Bất kỳ ai” chưa, rồi chép lại URL.');
  }
}
const there = await ask();
if (!there.ok) end(1, `Script trả lời: ${there.error ?? JSON.stringify(there)}`);
const row = { id: `thu-${Date.now().toString(36)}`, kind: 'decision', at: new Date().toISOString(), machine: 'THỬ', what: 'Dòng thử', more: 'gửi bằng npm run drive, xoá được' };
const said = await ask({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ events: [row] }) });
if (!said.ok) end(1, `Script nhận được nhưng không ghi được: ${said.error}`);
end(0, `Đã ghi ${said.added} dòng thử vào tab “Quyết định”. Mở bảng tính sẽ thấy dòng có mã máy THỬ.`);
