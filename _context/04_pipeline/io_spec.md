# Input và output của pipeline sinh bản đồ (Case 1: bệnh viện có sơ đồ tầng)

Trạng thái: bản đề xuất ngày 2026-09-29, chờ Nguyên chốt. Khi chốt, chuyển các mục chính sang `02_decisions/decisions.md`.

## Cập nhật 2026-09-30: dùng skill của SWE (D31 đến D34)

SWE đã làm skill `floorplan-to-json/` ở gốc repo. Từ ngày này, pipeline Case 1 đi theo skill đó. Các mục 3 và 4 bên dưới là bản đề xuất cũ, chỉ để tham khảo.

- **Output cho app:** schema trong `floorplan-to-json/references/schema.md`. Mỗi tầng một file `<floor_id>.json` (ví dụ `tang-2.json`): `rooms` là đa giác cạnh ngang dọc, `labels` là chữ khu vực, `walkways` thường rỗng. App tự tìm đường bằng A* trên lưới khoảng trống, không cần đồ thị có sẵn.
- **Thêm một khóa:** `"you_are_here": {"at": [x, y], "label_at": [x, y]}`. `at` là đầu nhọn biểu tượng ghim hình người (không phải chấm tròn cạnh chữ). Cùng hệ tọa độ với `rooms`.
- **Mã thang (`link`):** thang bộ `stair-<số>`, thang bộ không số `stair-unnamed`, thang máy luôn theo chữ cái cửa `elevator-AB`, kể cả thang ghi "Thang khách".
- **Ai làm gì:** `draft.py`, `build.py`, `register.py` của skill làm hình học. Codex (`codex exec`) làm phần "sửa bằng mắt" của skill (bước 2). Code của Nguyên ở `generate_map_pipeline/run.py` gọi Codex, thêm "Bạn ở đây" và kiểm tra. Xem `generate_map_pipeline/README.md`.
- **Vòng kiểm tra:** Generate (Codex) → kiểm tra lớp 1 bằng luật → kiểm tra lớp 2 bằng Codex model khác, trả JSON theo `generate_map_pipeline/schemas/verify_report.schema.json` → Refine chỉ sửa lỗi được báo, tối đa 3 vòng → còn lỗi thì ghi `open_issues.json` cho người sửa.
- **Đo chất lượng:** `generate_map_pipeline/score.py` so với `generate_map_pipeline/tests/fixtures/tang-2.gt.src.json` (bản gán tay của SWE, thêm "Bạn ở đây").

- **Cập nhật 2026-10-01:** `you_are_here` là tùy chọn (thiếu thì người dùng tự chọn vị trí). Thêm khóa tùy chọn `scale` (`px_per_m` theo 2 trục, nguồn, sai số), tính từ số đo Google Maps và đi bộ. Codex tìm vùng cắt bản đồ, code `check_crop` duyệt lại (D35, D36).

Còn thiếu so với phần định vị bằng bước chân (chưa làm, cần khi ghép PDR):
- hướng bắc, hướng trục hành lang,
- vị trí biển phòng và danh sách mốc,
- lối thoát hiểm (đường nét đứt đỏ),
- nguồn hình học `plan`, `walk`, `schematic` cho Case 2.
Các khóa này sẽ thêm ở cấp cao nhất, không đổi các khóa app đang đọc.

Mục tiêu: chuyển nguyên thông tin trên bảng sơ đồ tầng thành số. Gồm tên phòng, vị trí, kích thước khung, màu, biểu tượng, lối thoát hiểm, điểm "Bạn ở đây". Kết quả là file JSON cho app đọc và file HTML để người xem, kiểm tra.

## 1. Quan sát từ ảnh sơ đồ tầng 2 Hoàn Mỹ

Các quan sát này quyết định thiết kế ở các mục sau.

