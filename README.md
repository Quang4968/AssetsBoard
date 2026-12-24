# Asset Board

Canvas để làm ảnh item cho game: dán danh sách món, nhờ agent của iVisual vẽ theo một bộ phong cách, chốt bản ưng, rồi xuất ra
thư mục đúng tên file của game.

## Dùng ngay, chưa cần iVisual gắn vào

Cần Node 24 trở lên. Bấm đúp **`Mo-Asset-Board.command`** (macOS) hoặc **`Mo-Asset-Board.bat`** (Windows), board mở trong trình
duyệt.

1. Tạo board rồi dán danh sách món từ Google Sheets hoặc Excel. Chỉ cần một món thì gõ thẳng mô tả vào khung ở dưới.
2. Mở khung ở dưới, chọn bộ phong cách: tối đa 3 ảnh mẫu và một câu quy tắc vẽ, đi kèm mọi yêu cầu.
3. Bấm **Tạo cả loạt**, đánh dấu món cần vẽ và chọn số bản, rồi bấm **Chép yêu cầu**. Dán vào chat của iVisual rồi gửi. Canvas
   để sẵn ô chờ, ảnh xong tự về đúng ô. Ô nào báo lỗi thì bấm **Thử lại** ngay trên ô đó.
4. Bấm vào ảnh ưng rồi nhấn `K` để chốt, ảnh có dấu tích xanh. Muốn đổi gì thì nhấn `R` rồi gõ điều muốn đổi: bản mới nằm cạnh
   ảnh cũ, có mũi tên nối.
5. Bấm nút xuất ở góc phải trên, rồi **Xuất vào thư mục**. Ảnh nằm trong `asset-board/exports/`. Ảnh nào đã sửa tay ở đó thì lần
   xuất sau được giữ nguyên.

Ảnh có sẵn thì kéo từ máy vào canvas: thả lên ảnh nào là vào món đó, thả ra chỗ trống thì board hỏi ảnh của món nào. Kéo ảnh trên
canvas đi đâu cũng được, vị trí được lưu lại; thả ảnh lên một dòng của danh sách món thì ảnh sang món đó. Bấm chuột phải để xem mọi
việc làm được với một ảnh.

| Phím | Việc |
| --- | --- |
| `K` | Chốt, nhấn lần nữa là bỏ chốt |
| `X` | Bỏ ảnh khỏi canvas. Muốn thấy lại thì bấm chuột phải trên nền, chọn **Hiện ảnh đã bỏ** |
| `R` | Vẽ lại từ ảnh đang chọn |
| `N` | Tạo thêm bản mới của món đó |
| `Tab` | Sang ảnh kế tiếp |
| `Shift` và bấm, hoặc kéo trên nền | Chọn nhiều ảnh |
| Cuộn, `⌘` và cuộn | Di chuyển, phóng to thu nhỏ |
| `F`, `A` | Xem hết, xếp lại |
| `⌘Z` | Hoàn tác, kể cả yêu cầu vừa gửi: các ô chờ biến mất |
| `?` | Xem hết các phím |

Trên Windows dùng `Ctrl` thay cho `⌘`.

Có bản mới thì bấm đúp lại file mở board: bản mới tự thay bản đang chạy, board và ảnh giữ nguyên.

Board và ảnh nằm trong thư mục `asset-board/` cạnh hai file trên. Muốn làm trong thư mục của game:

```bash
node mo-board.mjs /duong/dan/toi/project
```

## Gắn vào iVisual

Module đứng riêng, không dùng gói npm nào. Đội iVisual xem [docs/tich-hop.md](docs/tich-hop.md).

## Sửa code

| Lệnh | Việc |
| --- | --- |
| `npm run dev` | Mở trang giả làm iVisual với một dự án mẫu trong `tmp/`, có nút "Giả làm agent" vẽ ảnh thử |
| `npm run check` | Kiểm tra kiểu dữ liệu, mượn TypeScript có sẵn trong VS Code |
| `npm test` | Test phần luật, server, cắt ảnh và lưu file |
| `npm run flow` | Đi hết các việc trên Chrome ẩn bằng chuột và phím như người dùng thật, rồi xem file trên đĩa |
| `npm run build` | Tạo `dist/` để giao cho đội iVisual |

| Chỗ | Nội dung |
| --- | --- |
| `src/shared/types.ts` | Mọi kiểu dữ liệu và giao thức giữa các phần |
| `src/core/` | Luật: đọc danh sách dán vào, chia yêu cầu, chỗ của ảnh trên canvas, đặt tên file, hoàn tác, gộp việc của hai người |
| `src/server/` | Server nhỏ trên máy, đọc ghi file của dự án |
| `src/web/canvas/` | Canvas: ảnh, ô chờ, mũi tên, chuột, phím, menu chuột phải, thả ảnh |
| `src/web/panels/` | Những gì nổi trên canvas: hai thanh ở trên, khung mô tả ở dưới, danh sách món và board, phong cách, xuất, yêu cầu chưa xong |
| `src/web/app/` | Trạng thái, lưu file, nhận ảnh về, và `desk.ts`: các phần của trang nhờ nhau việc gì |
| `src/web/image/`, `src/web/host/` | Cắt ảnh, nói chuyện với iVisual |
| `dev/` | Trang giả làm iVisual, agent giả, các vòng đi thử `flow*.mjs`, công cụ chụp màn hình |
