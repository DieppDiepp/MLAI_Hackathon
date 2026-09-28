# generate_map_pipeline

Biến ảnh sơ đồ tầng, ảnh biển phòng và dữ liệu đi bộ (phyphox) thành JSON bản đồ cho app.
Chạy một lần cho mỗi bệnh viện trên máy local, không cần server hay Docker (D14).

## Cấu trúc

| Đường dẫn | Nội dung |
|---|---|
| `tools/pdr_phyphox.py` | Dựng quỹ đạo đi bộ từ file export phyphox: bước chân, hướng, chặng, điểm dừng, đổi tầng |
| `maps/<bệnh viện>/` | JSON bản đồ đã chốt, app đọc từ đây hoặc từ R2 (chưa có) |
| `runs/` | Kết quả trung gian mỗi lần chạy, không commit |
| `../data/` | Dữ liệu thô tải từ Drive về, không commit |

## Luồng dự kiến (Case 1: bệnh viện có sơ đồ tầng)

1. Ảnh sơ đồ từng tầng vào Generator (Claude Code), chạy nhiều lần, bỏ phiếu theo mã phòng.
2. Verifier lớp 1 kiểm bằng code (schema, liên thông, mỗi tầng có thang nối). Lớp 2 dùng Codex đọc lại ảnh.
3. Refiner sửa đúng lỗi được báo, tối đa 3 vòng. Còn lỗi thì hỏi team.
4. Gắn dữ liệu phyphox vào bản đồ tại điểm "Bạn ở đây" để lấy tỉ lệ mét.

Chi tiết: `_context/04_pipeline/`.
