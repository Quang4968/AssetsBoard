# Có gì mới trong Asset Board

Mỗi bản một phần, bản mới nhất ở trên cùng. App đọc các dòng bắt đầu bằng `- ` để hiện trong cửa sổ báo bản mới, nên viết cho họa sĩ đọc: giờ làm được gì,
không nhắc tên file hay tên hàm. Mỗi bản nhiều nhất 12 dòng, mỗi dòng nhiều nhất 200 chữ cái.

## 0.5.0

- Chọn một ảnh, nhấn M rồi tả món mới cùng kiểu. Ảnh đó chỉ đi kèm làm mẫu. Nhấn Enter là gõ tiếp được món kế.
- Đang vẽ lại một ảnh mà câu gõ giống như tả món mới thì board nhắc. Lỡ rồi thì có Tách thành món mới trong Chuyển sang món khác.
- Tạo cả loạt ghi rõ đang tả chung mấy món, và có nút Gõ mô tả một món để quay lại.
- Kho ảnh mẫu: thả cả thư mục ảnh của game vào bộ phong cách, mỗi lần vẽ board tự chọn vài ảnh hợp món nhất để gửi kèm.
- Nhờ ChatGPT, Gemini hoặc Claude xem kho: AI ghi từ để tìm từng ảnh và đề xuất quy tắc vẽ, bạn đồng ý thì mới đổi.
- Khuôn chung: chọn một hình cho cả board, món mới vẽ từ hình đó và chỉ đổi những gì bạn tả.
- Ảnh thiếu file được ghi rõ trên canvas. Máy còn ảnh AI đã trả về thì bấm Khôi phục ảnh là có lại.
- Dán link hay đường dẫn trên máy vào mô tả thì board nhắc là AI không mở được, và bỏ chỗ đó khỏi câu gửi đi.
- App tự báo khi có bản mới và tự cài sau khi bạn bấm. Riêng bản này còn phải tải về rồi cài đè lên bản cũ một lần, board và ảnh giữ nguyên.
- Làm chung board qua Git thì nhắc mọi người cùng lên bản này. Board dùng khuôn chung thì máy còn bản 0.4.0 sẽ báo có file không đọc được.

## 0.4.0

- Có bộ cài cho Windows, không cần cài Node hay mở cửa sổ dòng lệnh nữa.
- Nhờ Gemini và Claude viết mô tả mà không cần API key.
- Mô tả do AI viết bám theo bộ phong cách của board.
