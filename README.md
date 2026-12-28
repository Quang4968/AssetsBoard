# Asset Board

Canvas để làm ảnh item cho game: dán danh sách món, nhờ ChatGPT trên máy bạn hoặc agent của iVisual vẽ theo một bộ phong cách, chốt bản
ưng, rồi xuất ra thư mục đúng tên file của game.

![Một board đã chốt xong](docs/man-hinh.png)

## App cho Mac

Dành cho máy Mac chip Apple (M1 trở lên), macOS 13 trở lên. Muốn vẽ ảnh thì cần thêm app ChatGPT, xem mục dưới.

1. Tải và mở [Asset-Board-0.2.0-mac.dmg](release/Asset-Board-0.2.0-mac.dmg), kéo **Asset Board** vào thư mục Applications, rồi mở nó ở đó.
2. macOS báo không xác minh được app, vì app nội bộ chưa đăng ký với Apple. Bấm **Xong**, mở Cài đặt hệ thống > Quyền riêng tư & Bảo mật,
   kéo xuống dưới rồi bấm **Vẫn mở**. Máy hỏi mật khẩu thì nhập mật khẩu đăng nhập máy. Từ lần sau bấm đúp là mở.

Board và ảnh nằm trong thư mục `Asset Board` ở thư mục nhà. Muốn dùng thư mục của game, hoặc mở lại board đã làm bằng bản chạy trong trình
duyệt: menu **Tệp > Mở thư mục khác…**, chọn thư mục đang chứa thư mục `asset-board/`.

Có bản mới thì thoát Asset Board, kéo bản mới vào Applications, chọn **Thay thế**, rồi làm lại bước 2. Board và ảnh giữ nguyên.

## Nối với ChatGPT

Board nhờ app ChatGPT trên máy bạn vẽ, bằng tài khoản ChatGPT của bạn. Không cần Terminal, không cần key, không phải chép dán.

