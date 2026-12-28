# Asset Board

Canvas để làm ảnh item cho game: dán danh sách món, nhờ ChatGPT trên máy bạn hoặc agent của iVisual vẽ theo một bộ phong cách, chốt bản
ưng, rồi xuất ra thư mục đúng tên file của game.

![Một board đã chốt xong](docs/man-hinh.png)

## Tính năng

**Từ danh sách tới ảnh**

- **Dán danh sách món** từ Google Sheets hoặc Excel: board tự nhận cột mã, tên, mô tả, số ảnh, cỡ.
- **Vẽ cả loạt**: đánh dấu các món, chọn số bản mỗi món, ảnh tự về đúng ô. Món nhỏ được gộp tối đa 6 món một tờ rồi board tự cắt, đỡ tốn lượt.
- **Bộ phong cách**: ảnh mẫu và quy tắc vẽ đi kèm mọi yêu cầu, để cả bộ món ra cùng một kiểu. Một bộ dùng được cho nhiều board.
- **Kho ảnh mẫu**: thả cả thư mục ảnh của game vào bộ phong cách, mỗi lần vẽ board tự chọn vài ảnh hợp món nhất để gửi kèm.
- **Khuôn chung**: chọn một hình cho cả board, món mới vẽ từ hình đó và chỉ đổi những gì bạn tả, ví dụ một cái lọ với nhiều nhãn.
- **Nhờ AI viết mô tả**: gõ ý ngắn, ChatGPT, Gemini hoặc Claude viết thành câu đủ dáng và màu, hợp với bộ phong cách.

| Dán danh sách từ Google Sheets | Ảnh tự về từng ô |
| --- | --- |
| ![Dán danh sách từ Google Sheets](docs/anh/danh-sach-mon.png) | ![Ảnh tự về từng ô](docs/anh/dang-ve.png) |

| Bộ phong cách giữ cả bộ món cùng một kiểu | ChatGPT viết rõ ý “gấu bông đeo nơ” |
| --- | --- |
| ![Bộ phong cách giữ cả bộ món cùng một kiểu](docs/anh/bo-phong-cach.png) | ![ChatGPT viết rõ ý “gấu bông đeo nơ”](docs/anh/nho-ai-viet.png) |

**Chọn và sửa**

- **Canvas**: mọi bản của mọi món nằm trên một mặt phẳng, bản mới nối với ảnh gốc bằng mũi tên, board tự xếp cho dễ nhìn.
- **Vẽ lại từ một ảnh**, cả ảnh hoặc chỉ một vùng khoanh. Ảnh cũ luôn được giữ.
- **Món mới theo một ảnh đã có**: ảnh đó chỉ đi kèm làm mẫu, món mới đứng riêng. Gõ xong món này là gõ tiếp được món kế.
- **Thử nhiều bản một lần**: gõ `<màu>` rồi điền đỏ, xanh, vàng, mỗi giá trị ra một ảnh. Gõ `@` để nhắc tới ảnh khác làm mẫu.
- **Sửa ảnh ngay trong board**: cọ, tẩy, đóng dấu, đũa thần, thêm chữ, chỉnh màu, và xem thử ảnh ở cỡ trong game.
- **So hai ảnh** bằng vạch kéo, chốt bản ưng ngay trong cửa sổ so.

| Khoanh cái nơ để chỉ vẽ lại chỗ đó | Một câu, ba màu nơ |
| --- | --- |
| ![Khoanh cái nơ để chỉ vẽ lại chỗ đó](docs/anh/khoanh-vung.png) | ![Một câu, ba màu nơ](docs/anh/thu-nhieu-mau.png) |

| Đổi màu nơ bằng đũa thần | Kéo vạch để so hai bản |
| --- | --- |
| ![Đổi màu nơ bằng đũa thần](docs/anh/sua-anh.png) | ![Kéo vạch để so hai bản](docs/anh/so-hai-anh.png) |

**Giao cho game**

- **Xuất đúng tên file và đúng cỡ** của từng món, có thể đặt vào khung vuông, kèm một ảnh tổng hợp cả bộ.
- **Không mất việc đã làm**: ảnh sửa tay trong thư mục xuất không bị ghi đè, thứ đã bỏ nằm trong `asset-board/trash/`, và có hoàn tác.
- **Thiếu file ảnh thì biết ngay**: board ghi rõ trên ảnh, và cắt lại được từ ảnh AI đã trả về nếu máy còn giữ.
- **Làm chung qua Git**: board là các file trong thư mục của game, hai người cùng làm thì board gộp lại.

| Xuất đúng tên file và cỡ | Ảnh tổng hợp cả bộ |
| --- | --- |
| ![Xuất đúng tên file và cỡ](docs/anh/xuat.png) | ![Ảnh tổng hợp cả bộ](docs/anh/tong-quan.png) |

Ảnh chụp từ app thật, bản 0.4.0, chạy trên một board mẫu, nên thiếu vài nút mới của bản 0.5.0. Lượt vẽ và câu AI viết trong ảnh là dữ liệu mẫu, kết quả của bạn sẽ khác.

## Mục lục