| Quan sát | Hệ quả cho thiết kế |
|---|---|
| Phòng là các khung màu, phần lớn hình chữ nhật, vài khung hình chữ L (Phòng xét nghiệm, một thang bộ) | Lưu khung chữ nhật (bbox), thêm đa giác (polygon) khi khung không phải chữ nhật |
| Hành lang **không được vẽ**. Hành lang là khoảng trống giữa các khung | Vùng đi được = nền bảng trừ các khung phòng. Đồ thị đường đi tính bằng code từ vùng này, không bắt AI vẽ |
| **Cửa phòng không được vẽ** | Cửa phải suy ra (cạnh khung giáp hành lang) và đánh dấu là suy đoán. Xác nhận bằng ảnh biển phòng và lúc đi phyphox |
| Chữ song ngữ Việt Anh, cỡ chữ rất nhỏ ở phòng nhỏ | Cần ảnh chụp cận. Chạy đọc chữ nhiều lần rồi bỏ phiếu |
| Có biểu tượng: thang máy, thang bộ, WC, quầy điều dưỡng, phòng nhân viên | Lưu biểu tượng thành thuộc tính của phòng, dùng để phân loại |
| Màu khung có nghĩa (cam là thang bộ, xanh đậm là khu nhân viên, hồng là khu sản) | Lưu mã màu. Dùng màu làm gợi ý phân loại, không dùng làm sự thật |
| Có nhãn khu vực không có khung ("Khu khám theo yêu cầu", "Sảnh thân nhân") | Loại thực thể riêng: khu vực, chỉ có vị trí nhãn |
| Đường nét đứt đỏ có mũi tên là lối thoát hiểm | Lưu thành đường gấp khúc có hướng |
| Ảnh chụp chéo, có vệt đèn phản chiếu | Bước đầu tiên là nắn phẳng ảnh (xem mục 4, bước 1) |
| Bảng thường xoay theo hướng người đứng xem, mỗi tầng có thể xoay khác nhau | Mỗi tầng lưu hướng bắc riêng. Khi ghép các tầng, căn theo vị trí thang máy và thang bộ |

## 2. Input

| Input | Bắt buộc | Nội dung | Dùng để |
|---|---|---|---|
| Ảnh sơ đồ từng tầng | Có | 1 ảnh chụp thẳng toàn bảng, cộng 4 ảnh cận 4 góc bảng | Lấy khung phòng và chữ |
| Sơ đồ tổng quan tòa nhà, bảng danh bạ khoa | Có | Ảnh bảng ở sảnh hoặc cạnh thang máy: tầng nào có khoa nào | Danh sách tầng, tên khoa, kiểm chéo tên phòng |
| Ảnh biển phòng, biển chỉ dẫn | Nên có | Ảnh chụp biển trên cửa phòng, biển treo hành lang | Xác nhận vị trí cửa, làm dữ liệu cho tính năng chụp biển để định vị |
| Dữ liệu đi bộ phyphox | Nên có | Mỗi lần đi là một đoạn từ mốc này tới mốc khác, kèm file ghi các mốc đã đi qua | Đổi đơn vị từ pixel sang mét, kiểm tra đồ thị đường đi |
| Đoạn hiệu chỉnh bước chân | Nên có | Đi một đoạn đã đo sẵn chiều dài (ví dụ đếm gạch lát sàn) | Tính chiều dài bước của người đi khảo sát |
| Thông tin web | Không bắt buộc | Kết quả tra cứu qua một MCP tìm kiếm (tên tính sau): địa chỉ, giờ khám, danh sách khoa | Bổ sung thông tin. Luôn lưu URL và ngày tra cứu. Độ tin cậy thấp hơn ảnh chụp tại chỗ |

Kết quả tra cứu web được lưu thành file trong `data/`. Nhờ vậy chạy lại pipeline vẫn ra cùng kết quả, không phụ thuộc lần tìm kiếm.

## 3. Output

Mỗi bệnh viện có một thư mục trong `generate_map_pipeline/maps/<mã bệnh viện>/`:

```
maps/hoanmy_thuduc/
  building.json        thông tin tòa nhà, danh sách tầng, thang nối các tầng, danh sách nguồn ảnh
  floors/T2.json       mọi thực thể của tầng 2
  plans/T2.png         ảnh sơ đồ tầng 2 đã nắn phẳng, làm nền cho HTML và app. Được commit (D16)
  index.html           file xem bản đồ, mở trực tiếp bằng trình duyệt, không cần server
```

### 3.1. Hệ tọa độ

