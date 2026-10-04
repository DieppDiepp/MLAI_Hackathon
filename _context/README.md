# _context: bộ nhớ dự án

Thư mục này lưu bối cảnh cho người và agent đọc trước khi làm việc. Viết tiếng Việt, ngắn, tường minh.

## Mục lục

| Thư mục | Nội dung |
|---|---|
| `00_competition/` | Đề thi (Challenge Brief) và ý tưởng gốc của team (Tasco Map) |
| `01_product/cau_hoi_phan_bien.md` | Câu hỏi BTC dễ hỏi và cách trả lời |
| `01_product/pitch_dinh_vi.md` | Điểm nói khi pitch phần định vị, dẫn đường (lọc la bàn, tự học bước, xoay bản đồ...) và số hóa bản đồ (8 tầng trong một buổi chiều, kiểm tra chéo bằng thang), ghi rõ đã làm, mô phỏng hay lộ trình |
| `01_product/submission/` | Bản draft ý tưởng và kế hoạch tiếp theo đã nộp BTC (docx) |
| `02_decisions/decisions.md` | Các quyết định đã chốt (D1 đến D14) và việc chưa chốt |
| `03_features/navigation/spec.md` | Tính năng dẫn đường: ghim vị trí, tìm đường nhiều tầng, chuỗi bước |
| `04_pipeline/` | Ý tưởng pipeline sinh bản đồ, sơ đồ Generator, Verifier, Refiner |
| `04_pipeline/io_spec.md` | Input, output, schema JSON, các bước pipeline (bản đề xuất) |
| `05_research/giam_nhieu_dinh_vi.md` | Tra cứu phương pháp giảm nhiễu định vị (Kalman, lọc hạt, HMM, mạng nơ-ron quán tính, RL) kèm số liệu đã công bố và kế hoạch thử nghiệm E0 đến E7 |
| `07_field_survey/` | Checklist khảo sát, kết quả thử phyphox và ghi âm |
| `07_field_survey/huong_dan_do_di_chuyen.md` | Hướng dẫn đi đo phyphox ở Hoàn Mỹ: lộ trình từng tầng, đo bước, đo tỉ lệ mét |

Code liên quan: `generate_map_pipeline/tools/pdr_phyphox.py` dựng quỹ đạo đi bộ từ file export của phyphox.

## Trạng thái (2026-09-28)

- Đã nộp bản draft ý tưởng và kế hoạch cho BTC.
- **Case 1, làm trước:** Hoàn Mỹ Thủ Đức, 1 tòa, tầng nào cũng có sơ đồ tầng. Đã có ảnh sơ đồ tầng 2.
- **Case 2, làm sau:** BV Đa khoa khu vực Thủ Đức, không có sơ đồ. Đã thử thành công cách ghi âm tả đường kèm phyphox (Tháp B tầng 1).
- Dữ liệu thô (ảnh, phyphox, ghi âm) không đưa lên git. Lưu trên Google Drive hoặc R2, tải về `data/` khi chạy.
- Đã dựng khung repo (`AGENTS.md`, `CLAUDE.md`, README, `.gitignore`). App Android do SWE khởi tạo riêng.

## Việc tiếp theo

Cập nhật 2026-09-30: pipeline đi theo skill `floorplan-to-json/` của SWE (D31 đến D34).

0. Đo chiều dài và rộng tòa nhà Hoàn Mỹ Thủ Đức trên Google Maps, ghi vào `scale_refs` của tầng trong `generate_map_pipeline/configs/hoanmy_thuduc.json`.
1. Nguyên duyệt chi phí rồi chạy thật tầng 2 một lần: `run.py floor ... tang-2`. Input: ảnh `IMG_2582.jpg`. Output: `maps/hoanmy_thuduc/floors/tang-2.json` và `runs/.../usage.jsonl` (số token). Test: `score.py` so `runs/hoanmy_thuduc/tang-2/tang-2.src.json` với ground truth. Lưu ý: ảnh gốc được cắt và thu nhỏ khác ảnh mẫu của SWE, nên phải chuyển ground truth sang cùng tọa độ trước khi chấm (việc 2).
2. Viết hàm chuyển tọa độ ground truth từ ảnh mẫu `floorplan-to-json/examples/tang-2.png` sang ảnh cắt từ `IMG_2582.jpg` (ghép 4 điểm góc khung). Test: pytest, sai lệch dưới 3 px trên các góc thang.
3. Báo SWE: ví dụ tầng 2 ghi `elevator-visitor`, tầng 3 ghi `elevator-AB`, nên hai tầng không nối qua thang khách. Sửa ví dụ theo D34.
4. Chụp sơ đồ các tầng còn lại, thêm vào `generate_map_pipeline/configs/hoanmy_thuduc.json` (ảnh, vùng cắt). Chạy từng tầng, rồi `run.py building`.
5. Đi hết các lối đi bằng phyphox, bắt đầu tại điểm "Bạn ở đây" của mỗi tầng, đo chiều dài bước trên đoạn 10 m. Dùng để thêm tỉ lệ mét vào file tầng. Làm theo `07_field_survey/huong_dan_do_di_chuyen.md`.
6. Thống nhất với SWE: app đọc JSON từ `maps/<bệnh viện>/building/` (đã ghép tầng) hay `floors/`, và cách hiển thị `you_are_here`.

Cập nhật 2026-10-03 (định vị đã làm trên web, nhánh `nguyen/nav-heading-up`, xem `01_product/pitch_dinh_vi.md` khi nhánh vào `main`):

7. **Số hóa mọi tầng của Hoàn Mỹ, trừ tầng 6 (văn phòng nội bộ).** Ghép chung bằng `generate_map_pipeline/tools/sync_backend.py`, chép vào `src/backend/data/`, thêm vào `FLOORS` trong `src/backend/server.js`. Ảnh tầng 4 tạm lấy từ chat (đã nén) ở `data/hoanmy_thuduc/inbox/T4/`, nên dùng ảnh gốc từ điện thoại. Chạy model tốn credit: báo chi phí trước. Tiến độ 2026-10-03: xong cả 8 tầng (B1, 1 đến 5, 7, 8), 506 phòng, đã lên backend, tìm đường tới được mọi phòng. Ảnh gốc mọi tầng tải từ Drive `My Drive/HoanMy` về `data/hoanmy_thuduc/inbox/`. Tầng 2, 3 vẫn dùng lượt chạy cũ: đã đối chiếu tên với bộ ảnh mới, 140/140 tên đúng. Có ảnh mới (full, left, right) nếu cần chạy lại.
8. Sau mỗi lần chạy lại bản đồ, thứ tự phòng đổi: kiểm tra số phòng ghi cứng (`DEFAULT_FROM`, `DEFAULT_TO` trong `src/web/app.js`, `routing.test.js`, mục C5 tài liệu Android).
9. Sửa `generate_map_pipeline/tools/pdr_phyphox.py` để tính hướng từ con quay và trọng lực (máy đi đo không có cảm biến Orientation). Chạy file phyphox ngày 2026-10-03 qua bộ lọc la bàn cũ và mới, lấy số thật thay số mô phỏng trong `pitch_dinh_vi.md`.
10. Cập nhật `07_field_survey/huong_dan_do_di_chuyen.md`: bỏ ghi âm, bỏ đứng yên ở mốc (góc rẽ là mốc), sửa danh sách cảm biến.
11. Đo lại kích thước tòa nhà theo mép mái bằng "Đo khoảng cách" của Google Maps, sửa `BUILDING_M` trong `src/backend/scale.js`.
