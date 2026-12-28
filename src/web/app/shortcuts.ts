/** The keys of the page as a person reads them: in menus, in tooltips, and in the window that lists them all. What they do is in canvas/keys.ts. */

export const isMac = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? '');
const COMMAND = isMac ? '⌘' : 'Ctrl';
const SHIFT = isMac ? '⇧' : 'Shift';
/** ⌘Z here, Ctrl+Z on Windows. */
export const command = (key: string): string => (isMac ? `⌘${key}` : `Ctrl+${key}`);
const shifted = (key: string): string => (isMac ? `⇧${key}` : `Shift+${key}`);
export const both = (key: string): string => (isMac ? `⇧⌘${key}` : `Ctrl+Shift+${key}`);
/** Windows people look for this one. The other works as well. */
export const REDO = isMac ? both('Z') : command('Y');
/** The key held for a second thing: pictures that do not stick to lines, a row of the list that goes up or down. */
export const OPTION = isMac ? 'Option' : 'Alt';

/** A letter that only a program for typing Vietnamese makes. With Unikey on, W comes as ư, and no shortcut is heard. */
export const isRetyped = ({ key, metaKey, ctrlKey, altKey }: KeyboardEvent): boolean =>
  !metaKey && !ctrlKey && !altKey && /^(?:[aeiouy][\u0300-\u0303\u0306\u0309\u031b\u0323]+|đ)$/iu.test(key.normalize('NFD'));
export const RETYPED = 'Bộ gõ tiếng Việt đang bật nên phím tắt không ăn. Tắt bộ gõ rồi nhấn lại.';

export const SHORTCUTS: [what: string, keys: string][] = [
  ['Mở khung mô tả', '/'], ['Gửi yêu cầu', 'Enter'], ['Chốt, bỏ chốt', 'K'], ['Bỏ ảnh, lấy lại', isMac ? 'X hoặc ⌫' : 'X hoặc Delete'],
  ['Nhắc ảnh khác trong mô tả', '@'], ['Thử nhiều màu một lần', '<màu>'], ['Vẽ lại từ ảnh đang chọn', 'R'],
  ['Vẽ món mới theo ảnh đang chọn', 'M'], ['Gửi thành món mới rồi gõ món kế', command('Enter')], ['Lấy lại câu vừa gửi', '↑ trong ô trống'], ['Tạo thêm bản mới', 'N'],
  ['Lấy lại câu mô tả', 'L'], ['Sửa ảnh', 'E'], ['Cắt khung', 'C'], ['So với ảnh gốc, so hai ảnh', 'V'], ['Ảnh kế tiếp, ảnh trước', `Tab, ${shifted('Tab')}`],
  ['Chọn hết', command('A')], ['Chọn thêm', `${SHIFT} hoặc ${COMMAND} và bấm`], ['Chọn một vùng', 'Kéo trên nền'],
  ['Dời từng chút', `Mũi tên, ${SHIFT} dời 10`], ['Xếp lại canvas, hoặc các ảnh đang chọn', 'A'], ['Hoàn tác, làm lại', `${command('Z')}, ${REDO}`],
  ['Xem hết, xem ảnh đang chọn', `F, ${shifted('F')}`], ['Phóng tới một ảnh', 'Bấm đúp'], ['Di chuyển', 'Cuộn, hoặc Space và kéo'],
  ['Phóng to, thu nhỏ, 100%', `${COMMAND} và cuộn, ${command('0')}`], ['Danh sách món', 'P'], ['Tìm món', command('F')], ['Xuất', command('E')],
  ['Dán danh sách món, dán ảnh', command('V')], ['Bỏ chọn, đóng', 'Esc'], ['Bảng phím tắt này', '?'],
];
