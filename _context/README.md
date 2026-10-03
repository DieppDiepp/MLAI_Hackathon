# _context: bộ nhớ dự án

Thư mục này lưu bối cảnh cho người và agent đọc trước khi làm việc. Viết tiếng Việt, ngắn, tường minh.

## Mục lục

| Thư mục | Nội dung |
|---|---|
| `00_competition/` | Đề thi (Challenge Brief) và ý tưởng gốc của team (Tasco Map) |
| `01_product/cau_hoi_phan_bien.md` | Câu hỏi BTC dễ hỏi và cách trả lời |
| `01_product/pitch_dinh_vi.md` | Điểm nói khi pitch phần định vị, dẫn đường (lọc la bàn, tự học bước, xoay bản đồ...), ghi rõ đã làm, mô phỏng hay lộ trình |
| `01_product/submission/` | Bản draft ý tưởng và kế hoạch tiếp theo đã nộp BTC (docx) |
| `02_decisions/decisions.md` | Các quyết định đã chốt (D1 đến D14) và việc chưa chốt |
| `03_features/navigation/spec.md` | Tính năng dẫn đường: ghim vị trí, tìm đường nhiều tầng, chuỗi bước |
| `04_pipeline/` | Ý tưởng pipeline sinh bản đồ, sơ đồ Generator, Verifier, Refiner |
| `04_pipeline/io_spec.md` | Input, output, schema JSON, các bước pipeline (bản đề xuất) |
| `07_field_survey/` | Checklist khảo sát, kết quả thử phyphox và ghi âm |

Code liên quan: `generate_map_pipeline/tools/pdr_phyphox.py` dựng quỹ đạo đi bộ từ file export của phyphox.

## Trạng thái (2026-09-28)

- Đã nộp bản draft ý tưởng và kế hoạch cho BTC.
- **Case 1, làm trước:** Hoàn Mỹ Thủ Đức, 1 tòa, tầng nào cũng có sơ đồ tầng. Đã có ảnh sơ đồ tầng 2.
- **Case 2, làm sau:** BV Đa khoa khu vực Thủ Đức, không có sơ đồ. Đã thử thành công cách ghi âm tả đường kèm phyphox (Tháp B tầng 1).
- Dữ liệu thô (ảnh, phyphox, ghi âm) không đưa lên git. Lưu trên Google Drive hoặc R2, tải về `data/` khi chạy.
- Đã dựng khung repo (`AGENTS.md`, `CLAUDE.md`, README, `.gitignore`). App Android do SWE khởi tạo riêng.

## Việc tiếp theo

1. Chốt bản đề xuất `04_pipeline/io_spec.md` (schema JSON, hệ tọa độ, các bước).
2. Chụp lại ảnh sơ đồ tất cả các tầng Hoàn Mỹ Thủ Đức cho rõ, kèm 4 ảnh cận mỗi tầng, sơ đồ tổng quan tòa nhà, bảng thông tin và tài liệu. Đổ hết vào `data/hoanmy_thuduc/inbox/`, agent tự xếp (xem `data/README.md`).
3. Đi hết các lối đi bằng phyphox, bắt đầu tại điểm "Bạn ở đây" của mỗi tầng. Đo chiều dài bước trên đoạn 10 m.
4. Gán nhãn tay tầng 2 làm ground truth, rồi dựng thử tầng 2 thành JSON và HTML, đo độ chính xác bằng pytest.
5. Thống nhất với SWE: app đọc JSON bản đồ từ đâu (file trong app, R2, hay link GitHub raw).