- [Cài app](#cài-app), [lên bản mới](#khi-có-bản-mới) và [nối với ChatGPT](#nối-với-chatgpt)
- [Hướng dẫn sử dụng](#hướng-dẫn-sử-dụng): từ danh sách món tới ảnh trong thư mục của game
- [Nhờ AI viết mô tả](#nhờ-ai-viết-mô-tả)
- [Sửa, so và thử nhiều bản](#sửa-so-và-thử-nhiều-bản)
- [Canvas tự xếp](#canvas-tự-xếp)
- [Phím tắt](#phím-tắt)
- [Khi gặp trục trặc](#khi-gặp-trục-trặc)
- [Dữ liệu gửi về nhóm làm app](#dữ-liệu-gửi-về-nhóm-làm-app)
- [Dùng trong trình duyệt](#dùng-trong-trình-duyệt)
- Cho lập trình viên: [Gắn vào iVisual](#gắn-vào-ivisual), [Sửa code](#sửa-code)

## Cài app

Muốn vẽ ảnh thì cần thêm app ChatGPT, xem mục [Nối với ChatGPT](#nối-với-chatgpt).

### Trên Windows

Dành cho Windows 10 và 11 loại 64-bit. Máy dùng chip ARM thì cần Windows 11.

1. Tải [Asset-Board-0.5.0-windows.exe](release/Asset-Board-0.5.0-windows.exe) rồi bấm đúp. Trình duyệt hỏi có giữ file không thì chọn giữ (Keep).
2. Windows hiện khung xanh **Windows protected your PC** (Windows đã bảo vệ PC của bạn), vì app nội bộ chưa đăng ký với Microsoft. Bấm **More info**
   (Thông tin thêm), rồi bấm **Run anyway** (Vẫn chạy). Khung ghi **Smart App Control blocked an app that may be unsafe** thì không có nút đó, xem
   [Khi Smart App Control chặn](#khi-smart-app-control-chặn).
3. Đợi khoảng một phút, Asset Board tự mở, không cần quyền quản trị. Từ lần sau mở bằng biểu tượng ngoài Desktop hoặc trong menu Start.

Gỡ app: Cài đặt > Ứng dụng > Ứng dụng đã cài đặt, bấm **…** cạnh Asset Board rồi chọn **Gỡ cài đặt**. Board, ảnh, khoá API và cài đặt vẫn còn trên máy.

#### Khi Smart App Control chặn

Smart App Control là lớp bảo vệ của Windows 11, chặn app chưa có chữ ký số mà Microsoft chưa biết tới. Bộ cài Asset Board chưa có chữ ký số nên bị chặn,
tải lại file cũng vậy. Windows không cho phép riêng một app, nên chọn một trong hai cách:

- **Dùng trong trình duyệt**, không phải tắt bảo vệ, nên thử trước. Cài [Node](https://nodejs.org) từ bản 24.21, chép thư mục của tool về máy. Mở thư mục đó,
  bấm chuột phải vào chỗ trống, chọn **Open in Terminal** (Mở trong Terminal), gõ `node mo-board.mjs` rồi nhấn Enter. Giữ cửa sổ đó mở trong lúc làm.
  Cách này chưa được thử trên máy bật Smart App Control. Board nằm ở đâu thì xem [Dùng trong trình duyệt](#dùng-trong-trình-duyệt).
- **Tắt Smart App Control** rồi chạy lại bộ cài. Máy công ty thì hỏi người quản lý máy trước. Mở Settings > Privacy & security > Windows Security >
  App & browser control > Smart App Control settings, chọn **Off**. Tắt là mất lớp bảo vệ này với mọi app, không riêng Asset Board. Windows cập nhật gần đây
  cho bật lại ở cùng chỗ đó, nhưng bật lại thì Asset Board có thể bị chặn. Có máy phải cài lại Windows mới bật lại được, xem
  [giải thích của Microsoft](https://support.microsoft.com/en-us/topic/what-is-smart-app-control-285ea03d-fa88-4d56-882e-6698afdb7003).

### Trên Mac

Dành cho máy Mac chip Apple (M1 trở lên), macOS 13 trở lên.

1. Tải và mở [Asset-Board-0.5.0-mac.dmg](release/Asset-Board-0.5.0-mac.dmg), kéo **Asset Board** vào thư mục Applications, rồi mở nó ở đó.
2. macOS báo không xác minh được app, vì app nội bộ chưa đăng ký với Apple. Bấm **Xong**, mở Cài đặt hệ thống > Quyền riêng tư & Bảo mật,
   kéo xuống dưới rồi bấm **Vẫn mở**. Máy hỏi mật khẩu thì nhập mật khẩu đăng nhập máy. Từ lần sau bấm đúp là mở.

### Board nằm ở đâu

Board và ảnh nằm trong thư mục `Asset Board` ở thư mục nhà (`C:\Users\<tên bạn>\Asset Board` trên Windows). Muốn dùng thư mục của game, hoặc
mở lại board đã làm bằng bản chạy trong trình duyệt: menu **Tệp > Mở thư mục khác…**, chọn thư mục đang chứa thư mục `asset-board/`.

### Khi có bản mới

**Đang dùng bản 0.4.0 trở về trước**: tải bản 0.5.0 ở trên về và cài đè lên một lần, board và ảnh giữ nguyên. Trên Windows chỉ cần bấm đúp file mới, app đang mở thì
bộ cài xin đóng nó. Trên Mac thì thoát Asset Board trước, kéo bản mới vào Applications, chọn **Thay thế**, rồi làm lại bước 2.

**Từ bản 0.5.0**, app tự báo khi có bản mới và cài giúp bạn:

1. Góc phải trên hiện nút **Có bản mới**. Bấm vào để xem bản đó có gì, rồi bấm **Tải bản mới**. Cứ làm tiếp trong lúc tải.
2. Tải xong, nút đổi thành **Cài bản mới**. Gửi hoặc chép lại chữ đang gõ dở trong khung mô tả, rồi bấm nút đó và bấm **Cài và mở lại**. Asset Board lưu, đóng lại, thay bản mới
   rồi tự mở đúng thư mục đang làm. Đang sửa dở ảnh hoặc ChatGPT đang vẽ thì app hỏi trước.

- Muốn xem ngay có bản mới không: bấm **Kiểm tra bản mới…** trong cửa sổ **Phím tắt** (`?`), hoặc trong menu **Asset Board** trên Mac, **Trợ giúp** trên Windows.
- App hỏi GitHub lúc mới mở, sau đó 6 giờ một lần. Nó chỉ hỏi có bản nào mới, không gửi gì về bạn, board hay ảnh. Như khi mở một trang web, GitHub thấy địa chỉ mạng của máy.
- Không cài được thì app nói lý do và bạn vẫn dùng tiếp bản đang có. Bấm **Mở trang tải về** để tải bộ cài rồi cài đè như trên.
- **Làm chung một board thì mọi người cùng lên bản 0.5.0 một lượt.** Máy còn bản 0.4.0 vẫn mở được board, nhưng không thấy kho ảnh mẫu, và báo có file không đọc được khi ai đó
  đã vẽ theo khuôn chung.

Mỗi bản có gì mới: [docs/ban-moi.md](docs/ban-moi.md).

## Nối với ChatGPT

Board nhờ app ChatGPT trên máy bạn vẽ, bằng tài khoản ChatGPT của bạn. Không cần Terminal, không cần key, không phải chép dán.

1. Cài app ChatGPT từ [chatgpt.com/download](https://chatgpt.com/download/), mở lên và đăng nhập. Cần gói Plus trở lên hoặc tài khoản công ty,
   gói miễn phí chưa vẽ ảnh kiểu này được.
2. Trong board, bấm **Vẽ bằng ChatGPT**. Lần đầu có một cửa sổ hiện ra: thiếu app thì có nút tải, chưa đăng nhập thì có nút đăng nhập,
   đủ rồi thì ghi rõ đang dùng tài khoản nào, gói nào, còn bao nhiêu lượt.
3. Bấm **Vẽ bằng tài khoản này**. Từ đó ảnh tự về các ô chờ, 6 lượt vẽ một lúc, mỗi lượt khoảng một phút.

![Cửa sổ nối với ChatGPT, ghi rõ tài khoản và số lượt đã dùng](docs/anh/noi-chatgpt.png)

- Máy ngủ hay mất mạng giữa chừng thì board chờ rồi tự vẽ tiếp. Đóng app giữa chừng thì lần sau mở lại, bấm **Vẽ tiếp**.
- Hết lượt trong gói thì board dừng và báo lúc nào có lại. Tài khoản có mua credit thì board hỏi trước khi dùng tới credit.
- Muốn đổi tài khoản thì đổi trong app ChatGPT. Sang tài khoản hoặc gói khác, board dừng và hỏi lại rồi mới vẽ tiếp. Xem tài khoản đang
  dùng: mở khung mô tả, **Người vẽ > Tài khoản ChatGPT…**
- Tên món, mô tả, quy tắc và ảnh mẫu của bộ phong cách, vài ảnh trong kho, khuôn chung, ảnh cần vẽ lại, ảnh lấy làm mẫu và ảnh nhắc bằng `@` được gửi tới OpenAI.
  Với gói cá nhân, OpenAI có thể dùng chúng để huấn luyện AI nếu bạn chưa tắt việc đó trong cài đặt của ChatGPT. Ảnh của game chưa ra mắt thì nên dùng tài khoản công ty.
- Vẫn muốn nhờ iVisual thì chọn **Người vẽ > iVisual**. Lựa chọn được nhớ theo từng thư mục.
- Làm chung board qua Git thì mọi người cùng lên một bản, xem [Khi có bản mới](#khi-có-bản-mới).

Trên Windows, app ChatGPT cần Windows 10 bản 2004 trở lên, nặng khoảng 860 MB và hỏi quyền quản trị lúc cài: máy công ty thì nhờ IT cài giúp.
Bản tên **ChatGPT Classic** là bản cũ, không vẽ được ở đây.

Trong bản chạy trên trình duyệt cũng chọn được ChatGPT ở **Người vẽ**, mặc định vẫn là iVisual.

## Hướng dẫn sử dụng

Phần này đi hết một vòng: tạo board, dán danh sách, chọn phong cách, vẽ, chốt rồi xuất. Trước đó cần [cài app](#cài-app) và
[nối với ChatGPT](#nối-với-chatgpt).

### Màn hình có gì

| Chỗ | Để làm gì |
| --- | --- |
| Góc trái trên | Mở danh sách món (`P`). Bấm vào tên board để đổi board, tạo **Board mới**, đổi tên hoặc bỏ board |
| Giữa màn hình | Canvas: ảnh, ô đang chờ ảnh và mũi tên nối bản mới với ảnh gốc. Bấm chuột phải vào ảnh hoặc vào nền để xem mọi việc làm được |
| Góc phải trên | Hoàn tác, xem hết, cỡ xem, **Tự xếp**, số ảnh đang chờ hoặc lỗi, nút xuất kèm số ảnh đã chốt, nút **Có bản mới** khi có, phím tắt |
| Khung ở dưới | Gõ mô tả để vẽ một món, hoặc bấm **Tạo cả loạt** để vẽ nhiều món |

### Bước 1: Tạo board và dán danh sách món

Mỗi board giữ một bộ món, ví dụ Đồ chơi hay Nhà bếp. Lần đầu mở app, gõ tên rồi bấm **Tạo board**.

Chép các ô trong Google Sheets hoặc Excel, bấm vào canvas rồi nhấn `⌘V` (`Ctrl+V` trên Windows). Cửa sổ **Thêm món từ danh sách** cho xem trước
những gì đọc được, đánh dấu món cần thêm rồi bấm **Thêm món**. Ví dụ một bảng:

| Mã | Tên | Mô tả | Số ảnh | Cỡ |
| --- | --- | --- | --- | --- |
| 501 | Gấu bông | nâu, đeo nơ xanh | 1 | 256 |
| 502 | Bình thuỷ tinh | trong, hơi xanh | 1 | 256 |

![Cửa sổ thêm món: bên trái là ô vừa dán, bên phải là những món đọc được](docs/anh/danh-sach-mon.png)

- Có dòng tiêu đề thì cột nằm ở đâu cũng được. Không có thì cột theo thứ tự: mã, tên, mô tả, số ảnh, cỡ.
- Không có bảng thì gõ mỗi dòng một tên món.
- **Mã** dùng để đặt tên file lúc xuất. **Số ảnh** là số ảnh cần chốt cho món đó. **Cỡ** là cạnh dài của ảnh xuất ra, tính bằng px, để trống thì giữ cỡ gốc.
- Muốn sửa một món thì mở danh sách món (`P`) rồi bấm hình bút chì ở dòng đó. Trong danh sách còn tìm được theo mã, tên, mô tả, và lọc món **Chưa chốt đủ**,
  **Chờ ảnh**, **Cần xem lại**.

Chỉ cần một món thì bỏ qua bước này, gõ thẳng mô tả vào khung ở dưới.

### Bước 2: Chọn bộ phong cách

Bộ phong cách giữ cho cả bộ món cùng một kiểu, nên làm trước khi vẽ loạt đầu tiên.

1. Mở khung ở dưới (`/`), bấm **Chưa chọn phong cách** ở góc trái khung, chọn **Bộ mới** rồi đặt tên. Đã có bộ thì chọn ngay trong menu đó.
2. Thêm tối đa 3 **ảnh mẫu** đã có của game: bấm dấu cộng, thả hoặc dán ảnh. Ảnh trên canvas thì bấm chuột phải, chọn **Dùng làm ảnh mẫu**.
   Từ ảnh thứ tư trở đi, ảnh vào [kho ảnh mẫu](#kho-ảnh-mẫu).
3. Viết **quy tắc vẽ**, tiếng Anh thì ảnh ra đúng hơn. Ví dụ: `Soft painterly illustration, warm cozy palette, light from the upper left, no heavy outline, three-quarter view.`

Các board trong cùng thư mục dùng chung những bộ này: sửa một bộ là sửa cho mọi board đang dùng nó.

![Khung bộ phong cách với ba ảnh mẫu và quy tắc vẽ](docs/anh/bo-phong-cach.png)

#### Kho ảnh mẫu

Game đã có sẵn vài chục tới vài trăm ảnh thì đưa cả vào kho của bộ phong cách. Mỗi lần vẽ, board tự chọn những ảnh hợp món nhất để gửi kèm.

1. Bấm tên phong cách ở góc trái khung mô tả, chọn **Sửa ảnh mẫu và quy tắc**. Thả cả thư mục ảnh vào khung vừa mở, hoặc bấm **Thêm cả thư mục…**. Mỗi bộ giữ nhiều nhất
   300 ảnh, thư mục nhiều hơn thì board lấy rải đều trong các thư mục con. Tờ ghép nhiều món thì cắt rời từng món trước.
2. Board tìm ảnh theo tên file và tên thư mục con. Tên file không nói lên gì thì bấm **Mở kho**, rồi **Nhờ ChatGPT xem kho** (đổi sang Gemini hoặc Claude ở mũi tên bên cạnh): AI ghi
   vài từ cho từng ảnh và đề xuất quy tắc vẽ, kèm lời giải thích tiếng Việt. Quy tắc của bạn chỉ đổi khi bạn bấm **Dùng quy tắc này**.
3. Gõ mô tả thì nút cạnh tên phong cách hiện những ảnh sẽ đi kèm. Bấm vào đó để đổi ảnh, tự chọn ảnh trong kho, hoặc **Không kèm ảnh từ kho**.

- AI không học thuộc cả kho. Mỗi ảnh mới kèm được nhiều nhất 4 ảnh, tính cả ảnh mẫu, khuôn chung và ảnh của board. Ảnh mẫu đã đủ 3 thì kho góp được nhiều nhất 1 ảnh: bớt ảnh
  mẫu thì kho góp được nhiều hơn.
- Bấm vào một ảnh trong kho để xem và sửa **Từ để tìm ảnh này**.
- Kho nằm trong thư mục board nên đi theo Git. Thêm xong, board báo kho nặng thêm bao nhiêu MB.

#### Khuôn chung

Dùng khi cả board là một hình, chỉ khác phần bên trên: một cái lọ với nhiều nhãn, một nhân vật với nhiều bộ đồ.

- Bấm chuột phải vào ảnh trên canvas, chọn **Dùng làm khuôn chung**. Ảnh trong kho thì bấm vào nó rồi bấm nút cùng tên. Từ đó món mới trên board này vẽ từ hình đó, bạn chỉ cần tả phần
  khác đi. Mỗi board có một khuôn, và board phải có bộ phong cách trước.
- Vẽ lại một ảnh (`R`) thì theo chính ảnh đó, không theo khuôn chung.
- Đổi hoặc tắt: trong khung **Bộ phong cách**, bấm **Đổi…** hoặc **Tắt** ở mục **Khuôn chung**.
- AI có thể vẽ lệch khuôn. Gặp ảnh như vậy thì nhấn `N` để vẽ bản khác.

### Bước 3: Vẽ

1. Bấm **Tạo cả loạt**. Bảng hiện sẵn những món chưa có ảnh, đánh dấu món cần vẽ. Bấm vào dòng chữ đếm món ở trên bảng để đổi sang món chưa chốt đủ hoặc mọi món.
   Câu ở trên bảng là câu chung cho mọi món đã đánh dấu, `<tên>` và `<mô tả>` được thay bằng chữ của từng món. Muốn tả một món thôi thì bấm **Gõ mô tả một món**.
2. Chọn **Số bản mỗi món**, từ 1 đến 4, và **Cách tạo**:
   - **Gộp nhiều món một tờ**: tối đa 6 món một lượt vẽ, board tự cắt ra từng ảnh. Món có cỡ trên 440 px vẫn được vẽ riêng.
   - **Từng món**: mỗi món một lượt, chậm hơn và tốn lượt hơn.
3. Muốn mô tả kỹ hơn thì [nhờ AI viết](#nhờ-ai-viết-mô-tả) cho cả loạt trước khi vẽ.
4. Xem dòng tổng cạnh nút, ví dụ “6 món, 12 ảnh, khoảng 2 phút”, rồi bấm **Vẽ bằng ChatGPT**. Dùng iVisual thì nút đó là **Chép yêu cầu**: dán vào
   chat của iVisual rồi gửi.

![Khung tạo cả loạt: 12 món, mỗi món 2 bản](docs/anh/tao-ca-loat.png)

Canvas để sẵn ô chờ, ảnh xong tự về từng ô. Ô nào báo lỗi thì bấm **Thử lại** ngay trên ô đó. Bấm vào số ảnh đang chờ ở góc phải trên để xem các yêu cầu chưa xong,
xin lại hoặc **Bỏ chờ**.

![Một nửa ảnh đã về, các món còn lại đang chờ](docs/anh/dang-ve.png)

### Bước 4: Chọn bản ưng, vẽ lại bản chưa ưng

- **Chốt**: bấm vào ảnh rồi nhấn `K`, ảnh có dấu tích xanh. Món chỉ cần một ảnh thì chốt bản khác là bản cũ tự bỏ chốt.
- **Đổi một điểm**: nhấn `R` rồi gõ điều muốn đổi, ví dụ “đổi nơ sang màu đỏ”. Bản mới nằm cạnh ảnh cũ, có mũi tên nối.
- **Thêm bản khác**: nhấn `N`, khung mô tả mở ra với món đó, rồi bấm vẽ.
- **Món mới cùng kiểu**: chọn một ảnh, nhấn `M`, tả món mới rồi nhấn Enter. Ảnh đó chỉ đi kèm làm mẫu, món mới đứng riêng. Ô gõ trống ngay để gõ món kế tiếp.
  Món nào chưa gửi được thì khung ghi rõ tên, bấm **Lấy lại** để có lại câu đó.
- **Bỏ**: nhấn `X`. Ảnh chỉ ẩn khỏi canvas, lấy lại được.
- **Phân vân giữa hai bản**: chọn cả hai rồi nhấn `V`, kéo vạch để so, bấm **Chốt bản này**.

Đang chọn ảnh thì hai nút **Bản mới** và **Món mới** trên khung mô tả cho biết câu bạn gõ sẽ ra gì. Câu giống như tả một món mới mà đang để **Bản mới** thì board nhắc. Lỡ vẽ thành bản
của món khác thì bấm chuột phải vào ảnh, chọn **Chuyển sang món khác** rồi **Tách thành món mới**.

Cần sửa tay, cắt khung hoặc chỉ vẽ lại một vùng thì xem [Sửa, so và thử nhiều bản](#sửa-so-và-thử-nhiều-bản).

Ảnh có sẵn thì kéo từ máy vào canvas: thả lên ảnh nào là vào món đó, thả ra chỗ trống thì board hỏi ảnh của món nào. Kéo ảnh trên
canvas đi đâu cũng được, ảnh nằm yên ở đó tới lần canvas tự xếp sau (xem [Canvas tự xếp](#canvas-tự-xếp)); thả ảnh lên một dòng của
danh sách món thì ảnh sang món đó.

### Bước 5: Xuất cho game

Bấm nút xuất ở góc phải trên (`⌘E`, trên Windows là `Ctrl+E`), xem lại danh sách file sẽ ghi, rồi bấm **Xuất vào thư mục**. Ảnh nằm trong `asset-board/exports/<board>/`.

| Lựa chọn | Việc |
| --- | --- |
| **Mẫu tên file** | Ghép từ `{mã}`, `{tên}`, `{số}`, `{số2}`, `{bộ}`. Mặc định `{mã}-{số}`, ví dụ `501-1.png` |
| **Đúng cỡ của từng món** | Thu ảnh về cỡ đã ghi. Ảnh nhỏ hơn cỡ đó thì giữ nguyên, không phóng to |
| **Đặt vào khung vuông** | Mọi ảnh thành hình vuông, chọn được phần trăm chừa mép |
| **Kèm ảnh tổng hợp** | Thêm một ảnh xếp cả bộ món cạnh nhau, đúng tỉ lệ, để xem chung |

Thiếu mã hoặc trùng tên file thì board chỉ ra món cần sửa trước khi xuất.

![Khung xuất với tên file và cỡ của từng ảnh](docs/anh/xuat.png)

Ảnh nào đã sửa tay trong thư mục xuất thì lần xuất sau được giữ nguyên. Đổi bản chốt, cỡ của món, khung vuông hay chừa mép thì
ảnh sửa tay chuyển vào `asset-board/trash/`, board có báo.

## Nhờ AI viết mô tả

Gõ ý ngắn như “gấu bông đeo nơ”, Gemini, Claude hoặc ChatGPT viết thành câu mô tả đủ dáng và màu, hợp với bộ phong cách của board, rồi ChatGPT vẽ theo câu đó.

1. Mở khung mô tả, gõ ý của bạn rồi bấm **Nhờ ChatGPT viết rõ hơn**. Nút ghi tên AI đang chọn, bấm mũi tên bên cạnh để đổi. ChatGPT dùng
   luôn tài khoản đang vẽ. Lần đầu chọn Gemini hoặc Claude, một cửa sổ dẫn bạn nối từng bước bằng tài khoản của bạn, không cần khoá, gói miễn
   phí cũng được. Có khoá API thì vẫn dùng khoá được.
2. Đọc lại, sửa nếu cần, rồi bấm vẽ. Không ưng thì bấm **Lấy lại câu của tôi**. Không muốn đọc lại thì bật **Viết xong vẽ luôn** trong menu bên cạnh.
3. Muốn AI viết theo cách của nhóm bạn thì mở **Skill và ghi nhớ dùng kèm…** trong menu đó, đánh dấu những gì cho nó đọc.

Claude viết trong app Claude: mỗi lần nhờ, app đó mở ra với một câu gõ sẵn, bạn bấm gửi, rồi mô tả tự về board.

![Câu ChatGPT viết theo bộ phong cách TidySort, có nút lấy lại câu của mình](docs/anh/nho-ai-viet.png)

Với tài khoản cá nhân, Google và Anthropic có thể dùng và đọc những gì gửi đi, trừ khi bạn đã tắt việc đó. Khoá Gemini miễn phí thì luôn như vậy, không tắt
được. Điều cần giữ kín thì đừng gửi. Gần đây vài người gọi Antigravity của Google từ chương trình khác báo bị Google chặn mà không rõ lý do: muốn chắc thì dùng khoá API.

Cách nối, giá, skill, những gì gửi đi và cách xử lý khi lỗi: [docs/nho-ai-viet.md](docs/nho-ai-viet.md).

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

![Sửa ảnh: chọn cái nơ bằng đũa thần rồi đổi màu, bên phải là ảnh ở cỡ trong game](docs/anh/sua-anh.png)

![Khoanh vùng cái nơ rồi nhờ AI vẽ lại vùng này](docs/anh/khoanh-vung.png)

![So bản gốc và bản mới của tách sứ](docs/anh/so-hai-anh.png)

Trong khung mô tả ở dưới:

- Gõ `@` rồi chọn một ảnh để nhắc tới nó, ví dụ “nơ giống @Thỏ 1”. Ảnh đó được gửi kèm cho AI xem. Mỗi ảnh mới kèm được nhiều nhất
  4 ảnh, tính cả ảnh đang vẽ lại và khuôn chung.
- Gõ `<màu>`, hoặc từ nào khác trong hai dấu `<` `>`, rồi điền các giá trị: đỏ, xanh lá, vàng. Mỗi giá trị ra một ảnh.
- AI không mở được link hay đường dẫn trên máy bạn, nên board nhắc và bỏ chỗ đó khỏi câu gửi đi. Thả ảnh hoặc cả thư mục vào bộ phong cách thì dùng được.

![Ba bản nơ đỏ, xanh lá, vàng từ một câu](docs/anh/thu-nhieu-mau.png)

## Canvas tự xếp

Mỗi lần tạo ảnh, board xếp lại cả canvas cho dễ nhìn: ô chờ đứng bên phải ảnh gốc, ảnh cùng một món nằm gần nhau, rồi màn hình chuyển
tới chỗ ảnh đang vẽ.

- **Trả ảnh về chỗ cũ**: bấm **Trả về chỗ cũ** trong thông báo vừa hiện, hoặc bấm nút **Tự xếp** (hình ba ô nối nhau) ở góc phải trên rồi chọn
  **Trả ảnh về chỗ trước khi tự xếp**. Ảnh đang nhờ vẽ vẫn về, và từ đó board này không tự xếp nữa. Còn `⌘Z` thì bỏ luôn yêu cầu vừa tạo.
- **Tắt hoặc bật lại cho một board**: bấm nút **Tự xếp**, chọn **Tự xếp mỗi khi tạo ảnh**. Mỗi board nhớ riêng, ai làm chung board đó
  cũng theo.
- **Đổi cách xếp**: trong menu đó chọn **Theo món**, **Theo ảnh gốc**, **Lưới**… Những lần sau board xếp theo cách đó.
- **Làm chung qua Git**: hai người cùng nhờ vẽ một lúc thì sau khi gộp, board tự xếp lại một lần, hai máy thấy như nhau. Mọi người nên
  cùng lên bản mới, vì bản cũ sửa board thì lựa chọn tắt tự xếp bị mất.

## Phím tắt

| Phím | Việc |
| --- | --- |
| `K` | Chốt, nhấn lần nữa là bỏ chốt |
| `X` | Bỏ ảnh khỏi canvas. Muốn thấy lại thì bấm chuột phải trên nền, chọn **Hiện ảnh đã bỏ** |
| `R` | Vẽ lại từ ảnh đang chọn |
| `N` | Tạo thêm bản mới của món đó |
| `M` | Vẽ món mới, ảnh đang chọn chỉ đi kèm làm mẫu |
| `⌘Enter` trong khung mô tả | Gửi thành món mới, rồi gõ món kế tiếp |
| `↑` trong ô trống | Lấy lại câu vừa gửi |
| `L` | Lấy lại câu mô tả của ảnh đang chọn, kể cả ô bị từ chối: sửa câu đó rồi vẽ lại |
| `E`, `C` | Sửa ảnh, cắt khung |
| `V` | So với ảnh gốc, hoặc so hai ảnh đang chọn |
| `Tab` | Sang ảnh kế tiếp |
| `Shift` và bấm, hoặc kéo trên nền | Chọn nhiều ảnh |
| Cuộn, `⌘` và cuộn | Di chuyển, phóng to thu nhỏ |
| `F`, `A` | Xem hết, xếp lại cả canvas. Đang chọn từ hai ảnh thì `A` chỉ xếp các ảnh đó |
| `⌘Z` | Hoàn tác, kể cả yêu cầu vừa tạo: các ô chờ biến mất, ảnh khác về chỗ cũ, ChatGPT dừng vẽ. Đã gửi vào chat của iVisual thì ảnh vẫn có thể về |
| `?` | Xem hết các phím |

Trên Windows dùng `Ctrl` thay cho `⌘`. Phím tắt không ăn thì tắt bộ gõ tiếng Việt (Unikey, EVKey) rồi nhấn lại.

## Khi gặp trục trặc

| Thấy gì | Làm gì |
| --- | --- |
| Phím tắt không ăn | Tắt bộ gõ tiếng Việt (Unikey, EVKey) rồi nhấn lại |
| Các món lệch phong cách nhau | Thêm ảnh mẫu và quy tắc cho [bộ phong cách](#bước-2-chọn-bộ-phong-cách), rồi vẽ lại món bị lệch |
| Ô chờ báo lỗi | Bấm **Thử lại** trên ô. Muốn đổi câu mô tả thì chọn ô đó, nhấn `L`, sửa rồi vẽ lại |
| Ảnh có dấu `!` | Board không chắc đã cắt hoặc ghép đúng. Mở ra xem, cần thì cắt lại (`C`) hoặc vẽ lại (`R`) |
| Ảnh ghi **Thiếu file ảnh** | Làm chung thì đợi file tải về, có file là ảnh tự hiện. Không thấy về thì bấm **Khôi phục ảnh** trên ảnh đó: board cắt lại từ ảnh AI đã trả về, chỗ nằm và dấu chốt giữ nguyên. Không có nút này thì nhấn `N` để vẽ bản khác |
| Ảnh về nhầm món | Bấm chuột phải vào ảnh, chọn **Chuyển sang món khác** |
| Board báo **Chỉ xem** | Một Asset Board khác đang mở thư mục này. Đóng nó, kể cả cửa sổ dòng lệnh nếu có |
| Lỡ tay xoá hay đổi | `⌘Z`. Món, board và ảnh xuất đã bỏ thì tìm trong `asset-board/trash/`. Đừng dọn thư mục này vội: ảnh AI đã trả về cũng nằm ở đó, thiếu nó thì không khôi phục ảnh được |
| Nút vẽ mờ, board báo **Chưa đọc được kho ảnh mẫu** | File kho đang bị phần mềm khác giữ, hoặc hỏng, nên board chưa biết khuôn chung. Dòng báo ở trên canvas nói vì sao. Đọc lại được thì board tự tiếp tục |
| Board báo có file không đọc được, vì **Asset Board bản mới hơn** đã lưu nó | Người làm chung đã lên bản mới. [Lên bản mới](#khi-có-bản-mới) rồi mở lại |
| **Chưa cập nhật được** ở góc phải trên | Bấm vào đó để xem lý do, rồi thử lại hoặc bấm **Mở trang tải về** |

Lỗi khi nối ChatGPT xem ở [Nối với ChatGPT](#nối-với-chatgpt), lỗi khi nhờ AI viết xem ở [docs/nho-ai-viet.md](docs/nho-ai-viet.md#khi-không-được).

## Dữ liệu gửi về nhóm làm app

Lần đầu mở, board có thể hỏi bạn có đồng ý gửi lựa chọn và lỗi về cho nhóm làm app không. Chỉ khi bạn bấm **Đồng ý gửi** thì board mới gửi: bạn
mở app lúc nào; nhờ vẽ, chốt, loại, sửa, khôi phục, xuất ảnh nào, lúc nào và sau bao lâu; thêm ảnh mẫu, chọn khuôn chung, cập nhật app; nhờ AI nào viết, trên máy hay bằng khoá, kèm mấy skill và ghi nhớ, không kèm tên hay nội dung của chúng; tên dự án, board, món, phong cách,
cùng mô tả và quy tắc vẽ, kể cả của người làm chung; lỗi gặp phải, ảnh nào của board thiếu file, ChatGPT có nối được không, bản app và bản hệ điều hành. Board không gửi ảnh, tài khoản, e-mail và đường dẫn trên máy.

Đổi lại lúc nào cũng được: mở cửa sổ **Phím tắt** (`?`), bấm **Dữ liệu gửi về nhóm làm app…** Ai lo phần nhận dữ liệu thì xem
[docs/gui-ve-drive.md](docs/gui-ve-drive.md).

## Dùng trong trình duyệt

Cần Node 24 trở lên, trên Windows thì từ bản 24.21. Bấm đúp **`Mo-Asset-Board.command`** (macOS) hoặc **`Mo-Asset-Board.bat`** (Windows),
board mở trong trình duyệt.

Bản chạy trong trình duyệt không tự báo và không tự lên bản mới. Có bản mới thì giải nén ra một thư mục mới, đừng chép đè lên thư mục cũ. Đóng bản cũ, chuyển thư mục `asset-board/` từ thư mục cũ
sang thư mục mới, rồi bấm đúp file mở board ở thư mục mới. Board nằm trong thư mục của game thì không phải chuyển: chạy lệnh ở dưới từ
thư mục mới, bản mới tự thay bản đang chạy, board và ảnh giữ nguyên.

Board và ảnh nằm trong thư mục `asset-board/` cạnh hai file trên. Muốn làm trong thư mục của game, ví dụ để làm chung qua Git, thì
đóng Asset Board, chuyển thư mục `asset-board/` đó sang thư mục của game (nếu đã có board), rồi từ đó luôn mở bằng lệnh này trong thư mục của tool:

```bash
node mo-board.mjs /duong/dan/toi/project
```

## Gắn vào iVisual

Module đứng riêng, không dùng gói npm nào. Đội iVisual lấy `Asset-Board-<số bản>-ivisual.zip` trong [release/](release/): trong đó có thư mục
`asset-board/` để chép vào app và tài liệu, bắt đầu từ [tich-hop.md](docs/tich-hop.md).

## Sửa code

| Lệnh | Việc |
| --- | --- |
| `npm run dev` | Mở trang giả làm iVisual với một dự án mẫu trong `tmp/`, có nút "Giả làm agent" vẽ ảnh thử |
| `npm run check` | Kiểm tra kiểu dữ liệu, mượn TypeScript có sẵn trong VS Code |
| `npm test` | Test phần luật, server, cắt ảnh và lưu file |
| `npm run flow` | Đi hết các việc trên Chrome ẩn bằng chuột và phím như người dùng thật, rồi xem file trên đĩa |
| `npm run build` | Tạo `dist/`, bản chạy được của `src/` |
| `npm run ivisual` | Đóng gói cho đội iVisual thành file `.zip` trong `release/` |
| `npm run mac` | Đóng app cho Mac thành file `.dmg` trong `release/`. Chỉ chạy trên máy Mac, lần đầu tải khung app Electron về `tmp/` (116 MB) |
| `npm run windows` | Đóng bộ cài cho Windows thành file `.exe` trong `release/`, mất khoảng bốn phút. Cũng chỉ chạy trên máy Mac và cần NSIS (`brew install makensis`), lần đầu tải khung app về `tmp/` (151 MB). Thêm `-- --quick` thì xong trong nửa phút nhưng file nặng hơn, để thử |
| `npm run drive` | Thử đường gửi quyết định và lỗi về bảng tính trên Drive |
| `npm run flow:mac` | Đóng app rồi đi thử trong đó, kể cả lên bản mới, không hiện cửa sổ nào |
| `npm run release` | Kiểm tra bản sắp phát hành, chưa đổi gì trên GitHub, xem [Phát hành bản mới](#phát-hành-bản-mới). Chỉ chạy trên máy Mac |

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
| `desktop/` | App cho Mac và Windows: cửa sổ, menu, nhớ thư mục đang mở, cách đóng gói (`mac.mjs`, `windows.mjs`, `ivisual.mjs` cho đội iVisual, bộ cài `setup.nsi`), thay bản mới (`replace.mjs`) và phát hành (`release.mjs`) |
| `drive/` | Script nhận quyết định và lỗi, dán vào bảng tính trên Google |
| `dev/` | Trang giả làm iVisual, agent giả, nơi phát hành giả, các vòng đi thử `flow*.mjs`, công cụ chụp màn hình |

Phần nhờ AI viết mô tả nằm ở nhiều chỗ:

| File | Nội dung |
| --- | --- |
| `src/core/writing.ts`, `src/core/lore.ts` | Câu hỏi gửi cho AI và cách đọc câu trả lời; đọc skill, ghi nhớ và giới hạn độ dài |
| `src/server/writers.ts`, `keyed.ts` | Các AI viết được, chỗ giữ khoá; gọi Gemini và Claude |
| `src/server/agy.ts`, `agyline.ts`, `agywords.ts`, `agyprogram.ts`, `agytraces.ts` | Gemini trên máy này: đang ở bước nào và từng câu hỏi; nói chuyện với Antigravity CLI của Google; ghép câu hỏi, đọc câu trả lời và lỗi; tìm hoặc tải chương trình đó; xoá hội thoại nó giữ lại. `dev/try-agy.mjs` thử với chương trình thật |
| `src/server/desk.ts`, `door.ts`, `claudeapp.ts`, `connector/` | Claude trên máy này: yêu cầu nằm chờ, app Claude lấy nó qua phần nối rồi trả mô tả về; tìm và mở app đó |
| `src/server/lore.ts`, `writing.ts` | Tìm skill và ghi nhớ trên máy; gom mô tả, ảnh và phong cách cho một lần viết |
| `src/web/app/writing.ts`, `way.ts` | Phía trang: gọi server, nhớ ai viết |
| `src/web/panels/promptwriter.ts`, `link.ts`, `keys.ts`, `lore.ts` | Hàng nút trong khung mô tả, cửa sổ nối với Gemini và Claude, cửa sổ khoá, cửa sổ **Skill và ghi nhớ** |

Kho ảnh mẫu, ảnh thiếu file và cập nhật:

| File | Nội dung |
| --- | --- |
| `src/core/library.ts`, `librarylook.ts` | Chọn ảnh trong kho cho từng món; câu hỏi khi nhờ AI xem kho và cách đọc câu trả lời |
| `src/core/missing.ts`, `originals.ts` | Ảnh nào thiếu file và câu báo; tìm ảnh AI đã trả về trong `trash/` để cắt lại |
| `src/core/reading.ts` | Câu gõ là món mới hay sửa ảnh; tìm link và đường dẫn trong câu |
| `src/server/updates.ts` | Tìm, kiểm tra chữ ký và tải bản mới. Chỉ app đóng gói dùng |

### Phát hành bản mới

App tìm bản mới ở trang Releases của kho mã này và chỉ nhận bản nào có chữ ký đúng khoá. Người dùng đọc những dòng trong [docs/ban-moi.md](docs/ban-moi.md).

**Làm khoá, một lần duy nhất**, trước khi đóng gói bản 0.5.0:

```bash
npm run release -- --new-key
```

- Khoá nằm ở `~/.config/asset-board/release-key.pem` trên máy này. Chép ngay một bản vào trình quản lý mật khẩu.
- Lệnh in ra nửa công khai của khoá: dán nó vào `updates.keys` trong `package.json`.
- Đừng đưa file khoá lên Git hay gửi qua chat: ai có nó thì cài được chương trình lên máy của mọi người dùng. Mất nó thì mọi người phải cài tay thêm một lần.
- Muốn đổi khoá thì **thêm** khoá mới vào cuối file khoá, ngay dưới khoá cũ (dời file cũ đi, chạy lại lệnh trên, rồi dán khoá cũ vào đầu file mới), và thêm nửa công khai của nó vào `updates.keys`, cạnh dòng cũ. Giữ cả hai tới khi không còn
  ai dùng bản chỉ biết khoá cũ. Thay hẳn khoá cũ thì `npm run release` từ chối, vì app đang ở máy mọi người sẽ không tin bản mới.
- Mất hẳn khoá cũ mới dùng `npm run release -- --publish --lost-key`, rồi nhắn mọi người tải về cài đè lên.
- `updates.keys` còn trống thì app không tìm và không nói gì về bản mới, và `npm run release` từ chối.
- Trang Releases phải mở được mà không cần đăng nhập, vì app không có tài khoản GitHub nào. Kho mã còn riêng tư thì `npm run release` từ chối. Muốn giữ mã riêng tư thì để bản phát hành ở một kho công khai khác: đổi `updates.address`, và sửa `release.mjs` để đưa lên kho đó.

**Mỗi lần ra bản:**

1. Tăng `version` trong `package.json`, viết phần của bản đó ở đầu `docs/ban-moi.md`, đổi tên hai file tải ở mục [Cài app](#cài-app), rồi commit.
2. Chạy `npm run mac`, `npm run windows` và `npm run ivisual`. Đóng gói sau khi commit, trên cùng một máy và cùng bản Node với bước 4: file nào cũ hơn lần sửa cuối, hoặc làm từ mã khác với mã đang có ở đây, thì không phát hành được.
3. Commit hai bộ cài và gói cho iVisual trong `release/` rồi đẩy lên GitHub.
4. Chạy `npm run release`. Lệnh này soát số bản, hai bộ cài, gói cho iVisual, khoá và các dòng có gì mới, in ra những gì mọi người sẽ thấy, và chưa đổi gì trên GitHub. Cần
   [GitHub CLI](https://cli.github.com) (`gh`) đã đăng nhập.
5. Đọc lại, rồi chạy lệnh dưới đây để đưa ra cho mọi người. App đang mở thấy bản mới trong vòng 6 giờ.

```bash
npm run release -- --publish
```