1. Cài app ChatGPT từ [chatgpt.com/download](https://chatgpt.com/download/), mở lên và đăng nhập. Cần gói Plus trở lên hoặc tài khoản công ty,
   gói miễn phí chưa vẽ ảnh kiểu này được.
2. Trong board, bấm **Vẽ bằng ChatGPT**. Lần đầu có một cửa sổ hiện ra: thiếu app thì có nút tải, chưa đăng nhập thì có nút đăng nhập,
   đủ rồi thì ghi rõ đang dùng tài khoản nào, gói nào, còn bao nhiêu lượt.
3. Bấm **Vẽ bằng tài khoản này**. Từ đó ảnh tự về các ô chờ, 6 lượt vẽ một lúc, mỗi lượt khoảng một phút.

- Máy ngủ hay mất mạng giữa chừng thì board chờ rồi tự vẽ tiếp. Đóng app giữa chừng thì lần sau mở lại, bấm **Vẽ tiếp**.
- Hết lượt trong gói thì board dừng và báo lúc nào có lại. Tài khoản có mua credit thì board hỏi trước khi dùng tới credit.
- Muốn đổi tài khoản thì đổi trong app ChatGPT. Sang tài khoản hoặc gói khác, board dừng và hỏi lại rồi mới vẽ tiếp. Xem tài khoản đang
  dùng: mở khung mô tả, **Người vẽ > Tài khoản ChatGPT…**
- Mô tả, ảnh mẫu và ảnh cần vẽ lại được gửi tới OpenAI. Với gói cá nhân, OpenAI có thể dùng chúng để huấn luyện AI nếu bạn chưa tắt việc đó
  trong cài đặt của ChatGPT. Ảnh của game chưa ra mắt thì nên dùng tài khoản công ty.
- Vẫn muốn nhờ iVisual thì chọn **Người vẽ > iVisual**. Lựa chọn được nhớ theo từng thư mục.
- Làm chung board qua Git thì mọi người cùng lên bản này: bản 0.1.0 không mở được yêu cầu do ChatGPT vẽ.

Trong bản chạy trên trình duyệt, máy Mac cũng chọn được ChatGPT ở **Người vẽ**, mặc định vẫn là iVisual. Trên Windows chưa có.

## Dữ liệu gửi về nhóm làm app

Lần đầu mở, board có thể hỏi bạn có đồng ý gửi lựa chọn và lỗi về cho nhóm làm app không. Chỉ khi bạn bấm **Đồng ý gửi** thì board mới gửi: bạn
nhờ vẽ, chốt, loại, sửa, xuất ảnh nào, lúc nào và sau bao lâu; tên dự án, board, món, phong cách và mô tả trên board, kể cả của người làm chung;
lỗi gặp phải và ChatGPT có nối được không. Board không gửi ảnh, tài khoản, e-mail và đường dẫn trên máy.

Đổi lại lúc nào cũng được: mở cửa sổ **Phím tắt** (`?`), bấm **Dữ liệu gửi về nhóm làm app…** Ai lo phần nhận dữ liệu thì xem
[docs/gui-ve-drive.md](docs/gui-ve-drive.md).

## Dùng trong trình duyệt, cả trên Windows

Cần Node 24 trở lên. Bấm đúp **`Mo-Asset-Board.command`** (macOS) hoặc **`Mo-Asset-Board.bat`** (Windows), board mở trong trình
duyệt.

Có bản mới thì giải nén ra một thư mục mới, đừng chép đè lên thư mục cũ. Đóng bản cũ, chuyển thư mục `asset-board/` từ thư mục cũ
sang thư mục mới, rồi bấm đúp file mở board ở thư mục mới. Board nằm trong thư mục của game thì không phải chuyển: chạy lệnh ở dưới từ
thư mục mới, bản mới tự thay bản đang chạy, board và ảnh giữ nguyên.

Board và ảnh nằm trong thư mục `asset-board/` cạnh hai file trên. Muốn làm trong thư mục của game, ví dụ để làm chung qua Git, thì
đóng Asset Board, chuyển thư mục `asset-board/` đó sang thư mục của game (nếu đã có board), rồi từ đó luôn mở bằng lệnh này trong thư mục của tool:

```bash
node mo-board.mjs /duong/dan/toi/project
```

## Làm một bộ món

1. Tạo board rồi dán danh sách món từ Google Sheets hoặc Excel. Chỉ cần một món thì gõ thẳng mô tả vào khung ở dưới.
2. Mở khung ở dưới, chọn bộ phong cách: tối đa 3 ảnh mẫu và một câu quy tắc vẽ, đi kèm mọi yêu cầu.
3. Bấm **Tạo cả loạt**, đánh dấu món cần vẽ và chọn số bản, rồi bấm **Vẽ bằng ChatGPT**. Dùng iVisual thì nút đó là **Chép yêu cầu**: dán vào
   chat của iVisual rồi gửi. Canvas để sẵn ô chờ, ảnh xong tự về từng ô. Ô nào báo lỗi thì bấm **Thử lại** ngay trên ô đó.
4. Bấm vào ảnh ưng rồi nhấn `K` để chốt, ảnh có dấu tích xanh. Muốn đổi gì thì nhấn `R` rồi gõ điều muốn đổi: bản mới nằm cạnh
   ảnh cũ, có mũi tên nối.
5. Bấm nút xuất ở góc phải trên, rồi **Xuất vào thư mục**. Ảnh nằm trong `asset-board/exports/`. Ảnh nào đã sửa tay ở đó thì lần
   xuất sau được giữ nguyên. Đổi bản chốt, cỡ của món, khung vuông hay chừa mép thì
   ảnh sửa tay chuyển vào `asset-board/trash/`, board có báo.

Ảnh có sẵn thì kéo từ máy vào canvas: thả lên ảnh nào là vào món đó, thả ra chỗ trống thì board hỏi ảnh của món nào. Kéo ảnh trên
canvas đi đâu cũng được, vị trí được lưu lại; thả ảnh lên một dòng của danh sách món thì ảnh sang món đó. Bấm chuột phải để xem mọi
việc làm được với một ảnh.

| Phím | Việc |
| --- | --- |
| `K` | Chốt, nhấn lần nữa là bỏ chốt |
| `X` | Bỏ ảnh khỏi canvas. Muốn thấy lại thì bấm chuột phải trên nền, chọn **Hiện ảnh đã bỏ** |
| `R` | Vẽ lại từ ảnh đang chọn |
| `N` | Tạo thêm bản mới của món đó |
| `L` | Lấy lại câu mô tả của ảnh đang chọn, kể cả ô bị từ chối: sửa câu đó rồi vẽ lại |
| `E`, `C` | Sửa ảnh, cắt khung |
| `V` | So với ảnh gốc, hoặc so hai ảnh đang chọn |
| `Tab` | Sang ảnh kế tiếp |
| `Shift` và bấm, hoặc kéo trên nền | Chọn nhiều ảnh |
| Cuộn, `⌘` và cuộn | Di chuyển, phóng to thu nhỏ |
| `F`, `A` | Xem hết, xếp lại |
| `⌘Z` | Hoàn tác, kể cả yêu cầu vừa tạo: các ô chờ biến mất, ChatGPT dừng vẽ. Đã gửi vào chat của iVisual thì ảnh vẫn có thể về |
| `?` | Xem hết các phím |

Trên Windows dùng `Ctrl` thay cho `⌘`. Phím tắt không ăn thì tắt bộ gõ tiếng Việt (Unikey, EVKey) rồi nhấn lại.

## Sửa, so và thử nhiều bản

Chọn một ảnh trên canvas rồi làm tiếp với nó. Sửa, cắt hay vẽ lại đều ra một bản mới nằm cạnh, ảnh cũ giữ nguyên.

- **Sửa ảnh** (`E`): tô cọ, tẩy, đóng dấu, thêm chữ, chỉnh màu ngay trong board, xong thì bấm **Lưu thành bản mới**. Ảnh cũ đang chốt
  thì bản mới được chốt thay, tên file xuất ra vẫn như trước.
- **Chỉ vẽ lại một vùng**: nhấn `R`, bấm **Khoanh vùng**, khoanh chỗ cần đổi, ví dụ cái nơ, rồi bấm **Nhờ AI vẽ lại vùng này**. Gõ điều
  muốn có trong vùng và gửi như mọi yêu cầu. Phần ngoài vùng giữ như cũ. Khoanh chạm mép ảnh thì AI vẽ thêm được ra ngoài mép, ví dụ đội
  mũ cho gấu. AI vẽ lệch quá, không ghép vào được, thì ảnh về nguyên như AI vẽ và có dấu `!`.
- **Cắt khung** (`C`): kéo khung quanh phần cần lấy rồi bấm **Cắt**.
- **So hai ảnh** (`V`): kéo vạch ở giữa để so với ảnh gốc. Chọn hai ảnh trước thì so hai ảnh đó.
- **Lưu PNG**, trong menu chuột phải: ảnh nằm trong `asset-board/png/`, không lẫn với ảnh xuất cho game.

Trong khung mô tả ở dưới:

- Gõ `@` rồi chọn một ảnh để nhắc tới nó, ví dụ “nơ giống @Thỏ 1”. Ảnh đó được gửi kèm cho AI xem. Mỗi ảnh mới kèm được nhiều nhất
  4 ảnh, tính cả ảnh đang vẽ lại.
- Gõ `<màu>`, hoặc từ nào khác trong hai dấu `<` `>`, rồi điền các giá trị: đỏ, xanh lá, vàng. Mỗi giá trị ra một ảnh.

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
| `npm run mac` | Đóng app cho Mac thành file `.dmg` trong `release/`. Chỉ chạy trên máy Mac, lần đầu tải khung app Electron về `tmp/` (116 MB) |
| `npm run drive` | Thử đường gửi quyết định và lỗi về bảng tính trên Drive |
| `npm run flow:mac` | Đóng app rồi đi thử trong đó, không hiện cửa sổ nào |

| Chỗ | Nội dung |
| --- | --- |
| `src/shared/types.ts` | Mọi kiểu dữ liệu và giao thức giữa các phần |
| `src/core/` | Luật: đọc danh sách dán vào, chia yêu cầu, `@` và `<màu>`, câu gửi cho AI, chỗ của ảnh trên canvas, đặt tên file, hoàn tác, gộp việc của hai người |
| `src/server/` | Server nhỏ trên máy, đọc ghi file của dự án |
| `src/web/canvas/` | Canvas: ảnh, ô chờ, mũi tên, chuột, phím, menu chuột phải, thả ảnh |
| `src/web/edit/` | Cửa sổ sửa ảnh: công cụ, vùng chọn, lưu thành bản mới |
| `src/web/panels/` | Những gì nổi trên canvas: hai thanh ở trên, khung mô tả ở dưới, danh sách món và board, phong cách, xuất, yêu cầu chưa xong |
| `src/web/app/` | Trạng thái, lưu file, nhận ảnh về, và `desk.ts`: các phần của trang nhờ nhau việc gì |
| `src/web/image/`, `src/web/host/` | Cắt ảnh, nói chuyện với iVisual |
| `desktop/` | App cho Mac: cửa sổ, menu, nhớ thư mục đang mở, và cách đóng gói |
| `drive/` | Script nhận quyết định và lỗi, dán vào bảng tính trên Google |
| `dev/` | Trang giả làm iVisual, agent giả, các vòng đi thử `flow*.mjs`, công cụ chụp màn hình |
