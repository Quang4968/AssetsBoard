/** The window that asks whether whoever makes this app may be told what is decided in it, in a real browser: it asks once, and what was chosen can be changed. */
import assert from 'node:assert/strict';
import { act, js, open, press, see, words } from './page.ts';

const isOpen = () => js<boolean>(`document.querySelector('dialog.reports') !== null`);
const title = async () => (await words('dialog.reports .title')).join();
const isOn = () => js<boolean | null>('disk.reports.isOn');

act('it asks as soon as the page is there, says what is sent and what is not, and takes yes for an answer', async () => {
  await open('board=none&reports=asked');
  await see(`document.querySelector('dialog.reports')?.open`, 'the window');
  assert.equal(await title(), 'Gửi lựa chọn và lỗi về cho nhóm làm Asset Board?');
  assert.match((await words('dialog.reports')).join(), /Gửi.*mở app lúc nào.*sau bao lâu.*nhờ AI nào viết.*không kèm tên.*mô tả và quy tắc vẽ, kể cả của người làm chung.*Không gửi.*Ảnh, tài khoản, e-mail.*KQZTB/s);
  assert.equal(await isOn(), null);
  await press('Đồng ý gửi', 'dialog');
  await see(`!document.querySelector('dialog.reports')`, 'the window to go');
  assert.equal(await isOn(), true);
});

act('whoever puts it away has not agreed, and whoever has answered is not asked again', async () => {
  await open('board=none&reports=asked');
  await see(`document.querySelector('dialog.reports')?.open`, 'the window');
  await js(`document.querySelector('dialog.reports .card-head button').click()`);
  assert.deepEqual([await isOpen(), await isOn()], [false, null]);
  for (const way of ['on', 'off']) { await open(`board=some&reports=${way}`); assert.equal(await isOpen(), false, way); }
  await open('board=some');
  await js(`document.querySelector('.help-button').click()`);
  assert.equal(await js(`document.querySelector('.help-reports')`), null, 'nobody would be told, so there is nothing to choose');
});

act('what was chosen is changed in the window with the keys', async () => {
  await open('board=some&reports=on');
  await js(`document.querySelector('.help-button').click()`);
  await press('Dữ liệu gửi về nhóm làm app…', 'dialog');
  assert.equal(await title(), 'Đang gửi lựa chọn và lỗi về cho nhóm làm app');
  await press('Ngừng gửi', 'dialog');
  await see('disk.reports.isOn === false', 'the change');
  await js(`document.querySelector('.help-button').click()`);
  await press('Dữ liệu gửi về nhóm làm app…', 'dialog');
  assert.equal(await title(), 'Không gửi gì về cho nhóm làm app');
});

act('when it cannot be written down the window stays and says so', async () => {
  await open('board=none&reports=asked');
  await see(`document.querySelector('dialog.reports')?.open`, 'the window');
  await js(`disk.before = (call) => { if (call.startsWith('agree')) throw new Error('Ổ đĩa đã đầy.'); }`);
  await press('Đồng ý gửi', 'dialog');
  await see(`document.querySelector('dialog.reports .bad-text')?.hidden === false`, 'the reason');
  assert.match((await words('dialog.reports .bad-text')).join(), /Ổ đĩa đã đầy/);
});
