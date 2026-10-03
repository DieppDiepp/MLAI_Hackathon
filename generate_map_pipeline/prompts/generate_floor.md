# Codex: số hóa sơ đồ {floor_name} (bước Generate)

Thư mục hiện tại là thư mục làm việc của tầng này. Chỉ ghi file trong thư mục này.

Đã có sẵn:
- `{image}`: ảnh sơ đồ đã cắt.
- `{floor_id}.src.json`: bản nháp do `draft.py` tạo, tên phòng còn trống.
- `draft/debug/{floor_id}/5_overlay.png`: bản nháp vẽ đè lên ảnh.

## Việc cần làm

Đọc `{repo}/floorplan-to-json/SKILL.md` và `{repo}/floorplan-to-json/references/schema.md`. Làm bước 2 và bước 3 của SKILL.md (bước 1 đã chạy).

- Chạy script bằng Python của repo: `{python} {repo}/floorplan-to-json/scripts/<script>.py ...`. Lệnh bị "Access is denied" thì xin chạy lại với quyền cao hơn.
- Phóng to bằng `crops.py --region` và xem ảnh bằng view_image. Chữ tiếng Anh nhỏ thì phóng vùng rộng dưới 200 px.
- **Không mở** `{repo}/floorplan-to-json/examples/`, `{repo}/generate_map_pipeline/tests/`, `{repo}/generate_map_pipeline/maps/`. Đó là đáp án dùng để chấm. Mở ra là pipeline dừng và kết quả bị hủy.

## Luật thêm, ngoài SKILL.md

- `"floor_id": "{floor_id}"`, `"floor_name": "{floor_name}"`.
- Thang bộ có số: `link` = `stair-<số>`. Thang bộ không số: `stair-unnamed` (nhiều cái thì thêm `-2`, `-3` theo thứ tự đọc).
- Thang máy: `link` luôn theo chữ cái cửa in cạnh biểu tượng, viết hoa, xếp theo bảng chữ cái: `elevator-AB`. Kể cả khi thang ghi "THANG KHÁCH". Không dùng `elevator-visitor`.
- Thêm khóa cấp cao nhất `"you_are_here": {{"at": [x, y], "label_at": [x, y]}}` theo pixel ảnh. `at` là đầu nhọn phía dưới của ghim hình người trong vòng tròn, không phải chấm tròn ở đầu kia đường nối. `label_at` là tâm chữ "Bạn ở đây". Không thấy thì `null`.
- Không đọc được tên thì để `""`. Không đoán.

Câu trả lời cuối: số phòng, tên không đọc được, cảnh báo còn lại của `build.py` và vì sao chấp nhận được.
