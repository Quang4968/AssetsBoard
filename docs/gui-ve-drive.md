# Gửi quyết định và lỗi về Google Drive

Asset Board gửi được những gì người dùng quyết định trong app và những lỗi họ gặp về một bảng tính Google trong thư mục Drive của bạn. Cài một
lần, khoảng 5 phút, bằng tài khoản Google sở hữu thư mục. App không chứa mật khẩu hay key nào: nó chỉ biết một địa chỉ, và địa chỉ đó chỉ
thêm được dòng mới.

## Cài phía Google

Tên nút ghi kèm tiếng Anh, vì trang Apps Script thường hiện tiếng Anh. Trình duyệt đang đăng nhập nhiều tài khoản Google thì làm mọi bước trong cửa sổ ẩn
danh, chỉ đăng nhập tài khoản sở hữu thư mục: với nhiều tài khoản cùng lúc, trang Apps Script hay báo lỗi không mở được.

1. **Khoá thư mục trước.** Mở thư mục trên Drive, bấm **Chia sẻ** (Share), đổi **Bất kỳ ai có đường liên kết** thành **Hạn chế** (Restricted), rồi
   thêm từng người được xem. Bảng tính nằm trong thư mục nào thì theo quyền của thư mục đó.
2. Trong thư mục, bấm **Mới > Google Trang tính** (New > Google Sheets). Đặt tên, ví dụ `Asset Board`.
3. Trong bảng tính vừa tạo, mở **Tiện ích mở rộng > Apps Script** (Extensions > Apps Script). Xoá hết chữ có sẵn, dán toàn bộ file
   [drive/nhan.gs](../drive/nhan.gs), bấm biểu tượng **Lưu** (Save).
4. Ở thanh trên cùng chọn hàm `caiDat` rồi bấm **Chạy** (Run). Google hỏi quyền thì bấm **Xem xét quyền** (Review permissions), chọn tài khoản của bạn. Hiện “Google chưa xác minh ứng dụng
   này” là bình thường, vì ứng dụng chính là script bạn vừa dán: bấm **Nâng cao > Đi tới … (không an toàn) > Cho phép** (Advanced > Go to … (unsafe) >
   Allow). Chạy xong, bảng tính có thêm hai tab **Quyết định** và **Lỗi**.
5. Bấm **Triển khai > Tạo bản triển khai mới** (Deploy > New deployment). Bấm bánh răng, chọn **Ứng dụng web** (Web app). **Thực thi dưới tên**
   (Execute as): **Tôi** (Me). **Ai có quyền truy cập** (Who has access): **Bất kỳ ai** (Anyone). Bấm **Triển khai** (Deploy) rồi chép **URL ứng dụng web**,
   có dạng `https://script.google.com/macros/s/…/exec`.

Ở bước 5 đừng chọn “Bất kỳ ai có tài khoản Google” (Anyone with Google account): app không đăng nhập Google nên sẽ không gửi được.

## Nối app

1. Dán URL vào `package.json`, ô `reports.address`.
2. Thử đường gửi:

   ```bash
   npm run drive
   ```

   Lệnh này ghi một dòng thử vào bảng tính. Không ghi được thì nó nói sai ở đâu.
3. Đóng gói lại app:

   ```bash
   npm run mac
   ```

   ```bash
   npm run windows
   ```

   Hai lệnh này tạo `Asset-Board-<số bản>-mac.dmg` và `Asset-Board-<số bản>-windows.exe` trong `release/`. Phát cho mọi người
   theo mục [Phát hành bản mới](../README.md#phát-hành-bản-mới): bản đóng gói khi chưa có địa chỉ không hỏi và không gửi gì.

Để trống `reports.address` thì app không ghi, không gửi và không hỏi gì.

## App gửi gì

App chỉ gửi khi người dùng máy đó bấm **Đồng ý gửi**. Cửa sổ hỏi hiện lúc mở app cho tới khi họ trả lời, sau đó đổi lại lúc nào cũng được trong cửa sổ
**Phím tắt** (`?`). Bấm **Ngừng gửi** thì những gì chưa gửi bị xoá.

| Tab | Mỗi dòng là |
| --- | --- |
| Quyết định | Một việc người dùng làm: mở app, nhờ vẽ, chốt, loại, sửa tay, cắt, bỏ chờ, hoàn tác, đổi phong cách, thêm ảnh mẫu, chọn khuôn chung, nhờ AI xem kho, khôi phục ảnh, xuất ảnh, tải và cài bản mới… kèm tên món, mô tả đã gõ, phong cách, ai vẽ và mất bao lâu. Sửa quy tắc vẽ thì kèm cả câu quy tắc. Ảnh về cũng là một dòng |
| Lỗi | Một lần app báo lỗi: câu người dùng thấy, nguyên nhân bên dưới, và việc họ vừa làm. Ảnh của board thiếu file cũng là một dòng: tên các file đó, và máy còn ảnh nhỏ, ảnh AI đã trả về hay không |

Dòng nào cũng có tên dự án, bản app và bản hệ điều hành. Cột **Máy** là 5 chữ ngẫu nhiên, mỗi máy một mã, không kèm tên người. Ai cần giúp thì đọc cho bạn mã ghi ở cuối cửa sổ hỏi để tìm đúng dòng.

Mô tả và tên món là những gì đang có trên board, kể cả phần người làm chung gõ ở máy khác. Nhờ AI viết mô tả thì có tên AI, nó viết trên máy hay bằng khoá, và số skill, ghi nhớ đi kèm. Không gửi: ảnh, tên file trong kho ảnh mẫu, tài khoản, e-mail, đường dẫn trên máy, khoá, tên và nội dung của skill và ghi nhớ.

Bạn dời cột, thêm cột riêng như “Đã sửa”, đổi tên tab hay sắp xếp lại đều được: script tìm cột theo tiêu đề ở dòng 1, nên chỉ cần giữ nguyên chữ của các
tiêu đề có sẵn.

Máy không có mạng thì app giữ lại và gửi sau, nhiều nhất 400 gói. Câu trả lời của Google bị mất giữa chừng thì app gửi lại, và script nhận ra dòng đã có
nên không ghi trùng.

## Giữ địa chỉ

Ai có địa chỉ thì thêm được dòng bịa vào bảng tính, nên đừng đưa nó lên kho mã công khai. Script nhận nhiều nhất 20.000 dòng một ngày để không ai làm đầy bảng
tính trong một lúc. Có người gửi bậy thì vào **Triển khai > Quản lý các bản triển khai**, bấm **Lưu trữ** (Archive), xoá các dòng đó, tạo bản triển khai mới rồi phát
app có địa chỉ mới.

## Khi sửa script

Dán bản mới vào Apps Script, bấm **Lưu**, rồi **Triển khai > Quản lý các bản triển khai** (Deploy > Manage deployments), bấm bút chì, chọn **Phiên bản
mới** (New version) rồi **Triển khai**. Làm vậy địa chỉ giữ nguyên. Tạo bản triển khai mới thì ra địa chỉ khác, và app đang dùng không biết địa chỉ đó.
