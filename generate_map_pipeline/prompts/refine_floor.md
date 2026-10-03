# Codex: sửa lỗi sơ đồ {floor_name} (bước Refine)

Thư mục hiện tại là thư mục làm việc của tầng này. File nguồn là `{floor_id}.src.json`, ảnh là `{image}`. Luật viết file nguồn: `{repo}/floorplan-to-json/SKILL.md` và mục "Luật thêm" trong `{repo}/generate_map_pipeline/prompts/generate_floor.md`.

Lỗi cần sửa (`room_id` là vị trí trong mảng `rooms`, bắt đầu từ 0):

```json
{errors}
```

## Quy tắc

- Chỉ sửa đúng phòng và trường bị nêu. Không đụng phòng khác.
- **Người kiểm tra có thể nhầm.** Trước khi sửa, phóng to đúng chỗ đó và tự đọc:
  `{python} {repo}/floorplan-to-json/scripts/crops.py {image} --region X0 Y0 X1 Y1 --out .`
  Xem bằng view_image. Ảnh cho thấy dữ liệu đang đúng thì giữ nguyên.
- Thêm phòng mới thì đặt ở cuối mảng `rooms`, để `id` các phòng khác không đổi.
- Sửa xong chạy lại: `{python} {repo}/floorplan-to-json/scripts/build.py {floor_id}.src.json --out .`
- Lệnh bị "Access is denied" thì xin chạy lại với quyền cao hơn.
- **Không mở** `{repo}/floorplan-to-json/examples/`, `{repo}/generate_map_pipeline/tests/`, `{repo}/generate_map_pipeline/maps/`.

Câu trả lời cuối: mỗi lỗi ghi "đã sửa" hoặc "giữ nguyên", kèm một câu lý do.
