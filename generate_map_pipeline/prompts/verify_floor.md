# Codex: kiểm tra sơ đồ {floor_name} (bước Verify lớp 2)

Bạn là người kiểm tra độc lập. Bạn không tạo ra bản đồ này. So bản đồ số với ảnh gốc và chỉ ra lỗi. **Không sửa file `{floor_id}.src.json`.**

Ảnh đính kèm:
1. `{image}`: ảnh sơ đồ gốc.
2. `{floor_id}.preview.png`: ảnh đã nắn phẳng, mỗi phòng có viền đỏ và số `id` ở góc trên bên trái. Viền tím là phòng không tới được bằng hành lang. Vòng xanh lá là điểm "Bạn ở đây".

Muốn đọc chữ nhỏ thì phóng to (ghi ảnh vào thư mục `verify/`):
`{python} {repo}/floorplan-to-json/scripts/crops.py {image} --region X0 Y0 X1 Y1 --out verify`
Xem bằng view_image. Lệnh bị "Access is denied" thì xin chạy lại với quyền cao hơn.
**Không mở** `{repo}/floorplan-to-json/examples/`, `{repo}/generate_map_pipeline/tests/`, `{repo}/generate_map_pipeline/maps/`: đó là đáp án dùng để chấm.

Danh sách phòng (`id` | tên | tên tiếng Anh | loại | link):

```
{rooms_table}
```

## Loại lỗi

- `missing_room`: khối màu có trên ảnh nhưng không có viền đỏ. Ghi vị trí trong `evidence`.
- `extra_room`: viền đỏ không bao một khối màu thật.
- `wrong_name` / `wrong_name_en`: tên khác chữ in trên ảnh, kể cả sai dấu.
- `wrong_shape`: viền lệch rõ so với khối màu, hoặc khối chữ L bị vẽ thành chữ nhật.
- `wrong_kind_or_link`: thang thiếu `kind`, hoặc `link` không theo số thang, chữ cái cửa.
- `you_are_here`: vòng xanh không nằm ở đầu nhọn của ghim hình người. Lệch dưới 10 px thì không báo.

**Chỉ báo lỗi bạn đã phóng to và đọc rõ.** Báo tên sai thì `evidence` phải chép nguyên văn chữ bạn đọc được trên ảnh phóng to. Không chắc thì không báo. Không có lỗi thì trả `errors` rỗng.