- Gốc tọa độ là góc trên bên trái của ảnh đã nắn phẳng. Trục x sang phải, trục y xuống dưới. Đơn vị là pixel.
- Mỗi tầng lưu thêm tỉ lệ `px_per_m` (số pixel cho 1 mét) và hướng bắc `north_deg`. App đổi sang mét bằng hai số này.
- Tỉ lệ luôn đi kèm nguồn gốc và sai số: đo từ dữ liệu đi bộ, hay ước lượng từ kích thước chuẩn (ví dụ cửa thang máy rộng khoảng 1 m).
- Ghi pixel trước, mét sau. Lý do: bảng sơ đồ có thể không vẽ đúng tỉ lệ. Giữ pixel thì luôn khớp với ảnh gốc, sai số tỉ lệ chỉ nằm ở một chỗ.

### 3.2. File tầng `floors/T2.json`

```json
{
  "schema_version": "0.1",
  "hospital_id": "hoanmy_thuduc",
  "floor": { "id": "T2", "level": 2, "name": "Tầng 2", "name_en": "Floor 2" },
  "plan": {
    "image": "plans/T2.png", "width_px": 4000, "height_px": 2600,
    "px_per_m": 38.5, "scale_source": "walk", "scale_error_m": 1.2,
    "north_deg": 268
  },
  "you_are_here": { "xy": [1850, 1500], "source": "IMG_2582" },
  "entities": [
    {
      "id": "T2-thang-bo-1",
      "kind": "stairs",
      "name": "Thang bộ 1", "name_en": "Staircase 1",
      "text_raw": "THANG BỘ 1 STAIRCASE 1",
      "bbox": [2350, 1180, 140, 330],
      "polygon": null,
      "fill": "#F2A93B",
      "icons": ["stairs"],
      "access": "public",
      "connector_id": "stairs_1",
      "doors": [ { "xy": [2350, 1300], "source": "inferred" } ],
      "provenance": {
        "photo": "IMG_2582", "geometry_from": "cv", "text_from": "llm",
        "votes": "3/3", "confidence": 0.9, "checked_by": null
      }
    }
  ],
  "zones": [
    { "id": "T2-khu-kham-theo-yeu-cau", "name": "Khu khám theo yêu cầu", "label_xy": [1480, 1350] }
  ],
  "exit_routes": [
    { "points": [[1640, 1100], [1640, 1320], [1600, 1320]], "to": "T2-thang-bo-1" }
  ],
  "nav_graph": {
    "nodes": [ { "id": "n1", "xy": [1700, 1300], "kind": "corridor" } ],
    "edges": [ { "a": "n1", "b": "n2", "length_m": 12.4 } ]
  }
}
```

Giải thích các trường chính:

| Trường | Ý nghĩa |
|---|---|
| `kind` | Loại thực thể: `room`, `stairs`, `elevator`, `toilet`, `counter` (quầy), `storage`, `technical` (phòng kỹ thuật điện) |
| `bbox` | Khung chữ nhật `[x, y, rộng, cao]`, tính bằng pixel |
| `polygon` | Danh sách đỉnh, chỉ điền khi khung không phải chữ nhật |
| `access` | `public`, `staff` hoặc `restricted`. Dẫn đường không đưa khách vào khu `staff` và `restricted` |
| `connector_id` | Chỉ có ở thang máy và thang bộ. Cùng một mã ở nhiều tầng nghĩa là cùng một cái thang |
| `doors[].source` | `inferred` là suy ra từ hình, `sign` là có ảnh biển phòng, `walk` là đã đi tới |
| `provenance.geometry_from` | `cv` là khung tìm bằng xử lý ảnh, `llm` là khung do AI vẽ, `manual` là người sửa tay |
| `provenance.votes` | Số lần chạy AI đọc ra cùng một kết quả, trên tổng số lần chạy |
| `nav_graph` | Đồ thị đường đi, do code tính từ vùng đi được. Không do AI sinh |

### 3.3. File tòa nhà `building.json`

```json
{
  "schema_version": "0.1",
  "hospital": { "id": "hoanmy_thuduc", "name": "Bệnh viện Hoàn Mỹ Thủ Đức", "address": "...", "lat": 0, "lng": 0 },
  "floors": [ { "id": "T1", "level": 1, "file": "floors/T1.json" } ],
  "connectors": [
    { "id": "stairs_1", "kind": "stairs", "floors": ["T1", "T2", "T3"], "access": "public" },
    { "id": "elevator_visitor", "kind": "elevator", "floors": ["T1", "T2", "T3"], "access": "public" }
  ],
  "departments": [ { "name": "Khoa Nội soi", "floor": "T2", "entity_ids": ["T2-noi-soi-tren"], "source": "overview_board" } ],
  "sources": [ { "id": "IMG_2582", "path": "hoanmy_thuduc/floors/T2/plan/IMG_2582.HEIC", "taken_at": "2026-09-26" } ]
}
```

