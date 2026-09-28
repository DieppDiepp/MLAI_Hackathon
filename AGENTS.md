# AGENTS.md

File gốc cho mọi agent (Claude Code, Codex). `CLAUDE.md` chỉ import file này.

## Dự án

Bản đồ và dẫn đường trong nhà cho bệnh viện, dự thi hackathon Tasco "Xây dựng lớp ứng dụng cho bản đồ của người Việt".
Đọc `_context/README.md` trước khi làm bất cứ việc gì.

## Cấu trúc repo

| Thư mục | Chủ | Nội dung |
|---|---|---|
| `_context/` | Cả team | Đề thi, bài nộp, quyết định, spec tính năng, ghi chép khảo sát |
| `generate_map_pipeline/` | Nguyên (AIE) | Pipeline biến ảnh sơ đồ tầng và dữ liệu đi bộ thành JSON bản đồ |

App Android do SWE tự khởi tạo. Hai phần nối với nhau qua file JSON bản đồ (xem `_context/03_features/navigation/spec.md`, mục 4).

## Quy tắc

- Viết tài liệu bằng tiếng Việt, câu ngắn, tường minh, không dùng gạch dài.
- Đây là POC cho hackathon. Làm cái nhỏ nhất chạy được, không thêm lớp trừu tượng khi chưa cần.
- Không commit dữ liệu thô (ảnh, ghi âm, video, file phyphox). Để ở `data/` (đã gitignore), bản gốc trên Drive hoặc R2.
- Không commit khóa API hay file `.env`.
- Khi chốt một quyết định mới, ghi vào `_context/02_decisions/decisions.md` kèm ngày.
- Python chạy bằng `py -3.13` trên Windows. Thư viện cần có ghi trong `generate_map_pipeline/requirements.txt`.
