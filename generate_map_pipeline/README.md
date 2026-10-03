# generate_map_pipeline

Biến ảnh sơ đồ tầng thành JSON bản đồ cho app. Chạy trên máy local, không cần server hay Docker (D14).

Phần hình học dùng skill `floorplan-to-json/` của SWE (ở gốc repo, không sửa, chỉ gọi). Thư mục này thêm: gọi Codex (`codex exec`) để tìm vùng cắt và đọc ảnh thay người, điểm "Bạn ở đây" (tùy chọn), tỉ lệ mét (tùy chọn), và các bước kiểm tra.

## Cấu trúc

| Đường dẫn | Nội dung |
|---|---|
| `run.py` | Điều phối. `floor`: làm một tầng. `building`: ghép các tầng theo thang |
| `extras.py` | Phần thêm vào skill: điểm "Bạn ở đây", tỉ lệ mét, kiểm tra vùng cắt, kiểm tra lớp 1 bằng luật |
| `score.py` | So một file `.src.json` với ground truth: tỉ lệ tìm đúng phòng, đúng tên, đúng mã thang, sai số "Bạn ở đây" |
| `configs/<bệnh viện>.json` | Ảnh gốc từng tầng, vùng cắt (nếu muốn ghi tay), số đo tỉ lệ mét, model Codex cho từng bước |
| `prompts/crop_map.md` | Lời dặn Codex tìm vùng bản đồ trên ảnh thu nhỏ có lưới |
| `prompts/generate_floor.md` | Lời dặn Codex làm bước 2 và 3 của skill, kèm luật thêm |
| `prompts/verify_floor.md` | Lời dặn Codex (model khác) so bản đồ số với ảnh gốc, trả danh sách lỗi |
| `prompts/refine_floor.md` | Lời dặn Codex chỉ sửa đúng các lỗi được báo |
| `schemas/verify_report.schema.json` | Schema JSON của danh sách lỗi, truyền vào `codex exec --output-schema` |
| `schemas/crop.schema.json` | Schema JSON của vùng cắt |
| `tests/` | Test pytest. `fixtures/tang-2.gt.src.json` là ground truth tầng 2 |
| `maps/<bệnh viện>/` | Kết quả đã chốt, được commit (D16). App đọc `floors/` hoặc `building/` |
| `tools/pdr_phyphox.py` | Dựng quỹ đạo đi bộ từ file export phyphox |
| `tools/sync_backend.py` | Ghép mọi tầng vào hệ tọa độ của tầng 2 (khớp tâm thang bộ, thang máy cùng mã `link`), rồi chép vào `src/backend/data/`. Mỗi tầng ghép thẳng vào tầng 2, không nối qua tầng khác như `register.py`, vì bảng mỗi tầng vẽ một kiểu nên nối qua tầng khác thì sai số cộng dồn |
| `prompts/sort_inbox.md` | Hướng dẫn Codex xếp file trong `data/<bệnh viện>/inbox/` |
| `runs/` | Kết quả trung gian, không commit |

## Luồng một tầng (`run.py floor`)

1. Cắt vùng bản đồ khỏi ảnh chụp, thu về rộng tối đa 2000 px. Config có `crop` thì dùng luôn. Không có thì Codex (model rẻ, effort `low`) đọc khung trên ảnh thu nhỏ có lưới. Sau đó code `extras.check_crop` kiểm tra: 4 cạnh vùng cắt phải là nền trơn của bản đồ, bên trong phải có khối phòng. Không đạt thì dừng, nhờ người ghi `crop` vào config. Vùng cắt được nhớ trong `crop.json`.
2. `draft.py` của skill tìm khung phòng tự động (bản nháp, chưa có tên).
3. **Generate:** Codex làm bước 2 và 3 của skill: xem ảnh phóng to có lưới, sửa khung, đọc tên, gắn mã thang, ghi điểm "Bạn ở đây", chạy `build.py`.
4. **Verify lớp 1:** code kiểm tra theo luật (`extras.check_floor`), cộng cảnh báo của `build.py`.
5. **Verify lớp 2:** Codex với model khác nhìn ảnh gốc và ảnh preview, trả lỗi theo `schemas/verify_report.schema.json`.
6. **Refine:** Codex chỉ sửa các lỗi được báo. Lặp 4 đến 6, tối đa 3 vòng. Còn lỗi thì ghi `runs/<bệnh viện>/<tầng>/open_issues.json` để người sửa.
7. Chép kết quả vào `maps/<bệnh viện>/floors/`, `src/`, `preview/`.

