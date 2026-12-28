# Gắn Asset Board vào iVisual

Tài liệu cho đội iVisual. Module gồm một trang web tĩnh và một server Node nhỏ chạy trên máy người dùng, cùng khuôn với tab
Design. Không có gói npm, không gọi mạng ngoài, không chứa mật khẩu hay tài khoản nào, trừ khi app tự bật `chatgpt`, `writers` hoặc `reports` (ba mục
[Nhờ ChatGPT vẽ](#nhờ-chatgpt-vẽ), [Nhờ AI viết mô tả](#nhờ-ai-viết-mô-tả) và [Gửi quyết định và lỗi](#gửi-quyết-định-và-lỗi), mặc định đều tắt). Tuỳ chọn `updates` chỉ dành cho app Asset Board đóng gói, thứ tự thay
được chính nó: iVisual đừng truyền, trang sẽ không nói gì về bản mới. Trang cần Chromium 120 trở lên, server
cần Node 22 trở lên.

Trang là một canvas tự do: ảnh, ô chờ ảnh và mũi tên nằm trên canvas, các khung nổi ở mép. Canvas co theo cỡ của khung, nhỏ nhất là
560 × 420 px.

Server và tin nhắn đã chạy thử trong webview của VS Code 1.151 trên macOS với bản trước. Màn hình canvas chưa chạy thử ở đó và trong
iVisual. Trên Windows, cả server và canvas đã chạy thử trong app Asset Board.

## Việc cần làm

1. Giải nén `Asset-Board-<số bản>-ivisual.zip` rồi chép cả thư mục `asset-board/` trong đó vào app. Gói nằm trong thư mục
   `release/` của kho mã. Tự sửa mã nguồn thì chạy `npm run ivisual` để có gói mới (Node 24 trở lên).
2. Khi mở tab, chạy server cho thư mục dự án và lấy địa chỉ.
3. Hiện địa chỉ đó trong một khung (iframe) của webview.
4. Nghe và trả lời tin nhắn của trang.
5. Dừng server khi tab cuối cùng của dự án đã đóng, hoặc khi app chắc chắn thoát.

## Chạy server trong tiến trình của app

```js
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// Windows chỉ nhận địa chỉ file:// ở đây
const { startServer } = await import(pathToFileURL(join(app, 'asset-board/server/server.js')).href);

const board = await startServer({
  project: '/duong/dan/toi/project',             // chỉ đọc ghi trong <project>/asset-board/
  frameAncestors: ['vscode-webview:', 'vscode-file:'],
});
const address = board.address({ theme: 'dark', board: 'do-choi' }); // board: mở sẵn board nào, có thể bỏ
await board.stop();                              // khi xong
```

- Mỗi dự án một server. Tab thứ hai của cùng dự án dùng lại server đang chạy, chỉ gọi `address({ board })` của nó.
- Mở nhiều nhất 4 tab của một dự án, tính cả tab đang ẩn. Mỗi khung giữ một kết nối suốt lúc mở mà Chromium chỉ cho 6 kết nối tới một
  server, nên từ tab thứ sáu là không tab nào lưu hay nhận ảnh được nữa. Muốn mở thêm board thì gán địa chỉ mới cho khung của một tab
  đang mở.
- Hai app mở cùng một dự án thì app ghi trước được sửa. App kia sửa được ngay khi server đầu dừng, hoặc khoảng một phút sau khi
  tab bên đó đóng.
- `address` có mã truy cập ở phần sau dấu `#`. Không ghi địa chỉ này ra log.
- Bỏ khung trước rồi mới gọi `stop()` và chờ nó xong. Đừng gọi trong `before-quit`: lúc đó trang còn mở, sửa đổi cuối sẽ mất.
- Cổng được tính từ đường dẫn dự án nên lần nào cũng giống nhau. Trang nhớ board mở lần cuối, chỗ đang xem của từng board, cách
  hiện canvas (màu nền, tên món, mũi tên), ai vẽ và ai viết theo cổng đó.
- Server dừng đột ngột khi tab còn mở: giữ lại `board.token`, chạy lại với `token` đó, tab đang mở sẽ tự nối lại và lưu nốt phần dở.
  Chạy với mã mới thì tab cũ không lưu được nữa.

## Hoặc chạy thành tiến trình riêng

```bash
node asset-board/server/main.js --project /duong/dan --frame-ancestors "vscode-webview: vscode-file:" --with-parent
```

Tiến trình in một dòng JSON `{"origin": "...", "address": "...", "token": "..."}` rồi chạy tiếp. Muốn dùng lại mã của lần chạy
trước thì đặt nó vào biến môi trường `ASSET_BOARD_TOKEN`.

- `--with-parent` theo dõi stdin và tự dừng khi stdin đóng. Chạy bằng `child_process.spawn` với stdin là `'pipe'` và giữ ống đó
  mở. `utilityProcess` của Electron và `stdio: 'ignore'` không có stdin nên không dùng được tham số này.
- Muốn dừng thì gọi `child.stdin.end()`. Trên Windows `kill()` cắt ngang và làm mất sửa đổi cuối.
- Máy người dùng có thể không có Node: chạy bằng chính app với biến `ELECTRON_RUN_AS_NODE=1`.

## Đặt trang vào tab

- CSP của webview cần `frame-src http://127.0.0.1:*`. Khung không cần thuộc tính `allow`.
- Tạo webview với `retainContextWhenHidden: true`. Nếu khung bị huỷ mỗi lần chuyển tab thì chữ đang gõ và các bước hoàn tác mất.
- Bấm vào một file `.assetboard` khác khi tab đang mở: gán địa chỉ mới cho khung, trang lưu xong rồi tự nạp lại đúng board. Địa chỉ mang
  mã mới thì trang nạp lại ngay, phần chưa lưu được sẽ mất.
- Khi tab được chọn lại, hoặc khi người dùng quay lại từ ô chat, chờ khoảng 100 ms rồi gọi `frame.contentWindow.focus()`: canvas
  hoặc ô đang gõ nhận lại bàn phím. Không gọi thì phím của board chỉ chạy sau khi bấm chuột vào board.
- Khi board giữ bàn phím, phím tắt của app không tới được app, trừ phím có trong menu của macOS. Cần phím nào thì app tự bắt.
- Kéo ảnh từ Finder hoặc Explorer vào canvas: VS Code phủ vùng thả của nó lên tab rồi mở file thành tab mới. Nên tắt vùng thả đó
  cho tab này (`EditorDropTarget`, `WebviewWindowDragMonitor`). Chưa tắt thì người dùng giữ Shift khi kéo, chọn "Thêm ảnh từ máy"
  trong menu chuột phải của canvas, hoặc dán ảnh.

## Tin nhắn giữa trang và iVisual

Trang gửi bằng `window.parent.postMessage`, luôn có `source: 'ikame-asset-board'`. Sau `ready`, trang chờ tin đầu tiên của
iVisual (`can` hoặc `theme`) rồi mới gửi tiếp, và chỉ gửi tới đúng nguồn (origin) đã gửi tin đó.

| `type` | Kèm theo | iVisual làm gì |
| --- | --- | --- |
| `ready` | `contract: 1` | Trả lời bằng `can` rồi `theme`, mỗi lần nhận được. Số khác 1 thì báo cần cập nhật |
| `askAgent` | `text`, `files` | Thêm `text` vào ô chat, xuống dòng nếu ô đang có chữ, chưa gửi |
| `reveal` | `path` tính từ thư mục dự án | Mở Finder hoặc Explorer tại thư mục đó |
| `dirty` | `dirty: true` hoặc `false` | Hiện dấu chưa lưu trên tab |

iVisual gửi vào khung, luôn có `source: 'ikame-host'`.

| `type` | Kèm theo | Ý nghĩa |
| --- | --- | --- |
| `can` | `askAgent: true`, `reveal: true` | iVisual làm được những việc nào. Không gửi tin này thì trang chỉ dùng nút chép |
| `theme` | `theme: 'light'` hoặc `'dark'` | Đổi màu theo app. Trang chỉ có hai bảng màu này, theme khác thì gửi bảng gần nhất |

Ví dụ: `frame.contentWindow.postMessage({ source: 'ikame-host', type: 'theme', theme: 'dark' }, board.origin)`.

## Ảnh được tạo thế nào

Trong iVisual, board không tự gọi model. Nó viết một file yêu cầu vào dự án, người dùng đưa một câu vào chat, agent của iVisual đọc file đó, gọi
`generate_image` rồi lưu ảnh vào `inbox/`. Board để sẵn một ô chờ cho mỗi ảnh; thấy ảnh thì tự cắt và đặt vào ô của nó.

Agent cần làm được những việc này:

- Đọc được file trong thư mục dự án và ghi được vào `asset-board/boards/<board>/inbox/`. Câu gửi vào chat chứa đường dẫn đầy đủ, nên
  cửa sổ Agents không gắn với thư mục nào vẫn dùng được.
- Gửi kèm tới bốn ảnh trong `reference_images`, đúng những file ghi ở mục của từng ảnh và đúng thứ tự ở đó. Prompt gọi chúng là
  “reference image 1”, “reference image 2”, nên thiếu một ảnh hoặc đảo thứ tự là AI vẽ nhầm.
- Giữ nguyên prompt từng chữ, kể cả khi nó có cả tiếng Anh lẫn tiếng Việt.

Khi người dùng khoanh một vùng để vẽ lại, ảnh thứ hai gửi kèm là ảnh gốc có viền hồng quanh vùng đó. Agent không phải làm gì thêm.

Sau này nếu iVisual gọi thẳng dịch vụ ảnh, chỉ cần đọc `requests/<số>.json` và thả ảnh vào `inbox/` đúng tên trong đó. Không
phải sửa trang. Mỗi ảnh có `file`, `width`, `height`, `prompt` và các ảnh gửi kèm:

| Trường | Nội dung |
| --- | --- |
| `from`, `also` | Id các ảnh mà ảnh mới được vẽ ra từ đó. Tên file của một id nằm trong `items/*.json` |
| `area` | File trong `images/`: ảnh `from` có viền hồng quanh vùng cần vẽ lại, rộng hơn khi vùng chạm mép ảnh, hoặc `null` |
| `named` | Id các ảnh được nhắc bằng `@`, rồi tới các ảnh mà món mới lấy làm mẫu |
| `base` | Khuôn chung: tên file trong `refs/` của bộ phong cách, món mới được vẽ từ đó. Chỉ có khi board dùng khuôn chung |
| `samples` | Đúng những ảnh của bộ phong cách phải gửi kèm, tên file trong `refs/`. Chỉ có khi có ảnh trong kho hoặc khuôn chung đi kèm |
| `tries` | Đã xin lại mấy lần sau khi lỗi. Không có là 0. Không cần để vẽ |
| `wish`, `fill` | Câu người dùng gõ (ảnh được nhắc viết là `@[id]`) và giá trị của những từ như `<màu>`. Đã nằm sẵn trong `prompt` |
| `styleId` | Của cả yêu cầu: bộ phong cách của nó. File của `base` và `samples` nằm trong `asset-board/styles/<styleId>/refs/`. Đừng lấy bộ phong cách board đang dùng, vì người dùng có thể đã đổi |
| `by` | Của cả yêu cầu, không phải của từng ảnh. Là `chatgpt` thì ChatGPT trên máy tạo ra yêu cầu đang vẽ: đừng vẽ. Không có thì vẽ |
| `state` | Chỉ vẽ ảnh đang là `waiting`. Board ghi lại file này mỗi khi có ảnh về, có ảnh lỗi, người dùng bấm **Thử lại** hoặc bỏ yêu cầu |

Gửi theo thứ tự `base`, `from`, `also`, `area`, `named`, rồi tới `samples`. Không có `samples` thì thêm ảnh mẫu của bộ phong cách cho tới khi đủ bốn. Prompt không có chữ
“reference image” kèm số thì ngược lại: ảnh mẫu trước, ảnh của board ở cuối.

Chỉ vẽ yêu cầu có file `.md` cùng tên nằm cạnh. Không có file đó là yêu cầu tạo ở máy khác, về đây qua Git: ảnh sẽ về máy đó.

Không vẽ được ảnh nào thì ghi lý do vào `inbox/`, tên file như ảnh đó nhưng đuôi là `.error.txt`, ví dụ `R001kqvm-s01.error.txt`. Ô chờ
hiện lý do đó và nút **Thử lại**.

## Nhờ ChatGPT vẽ

App Asset Board cho Mac và Windows không có iVisual nên nhờ app ChatGPT trên cùng máy vẽ, bằng tài khoản người dùng đăng nhập ở đó. Việc này tắt sẵn,
chỉ bật khi gọi `startServer({ chatgpt: { openAddress } })`; `node asset-board/server/main.js` không có tuỳ chọn này. Khi bật, server làm thêm những
việc sau:

- Chạy chương trình `codex` nằm trong app ChatGPT và nói chuyện với nó qua stdin, stdout. Chương trình đó gọi OpenAI; server thì không.
- Gửi prompt và ảnh mẫu của những yêu cầu người dùng bấm vẽ. Ảnh nằm ngoài `asset-board/`, kể cả qua liên kết, thì không gửi. Codex tự gửi kèm
  file `AGENTS.md` trong thư mục `~/.codex` của người dùng, chưa có cách nào tắt; ghi nhớ, skill và cài đặt khác của họ thì không gửi.
- Lấy ảnh vẽ xong ở `~/.codex/generated_images/`, chép vào `inbox/` rồi xoá đúng file đó. Không đụng tới gì khác ngoài dự án.
- Mở trang đăng nhập hoặc trang tải app bằng `openAddress`. Trang web của board không tự nêu được địa chỉ nào.

**Không bật trong iVisual, trên máy share, hay trong bất cứ thứ gì bán ra hoặc chạy cho người khác dùng từ xa.** OpenAI cho app chạy tại máy
dùng cách đăng nhập này, và ghi rõ là chưa bao giờ cho phép với dịch vụ thương mại hoặc dịch vụ đặt trên server
([trang app-server](https://learn.chatgpt.com/docs/app-server), mục Auth endpoints). Với những trường hợp đó, họ chỉ sang
[Sign in with ChatGPT](https://developers.openai.com/siwc).

Mở cùng một thư mục ở app Asset Board và ở iVisual thì yêu cầu đang do ChatGPT vẽ có `by: "chatgpt"` và file `.md` của nó ghi là không còn gì
để làm, nên agent không vẽ trùng. Bản module trước 0.2.0 báo file đó là của bản mới hơn và không ghi đè.

## Nhờ AI viết mô tả

App Asset Board cho Mac, Windows và `mo-board.mjs` cho người dùng nhờ ChatGPT, Gemini hoặc Claude viết câu mô tả từ ý ngắn, xem [nho-ai-viet.md](nho-ai-viet.md). Nhờ AI xem kho ảnh mẫu cũng đi đường này. Việc này tắt sẵn, chỉ bật khi gọi `startServer`
với `writers`; `node asset-board/server/main.js` không có tuỳ chọn này. Tắt thì trang không hiện gì về nó (`Project.writes` là `false`) và các lời gọi trả về 404.

```js
await startServer({
  project,
  chatgpt: { openAddress },                       // có thì mới có ChatGPT trong danh sách AI viết
  writers: { folder: '/thu/muc/rieng/cua/app' },
});
```

| Trường của `writers` | Nội dung |
| --- | --- |
| `folder` | Bắt buộc. Thư mục riêng của app, ngoài dự án: `keys.json` giữ khoá, `ways.json` giữ cách nối đã chọn, `lore/` giữ skill, ghi nhớ người dùng thêm và lựa chọn cho từng dự án, `agy/` giữ chương trình của Google đã tải cho Gemini trên máy này |
| `fetch` | Hàm gọi mạng. Mặc định là `fetch` của Node, không biết proxy của máy. App Electron nên đưa `net.fetch` |
| `openAddress` | Hàm đưa một địa chỉ cho hệ điều hành mở: trang lấy khoá, và địa chỉ `claude://` của app Claude. Mặc định là của `chatgpt` |
| `shrink`, `comeBack`, `idle` | Không bắt buộc, chỉ dùng cho Claude trên máy này: thu nhỏ một ảnh, đưa cửa sổ của board ra trước khi có mô tả, và số giây người dùng chưa chạm bàn phím hay chuột. Mẫu cho Electron nằm trong `desktop/claude.mjs` và `desktop/main.mjs`. Không có `shrink` thì ảnh lớn không được gửi kèm |
| `home` | Thư mục nhà, để tìm skill và ghi nhớ, và để app Claude tìm thấy board. Mặc định là của người đang dùng máy, kể cả `CLAUDE_CONFIG_DIR` và `CODEX_HOME` nếu có đặt. Chạy thử thì truyền một thư mục tạm, để không đọc gì của họ |

- Server gọi thẳng `generativelanguage.googleapis.com` và `api.anthropic.com` bằng khoá của người dùng. ChatGPT được hỏi qua `codex` như khi vẽ, nên các điều kiện ở
  mục trên cũng áp dụng ở đây.
- Khoá được thử trước khi giữ. Trang chỉ nhận lại 4 chữ cuối. File khoá không mã hoá, chỉ đặt quyền cho riêng người dùng máy đó đọc.
- Không đưa `openAddress` nào thì nút mở trang lấy khoá không mở gì, người dùng phải tự gõ địa chỉ hiện bên cạnh.
- Server đọc skill và ghi nhớ của Claude, ChatGPT, Gemini trong thư mục nhà để hiện danh sách, và chỉ gửi đi những gì được đánh dấu. Nó không đọc hội thoại, đăng nhập
  hay cài đặt.
- Đừng bật trên máy nhiều người dùng chung một tài khoản hệ điều hành: ai mở board cũng dùng khoá, tiền và ghi nhớ của người đó.

Gemini trên máy này không cần khoá. Server tự chạy Antigravity CLI của Google và hỏi qua chương trình đó, bằng tài khoản Google đã đăng nhập ở đó:

- Chỉ khi người dùng bấm, server mới tải chương trình này từ Google (theo [ACP Registry](https://agentclientprotocol.com/get-started/registry), có kiểm tra SHA-256) hoặc để nó mở trang
  đăng nhập. Đừng đóng gói sẵn hay sửa nó: Google không cho.
- [Điều khoản của Google](https://antigravity.google/terms) cho cách này khi một người tự bấm từng câu, bằng tài khoản của mình. Đừng hỏi theo lịch hay tự hỏi lại, đừng gom nhiều người
  vào một tài khoản, đừng tính tiền riêng cho Gemini, và đừng nói như thể Google đứng sau app của bạn.
- Chương trình chạy thêm hai phút sau câu cuối, tốn khoảng 1 GB bộ nhớ, và MCP server người dùng đã cài cho Antigravity cũng chạy theo. `stop()` tắt nó.
- Chương trình giữ lại mỗi câu hỏi, kèm ảnh, trong thư mục riêng của nó trên máy. Server nhờ nó xoá những câu của mình sau khi nó tắt, hoặc ở lần chạy sau nếu app đóng trước đó.

Claude trên máy này không cần khoá. Người dùng tự gửi câu hỏi trong app Claude, app đó lấy yêu cầu và trả mô tả về qua phần nối `connector/Asset-Board.mcpb` trong bản build:

- Khi người dùng bấm, server tự mở app Claude, đưa phần nối cho app đó hoặc gõ sẵn một câu ở đó. App của bạn không được tự bấm gửi thay họ, cũng không gom yêu cầu của nhiều
  người vào một tài khoản: Anthropic chỉ cho người dùng tự hỏi bằng tài khoản của mình.
- Mỗi server đang chạy để một file nhỏ trong `~/.asset-board/doors/`, có cổng, một mã chỉ mở được phần `/claude/`, và một mã board gửi kèm mỗi câu trả lời để phần nối không nhầm nó với chương trình khác.
  `stop()` xoá file đó.
- Lời gọi nhờ viết đợi tới khi có mô tả, lâu nhất khoảng mười phút, và trong lúc đó giữ thêm một kết nối của khung.

## Gửi quyết định và lỗi

App Asset Board cho Mac, Windows và `mo-board.mjs` gửi được những gì người dùng quyết định và lỗi họ gặp về một bảng tính Google, xem
[gui-ve-drive.md](gui-ve-drive.md). Việc này tắt sẵn, chỉ bật khi gọi `startServer({ reports: { folder } })` và bản build có địa chỉ nhận trong
`package.json`, hoặc truyền thẳng `reports: { address, folder }`. `node asset-board/server/main.js` không có tuỳ chọn này.

- `folder` là thư mục riêng của app, ngoài dự án: ở đó có câu trả lời của người dùng và những dòng đang chờ gửi.
- Trang hỏi mỗi lần được mở, ở từng tab, cho tới khi người dùng trả lời. Chưa đồng ý thì không ghi và không gửi gì.
- Server bỏ đường dẫn, địa chỉ web và e-mail khỏi mọi câu trước khi ghi. Ảnh không bao giờ được gửi.
- App báo lỗi của riêng nó bằng `server.failed(ở_đâu, lỗi)`.

## File trong dự án

Board tự ghi `asset-board/.gitignore` cho những chỗ không đưa vào Git, app không phải làm gì.

```text
asset-board/
  styles/<bộ>/style.json, refs/        bộ phong cách và ảnh mẫu, dùng chung mọi board
  styles/<bộ>/library.json             kho ảnh mẫu và khuôn chung của từng board, ảnh nằm trong refs/. Ảnh bỏ khỏi kho vẫn còn trong refs/
  boards/<board>/<board>.assetboard    tên board, câu mô tả, cách xuất, cách tự xếp canvas
  boards/<board>/items/<món>.json      mỗi món một file, đỡ xung đột khi hai người cùng làm
  boards/<board>/layout.json           chỗ của từng ảnh và ô chờ trên canvas, mất file thì board tìm chỗ lại từ đầu
  boards/<board>/images/, thumbs/      ảnh đã cắt
  boards/<board>/images/vung-*.png     ảnh có một vùng được khoanh, file đuôi -trong.png cạnh nó là chính vùng đó (không đưa vào Git)
  boards/<board>/requests/             yêu cầu đã gửi (file .md cho agent không đưa vào Git)
  boards/<board>/inbox/                nơi agent thả ảnh (không đưa vào Git)
  exports/<board>/                     ảnh đã xuất (tờ tổng không đưa vào Git)
  exports/<board>/.xuat.txt            danh sách ảnh board đã ghi, để biết ảnh nào được sửa tay
  png/<board>/                         ảnh lẻ người dùng tự lưu ra (không đưa vào Git)
  trash/                               thứ đã bỏ, và ảnh AI đã trả về, để khôi phục ảnh thiếu file (không đưa vào Git)
```

Đăng ký đuôi `.assetboard` để bấm vào file là mở đúng tab: tên thư mục chứa file là `board` khi gọi `address`.

## An toàn

- Server chỉ nghe trên `127.0.0.1`, chặn trang web khác gọi vào, và cần mã truy cập cho mọi việc.
- Chỉ đọc ghi trong `asset-board/` của dự án, kể cả khi có liên kết trỏ ra ngoài. Bật `chatgpt` thì thêm ảnh ChatGPT vừa vẽ cho board, bật `reports` hoặc
  `writers` thì thêm thư mục mà app chỉ cho. Bật `writers` thì đọc thêm skill và ghi chú của các AI trên máy, và ghi
  một file vào `~/.asset-board/doors/`.
- Công cụ ảnh của iVisual để lại file ẩn cạnh ảnh có thông tin người chia sẻ máy. Board không đọc và không chép file đó.

## Khi cập nhật module

Khi thay trong app thì xoá thư mục `asset-board/` cũ của module rồi mới chép thư mục trong gói mới vào, đừng chép đè. Thư mục `asset-board/` trong dự án của người dùng là board và ảnh của họ, đừng đụng tới.

Ai sửa mã nguồn thì làm trong kho mã, không phải trong gói: chạy `npm test` và `npm run flow`, mở `npm run dev` để xem bằng mắt, rồi `npm run ivisual` để có gói mới.
Tin nhắn hoặc file trên đĩa đổi kiểu thì số `CONTRACT`, `FORMAT` hoặc `REQUEST_FORMAT` (riêng cho file yêu cầu) trong
`src/shared/types.ts` tăng; bản cũ gặp file mới sẽ không ghi đè. Yêu cầu có `base` mang số 4, module trước 0.5.0 không đọc được nó.

Tab còn mở trong lúc cập nhật không phải đóng: server mới chạy lại với `token` cũ thì trang nhận ra là bản khác, lưu xong rồi tự nạp
lại. Còn chữ chưa gửi, khung cắt, một cửa sổ đang mở hoặc ảnh sửa dở chưa lưu thì trang chờ người dùng làm xong đã.
