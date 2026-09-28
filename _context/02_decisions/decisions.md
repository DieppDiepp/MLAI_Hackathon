# Các quyết định đã chốt

Mỗi quyết định ghi ngày chốt. Khi một quyết định thay đổi, sửa trực tiếp và ghi ngày mới.

| # | Quyết định | Ngày |
|---|---|---|
| D1 | Repo này chứa `_context/` và `generate_map_pipeline/` (Nguyên, AIE). App Android do SWE tự khởi tạo riêng. Hai bên nối qua file JSON bản đồ. | 2026-09-28 |
| D2 | Pipeline và AI viết bằng Python. App là Android, do SWE chọn công nghệ. | 2026-09-28 |
| D3 | Pipeline sinh bản đồ chạy batch trên máy local, chạy một lần cho mỗi bệnh viện. Output đẩy lên Cloudflare R2. Backend đọc từ R2. | 2026-09-24 |
| D4 | Claude Code (tài khoản Max 5x) làm generator và refiner. Codex (credit của BTC) làm verifier lớp 2. Model chấm phải khác model sinh. | 2026-09-24 |
| D5 | Schema bản đồ do Nguyên và Claude chốt. Schema chỉ cần vị trí, không cần polygon chính xác. Mỗi thực thể lưu nguồn gốc. | 2026-09-24 |
| D6 | Demo 1 đến 2 bệnh viện, mỗi bệnh viện 1 đến 3 tòa. Ưu tiên Hoàn Mỹ Thủ Đức (xem D13). | 2026-09-28 |
| D7 | Dữ liệu thô (ảnh, video) lưu trên R2 hoặc Google Drive. Không đưa lên git. | 2026-09-24 |
| D8 | Chưa làm cập nhật từng phần khi bản đồ thay đổi. | 2026-09-24 |
| D10 | Không dùng mã QR. Định vị trong nhà bằng bước chân và la bàn điện thoại, hiệu chỉnh theo mốc thực tế. Chỉ dẫn đường luôn dựa trên mốc người dùng nhìn thấy. | 2026-09-25 |
| D11 | Ước tính chi phí AI cho mỗi bệnh viện là 100 USD. | 2026-09-25 |
| D12 | Khảo sát hành lang bằng ghi âm tả đường kèm phyphox, thay cho quay video. Video chỉ dùng ở chỗ phức tạp. | 2026-09-26 |
| D13 | Chia 2 trường hợp. Case 1 (làm trước): bệnh viện Hoàn Mỹ có sơ đồ tầng dán ở mỗi tầng. Số hóa sơ đồ thành JSON và HTML, đi hết lối đi bằng phyphox để lấy dữ liệu định vị, tập trung vào tính năng dẫn đường. Case 2 (làm sau): BV Đa khoa khu vực Thủ Đức không có sơ đồ, dùng ghi âm tả đường kèm phyphox. | 2026-09-26 |
| D14 | Pipeline không dùng Docker hay docker compose. Chạy bằng Python trên máy local, gọi `claude -p` và Codex CLI bằng tài khoản đã đăng nhập sẵn. Kết quả là JSON bản đồ, đẩy lên R2 hoặc commit vào `generate_map_pipeline/maps/`. Chỉ đóng image khi cần chạy trên máy khác. | 2026-09-28 |
| D9 | Tài liệu viết tiếng Việt, ngắn, tường minh, không dùng gạch dài. `AGENTS.md` là file gốc, `CLAUDE.md` import `AGENTS.md`. | 2026-09-24 |

## Chưa chốt

- Kênh để agent hỏi team: file `questions.jsonl` hoặc Google Sheet.
- Timeline: ngày nộp, ngày pitch, ngày đi thực địa.
- Nguyên nhân mã phòng lệch tầng (G2.x ở tầng 1).
