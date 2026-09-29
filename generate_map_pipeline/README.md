# generate_map_pipeline

Biến ảnh sơ đồ tầng, ảnh biển phòng và dữ liệu đi bộ (phyphox) thành JSON bản đồ cho app.
Chạy một lần cho mỗi bệnh viện trên máy local, không cần server hay Docker (D14).

## Cấu trúc

| Đường dẫn | Nội dung |
|---|---|
| `tools/pdr_phyphox.py` | Dựng quỹ đạo đi bộ từ file export phyphox: bước chân, hướng, chặng, điểm dừng, đổi tầng |
| `prompts/sort_inbox.md` | Hướng dẫn cho agent xếp file trong `data/<bệnh viện>/inbox/` vào cây thư mục |
| `tests/` | Test pytest và ground truth gán tay (chưa có) |
| `maps/<bệnh viện>/` | JSON bản đồ đã chốt, app đọc từ đây hoặc từ R2 (chưa có) |
| `runs/` | Kết quả trung gian mỗi lần chạy, không commit |
| `../data/` | Dữ liệu thô tải từ Drive về, không commit |

## Luồng dự kiến (Case 1: bệnh viện có sơ đồ tầng)

1. Nắn phẳng ảnh bảng sơ đồ, rồi code xử lý ảnh tách các khung phòng theo màu.
2. Codex (`codex exec`) đọc chữ và gán nhãn cho từng khung, chạy 3 lần rồi bỏ phiếu.
3. Kiểm tra lớp 1 bằng code, lớp 2 bằng Codex với model khác, nhìn ảnh vẽ đè. Codex sửa đúng lỗi được báo, tối đa 3 vòng.
4. Gắn tỉ lệ mét từ dữ liệu phyphox, code dựng đồ thị đường đi, xuất JSON và `index.html`.

Input, output và schema JSON: `_context/04_pipeline/io_spec.md`. Cấu trúc dữ liệu thô: `data/README.md`.