Ảnh preview: `build.py` vẽ phòng (`rooms[]`) bằng viền đỏ. `extras.mark_preview` vẽ thêm khung xanh dương cho chữ khu vực không có khối màu (`labels[]`, như "KHOA HỒI SỨC TÍCH CỰC", đánh số `L0`, `L1`...) và vòng xanh lá cho điểm "Bạn ở đây". Chữ khu vực giúp app hiểu người dùng đang ở khoa nào, hay giấy chỉ định của bác sĩ ghi tên khoa nào.

Mỗi lần gọi Codex ghi số token và thời gian vào `runs/<bệnh viện>/<tầng>/usage.jsonl`.

## Lệnh

```bash
uv run python generate_map_pipeline/run.py floor generate_map_pipeline/configs/hoanmy_thuduc.json tang-2 --dry-run
```

`--dry-run` chỉ in các lệnh `codex exec`, không tốn credit. Bỏ `--dry-run` để chạy thật, phải báo Nguyên trước (quy tắc 7). Thêm `--no-verify` để bỏ lớp 2.

Làm lại từ một file nguồn có sẵn, không gọi Codex (ví dụ sau khi người sửa tay):

```bash
uv run python generate_map_pipeline/run.py floor generate_map_pipeline/configs/hoanmy_thuduc.json tang-2 --seed generate_map_pipeline/tests/fixtures/tang-2.gt.src.json --image floorplan-to-json/examples/tang-2.png --no-verify
```

Ghép nhiều tầng thành một hệ tọa độ chung:

```bash
uv run python generate_map_pipeline/run.py building generate_map_pipeline/configs/hoanmy_thuduc.json
```

Test:

```bash
uv run pytest generate_map_pipeline/tests -q
```

## Output

Schema theo `floorplan-to-json/references/schema.md` của SWE, thêm một khóa cấp cao nhất:

```json
"you_are_here": {"at": [1147, 338], "label_at": [919, 435]}
```

`at` là đầu nhọn của biểu tượng ghim hình người, nằm ở hành lang. `label_at` là tâm chữ "Bạn ở đây". Cùng hệ tọa độ với `rooms`. Khóa này **tùy chọn**: thiếu thì app cho người dùng tự chọn chỗ đang đứng.

Khóa tùy chọn thứ hai, tỉ lệ mét của tầng:

```json
"scale": {"px_per_m": [20.0, 25.0], "source": "gmaps+walk", "error_pct": 10, "refs": 3}
```

- `px_per_m`: số pixel cho 1 mét theo trục ngang và trục dọc. Tách 2 trục vì sơ đồ dán tường thường không vẽ đúng tỉ lệ.
- Tính từ `scale_refs` trong config, mỗi dòng một số đo:
  - `{"span": "frame_width", "meters": 64, "source": "gmaps"}`: chiều dài tòa nhà đo trên Google Maps, ứng với chiều rộng khung bản đồ (`frame`).
  - `{"from": "stair-1", "to": "stair-3", "meters": 21.5, "source": "walk"}`: quãng đi bộ giữa 2 thang (hoặc 2 điểm `[x, y]`) đo bằng phyphox. Đoạn phải gần như thẳng ngang hoặc thẳng dọc, đoạn chéo bị bỏ qua.
- Nguồn tốt hơn được ưu tiên: `tiles` (đếm gạch), rồi `walk`, rồi `gmaps`. Chỉ có 1 trục thì trục kia lấy bằng nó, sai số nhân đôi.
- Đổi quãng đường ra mét: `extras.route_meters(points, scale)`.

App không biết hai khóa này thì bỏ qua được. Mọi khóa cũ giữ nguyên.

Chi tiết và lý do: `_context/04_pipeline/io_spec.md`.
