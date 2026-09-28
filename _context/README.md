# _context: bộ nhớ dự án

Thư mục này lưu bối cảnh cho người và agent đọc trước khi làm việc. Viết tiếng Việt, ngắn, tường minh.

## Mục lục

| Thư mục | Nội dung |
|---|---|
| `00_competition/` | Đề thi (Challenge Brief) và ý tưởng gốc của team (Tasco Map) |
| `01_product/submission/` | Bản draft ý tưởng và kế hoạch tiếp theo đã nộp BTC (docx) |
| `02_decisions/decisions.md` | Các quyết định đã chốt (D1 đến D14) và việc chưa chốt |
| `03_features/navigation/spec.md` | Tính năng dẫn đường: ghim vị trí, tìm đường nhiều tầng, chuỗi bước |
| `04_pipeline/` | Ý tưởng pipeline sinh bản đồ, sơ đồ Generator, Verifier, Refiner |
| `07_field_survey/` | Checklist khảo sát, kết quả thử phyphox và ghi âm |

Code liên quan: `generate_map_pipeline/tools/pdr_phyphox.py` dựng quỹ đạo đi bộ từ file export của phyphox.

## Trạng thái (2026-09-28)

- Đã nộp bản draft ý tưởng và kế hoạch cho BTC.
- **Case 1, làm trước:** Hoàn Mỹ Thủ Đức, 1 tòa, tầng nào cũng có sơ đồ tầng. Đã có ảnh sơ đồ tầng 2.
- **Case 2, làm sau:** BV Đa khoa khu vực Thủ Đức, không có sơ đồ. Đã thử thành công cách ghi âm tả đường kèm phyphox (Tháp B tầng 1).
- Dữ liệu thô (ảnh, phyphox, ghi âm) không đưa lên git. Lưu trên Google Drive hoặc R2, tải về `data/` khi chạy.
- Đã dựng khung repo (`AGENTS.md`, `CLAUDE.md`, README, `.gitignore`). App Android do SWE khởi tạo riêng.

## Việc tiếp theo

1. Thu ảnh sơ đồ tất cả các tầng Hoàn Mỹ Thủ Đức, kèm 4 ảnh cận mỗi tầng.
2. Đi hết các lối đi bằng phyphox, bắt đầu tại điểm "Bạn ở đây" của mỗi tầng.
3. Chốt schema JSON (xem mục 4 của `03_features/navigation/spec.md`).
4. Dựng thử tầng 2 thành JSON và HTML.
5. Thống nhất với SWE: app đọc JSON bản đồ từ đâu (file trong app, R2, hay link GitHub raw).