### 3.4. File `index.html`

- Một file duy nhất, JSON được nhúng sẵn bên trong, mở trực tiếp bằng trình duyệt.
- Có nút chọn tầng. Vẽ các khung phòng bằng SVG theo đúng tọa độ và màu trong JSON.
- Có nút bật tắt ảnh nền đã nắn phẳng, để so khung số hóa với ảnh gốc.
- Bấm vào một phòng thì hiện tên, loại, nguồn gốc, số phiếu bầu.
- Khung có độ tin cậy thấp hoặc cửa chỉ là suy đoán thì tô viền khác màu, để người kiểm tra nhìn ra ngay.

## 4. Các bước của pipeline, input và output mỗi bước

Kết quả trung gian nằm trong `generate_map_pipeline/runs/<mã bệnh viện>/<giờ chạy>/`, không commit.

| # | Bước | Input | Output | Ai làm |
|---|---|---|---|---|
| 1 | Nắn phẳng ảnh: kéo 4 góc bảng về thành hình chữ nhật, bỏ phần tường xung quanh | Ảnh chụp bảng | `plan_rect.png` | Code (OpenCV). Người bấm 4 góc nếu code tìm sai |
| 2 | Tìm khung phòng: tách các vùng màu khỏi nền | `plan_rect.png` | `cv_boxes.json`: tọa độ khung, màu | Code |
| 3 | Đọc chữ và gán nhãn: đọc tên phòng, biểu tượng, gán vào từng khung. Tìm khu vực, lối thoát hiểm, "Bạn ở đây" | `plan_rect.png`, ảnh cận, `cv_boxes.json` | `llm_run_1.json` ... `llm_run_N.json` | Codex (`codex exec`), chạy N lần (N = 3) |
| 4 | Bỏ phiếu: gộp N lần chạy theo từng khung | Các file ở bước 3 | `merged.json` kèm số phiếu | Code |
| 5 | Kiểm tra lớp 1 | `merged.json` | `check_report.json` | Code: đúng schema, tên không trùng, mỗi tầng có thang nối, khung không chồng nhau |
| 6 | Kiểm tra lớp 2 | Ảnh vẽ khung đè lên ảnh gốc | Danh sách lỗi | Codex nhìn ảnh và báo khung sai, tên sai |
| 7 | Sửa lỗi | `merged.json` và danh sách lỗi | `merged.json` bản mới | Codex, chỉ sửa đúng chỗ bị báo, tối đa 3 vòng. Còn lỗi thì hỏi team |
| 8 | Gắn tỉ lệ mét | `merged.json`, dữ liệu phyphox | `px_per_m`, `north_deg`, sai số | Code |
| 9 | Dựng đồ thị đường đi | Vùng đi được, vị trí cửa, thang | `nav_graph` | Code |
| 10 | Xuất file | Toàn bộ trên | `floors/*.json`, `building.json`, `index.html` | Code |

Vì sao tách: xử lý ảnh (bước 2) cho khung chính xác tới từng pixel vì bảng là hình vẽ đồ họa rõ nét. AI đọc chữ và hiểu ngữ nghĩa tốt nhưng vẽ khung kém chính xác. Mỗi bên làm phần mình giỏi.

## 5. Đo chất lượng

- Gán nhãn tay tầng 2 một lần để làm đáp án chuẩn: khoảng 70 thực thể.
- Chỉ số: tỉ lệ phòng tìm đúng tên, tỉ lệ khung trùng với đáp án (độ chồng khung IoU từ 0,5 trở lên), số cửa đúng.
- Chỉ số tỉ lệ mét: sai lệch giữa khoảng cách trên bản đồ và khoảng cách đi bộ đo được, tính bằng mét.

## 6. Còn mở

- Đặt tên tầng theo bảng (tầng 1, tầng 2) hay theo tòa nhà (trệt, lửng). Hoàn Mỹ Thủ Đức cần xác nhận tầng thấp nhất gọi là gì.
- Tên và cách gắn MCP tìm kiếm web vào Codex.
