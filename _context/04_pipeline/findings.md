# Phát hiện và ý tưởng cho pipeline sinh bản đồ

Trạng thái: ý tưởng đã thống nhất hướng, chưa implement.

## 1. Bảng ở thang máy là danh bạ, không phải bản đồ

- Bảng danh bạ tầng (ví dụ Tháp B, BV Đa khoa khu vực Thủ Đức) cho biết khoa nào ở tầng nào và mã phòng. Bảng không cho biết vị trí.
- Mã phòng lệch với số tầng. Tầng 1 dùng mã G2.x, tầng 4 dùng mã G5.x. Nguyên nhân chưa rõ. Pipeline không được tự suy đoán. Agent phải hỏi team hoặc tìm bằng chứng khác.
- Bảng có lỗi. Bản dịch tiếng Anh của "Quầy thanh toán và phát thuốc dịch vụ" bị ghi trùng với dòng thuốc BHYT. Dữ liệu chụp tại chỗ cũng có nhiễu, nên cần đối chiếu nhiều nguồn.
- Mã phòng (ví dụ G3.1) là khóa tự nhiên để gộp và vote thực thể giữa các lần chạy.

## 2. Nguồn dữ liệu vị trí

Xếp theo độ ưu tiên:

1. **Sơ đồ thoát nạn PCCC.** Sơ đồ này thường được dán ở mỗi tầng và là bản vẽ mặt bằng thật, có phòng, hành lang, thang và lối ra. Đây là nguồn vị trí tốt nhất. Cần xác nhận khi đi thực địa.
2. **Ghi âm tả đường kèm phyphox** (thay cho video từ 2026-09-26). Người khảo sát vừa đi vừa nói "bên trái / bên phải + tên chỗ" và "rẽ trái / rẽ phải". Chuyển giọng nói thành chữ có mốc thời gian, sau đó đặt từng địa điểm vào quỹ đạo bước chân tại đúng thời điểm được nói. Tên địa điểm được đối chiếu với bảng danh bạ thang máy để sửa lỗi nghe nhầm. Phương án video cũ: **Video đi dọc hành lang.** Cắt khung hình bằng ffmpeg theo đổi cảnh, sau đó OCR nhanh để giữ khung có biển phòng. Kết quả là thứ tự phòng dọc hành lang và phòng nằm bên trái hay bên phải. Claude không đọc video trực tiếp, nên cần tiền xử lý ra khoảng 20 đến 50 khung mỗi tầng. Lời đọc khi quay có thể chuyển thành chữ bằng Whisper.
3. **Footprint tòa nhà** từ OSM, Goong hoặc ảnh vệ tinh. Nguồn này cho khung ngoài, tỉ lệ mét và điểm neo lên bản đồ ngoài trời.

## 3. Mô hình vị trí chuẩn hóa

- Mỗi tầng là một khung hình chữ nhật với tọa độ chuẩn hóa.
- Hành lang là trục chính. Phòng là các ô xếp hai bên trục.
- Thang máy, thang bộ và WC là điểm neo. Các tầng trong cùng một tòa dùng chung tọa độ điểm neo.
- Mỗi thực thể có trường `geometry_source` nhận một trong ba giá trị: `plan` (từ sơ đồ PCCC), `walk` (từ video), `schematic` (suy luận).
- Mỗi thực thể lưu nguồn gốc: file ảnh, độ tin cậy, đã được người xác nhận hay chưa.
- Chỉ cần vị trí. Không cần polygon chính xác.

## 4. Luồng pipeline (dựa trên Method 2 của Research-2, rút gọn cho POC)

| Bước | Nội dung | Mức implement |
|---|---|---|
| Ingest | Nhận ảnh và khung video. Gắn nhãn tòa, tầng, loại ảnh. | Làm thật |
| Extract | Trích danh bạ, sơ đồ, biển phòng thành JSON thô. | Làm thật |
| Enrich | Tìm trên web giờ khám, bác sĩ, khoa. So với dữ liệu chụp. | Làm nhẹ |
| Generate và vote | Chạy 3 lần. Vote từng thực thể theo mã phòng. | Làm thật |
| Verify lớp 1 | Kiểm tra bằng code: schema, tham chiếu, mỗi tầng có thang, đồ thị liên thông, mã phòng khớp tầng, mọi mục danh bạ đều có vị trí. | Làm thật |
| Verify lớp 2 | Codex đọc lại ảnh và trả lời câu hỏi đúng hoặc sai. | Làm 1 loại kiểm tra |
| Refine | Chỉ sửa các lỗi được nêu. Tối đa 3 vòng, sau đó chuyển cho người. | Làm thật |
| Hỏi team | Ghi câu hỏi vào `questions.jsonl`. BA trả lời qua Google Sheet hoặc file md. | Làm đơn giản |

Chỉ vẽ trong pitch, không implement: icon grounding, vẽ lại JSON để so với ảnh, patch khi bản đồ thay đổi, sửa map từ community feedback.

## 5. Benchmark AI thường và CSDL của team

- Soạn khoảng 30 câu hỏi thật. Ví dụ: "Khoa lọc máu BV Thủ Đức ở tòa nào, tầng mấy?".
- Hỏi ChatGPT, Perplexity, Google. Sau đó hỏi hệ của team (RAG trên JSON bản đồ).
- Chấm mỗi câu: đúng, sai, hoặc bịa. Vẽ biểu đồ so sánh cho pitch.
- Người phụ trách dự kiến: DS.

## 6. Số liệu chi phí cho pitch

Pipeline ghi lại thời gian, số câu hỏi gửi team và chi phí token cho mỗi tầng. Các số này dùng để trả lời câu hỏi "chi phí triển khai cho một bệnh viện là bao nhiêu".
