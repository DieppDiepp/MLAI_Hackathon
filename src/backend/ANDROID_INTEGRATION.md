# Tích hợp app Android (Kotlin) với backend Lối Khám

Tài liệu này dành cho agent làm app Android. Mọi thứ cần biết đều nằm trong file này. Không cần đọc repo nào khác.

## 1. Tình hình

- App Kotlin hiện đã có: tìm đường, và cập nhật vị trí người dùng khi người dùng đi, bằng cảm biến điện thoại (đếm bước, la bàn).
- App chưa nối với backend. Việc cần làm: nối app vào backend dùng chung.
- Backend đang chạy tại **https://45-128-222-24.sslip.io**. Bản web của dự án cũng dùng backend này.
- Backend có 4 thứ:
  1. `GET /api/floors`: dữ liệu bản đồ mọi tầng, kèm hằng số định vị dùng chung (`positioning`).
  2. `GET /api/route`: tìm đường, kể cả khác tầng.
  3. WebSocket `/live`: gửi vị trí, hướng đi và trạng thái chỉ đường của người dùng lên trang CRM của bác sĩ. Kèm nút "Tôi bị lạc".
  4. WebSocket `/api/ronin`: chế độ định vị RoNIN. App gửi cảm biến thô, server chạy mạng RoNIN, trả vận tốc đi bộ (mục 7b).
- Không có đăng nhập, không cần token.
- Không sửa được backend từ phía app. Cần đổi API thì báo lại cho team backend.

## 2. Tính năng: app phải có đủ như web

**Quy tắc: web và app có cùng bộ tính năng.** Mọi tính năng web đang có, app phải có, hành vi giống nhau. Định vị bằng cảm biến cả hai bên đều có, 2 chế độ như nhau: Baseline (mục 7) và RoNIN (mục 7b), cùng thuật toán và cùng hằng số lấy từ server (bản web: `src/web/pdr.js`). Ngoại lệ duy nhất: app có gợi ý đổi tầng bằng khí áp kế, web không có vì trình duyệt không đọc được khí áp kế. Sau này team thêm tính năng cho bên nào thì phải thêm cho bên kia.

Mở bản web https://45-128-222-24.sslip.io trên điện thoại để xem và bấm thử từng tính năng dưới đây. Dùng bảng này làm checklist, làm xong tick từng dòng.

### Bản đồ

| # | Tính năng | Hành vi trên web |
|---|---|---|
| B1 | Xem tất cả tầng | Các tầng xếp chồng kiểu 3D. Kéo để xoay, chụm hai ngón hoặc lăn chuột để phóng to. Chạm một tầng để mở tầng đó |
| B2 | Xem một tầng | Sơ đồ 2D của tầng. Kéo để di chuyển, chụm hai ngón để phóng to. Trên điện thoại dọc, sơ đồ xoay 90 độ cho vừa màn hình |
| B3 | Thanh chọn tầng | Cột nút bên phải: một nút "tất cả tầng (3D)" và một nút cho mỗi tầng, tầng cao ở trên. Tầng nằm trên đường đi có chấm đánh dấu. Tầng chưa có bản đồ thì nút mờ |
| B5 | Tầng chưa có bản đồ | Hiện thẻ "`<Tầng>` chưa có sơ đồ", nút "Xem tất cả tầng" |
| B6 | Nút căn giữa | Đưa bản đồ về khung vừa màn hình |
| B7 | Vẽ đường đi | Vẽ `pts` trên từng tầng. Có chấm ở điểm đi và ghim ở điểm đến. Điểm đổi tầng có ghim ở ô thang |

### Chọn điểm

| # | Tính năng | Hành vi trên web |
|---|---|---|
| C1 | Chạm một phòng | Mở thẻ phòng: tên, tên tiếng Anh, tầng, nhãn "Nối các tầng" nếu là thang. Hai nút "Đến đây" và "Đi từ đây" |
| C2 | Chạm hành lang (chỗ không phải phòng) | Ghim điểm `{floor, x, y}`. Thẻ "Vị trí đã chọn", ghi "Gần `<phòng gần nhất>`". Hai nút "Tôi đang ở đây" và "Đến đây". Chạm ngoài `frame` thì đóng thẻ |
| C3 | Tìm kiếm | Ô "Bạn muốn đến đâu?" (chọn điểm đến) hoặc "Bạn đang ở đâu?" (chọn điểm đi). Tìm không dấu trên cả tên tiếng Việt và tiếng Anh: gõ "phong kham" ra "PHÒNG KHÁM". Tên bắt đầu bằng từ khóa xếp lên trước. Tối đa 60 kết quả. Ô trống thì hiện mọi phòng (trừ ô thang). Mỗi dòng: biểu tượng, tên, tên phụ, tầng. Bấm Enter thì chọn kết quả đầu |
| C4b | Lọc theo tầng | Hàng chip dưới nút tìm nhanh: "Tất cả tầng" rồi một chip cho mỗi tầng có bản đồ, ghi tên ngắn (`short`: B1, 1, 2...), xuống dòng khi hết chỗ. Chọn một tầng thì chỉ hiện phòng tầng đó, kết hợp được với từ khóa. Dòng đầu danh sách ghi "Tầng 2 · 19 kết quả". Mở ô tìm thì luôn về "Tất cả tầng" |
| C4 | Nút tìm nhanh | 5 nút dưới ô tìm: Thang máy (`thang may`), Vệ sinh (`ve sinh`), Khám (`kham`), Quầy (`quay`), Cách ly (`cach ly`). Bấm thì điền từ khóa vào ô tìm |
| C5 | Điểm đi mặc định | Người dùng chọn điểm đến mà chưa có điểm đi thì điểm đi là Quầy đăng ký khám, `tang-2:40`. Chọn điểm đến trùng điểm đi mặc định thì mở ô tìm điểm đi |

### Đường đi

| # | Tính năng | Hành vi trên web |
|---|---|---|
| D1 | Thẻ lộ trình | Ô "Từ" và "Đến" kèm tên tầng, bấm vào ô thì mở tìm kiếm cho ô đó. Chưa có điểm đến thì ô "Đến" ghi "Bạn muốn đến đâu?". Nút đổi chiều (hoán đổi điểm đi, điểm đến) và nút đóng (bỏ điểm đến) chỉ hiện khi đã có điểm đến. **Điện thoại:** thẻ nằm trên cùng màn hình, nổi trên bản đồ (nhãn tầng và cột chọn tầng nằm ngay dưới thẻ), luôn hiện trừ lúc đang tìm kiếm hoặc đang dẫn đường. Tóm tắt, nút bắt đầu, các bước nằm ở tấm vuốt phía dưới. **Máy tính:** thẻ nằm đầu panel trái, dưới tên bệnh viện |
| D2 | Chọn loại thang | Điện thoại: đầu tấm vuốt dưới. Máy tính: ngay dưới thẻ lộ trình. 3 nút: "Nhanh nhất" (`any`), "Chỉ thang máy" (`elevator`), "Chỉ thang bộ" (`stair`). Đổi thì tìm đường lại |
| D3 | Tóm tắt | "`<minutes>` phút", "`<meters>` m · qua `<tên thang>`" hoặc "cùng tầng". Đang tìm thì hiện "Đang tìm đường…" |
| D4 | Danh sách bước | Các bước như mục 6. Bấm một bước thì bản đồ chuyển tới tầng của bước đó |
| D5 | Báo lỗi | `no-shaft`: "Không có `<thang>` nối `<tầng>` với `<tầng>`. Thử chọn "Nhanh nhất"." `no-path`: "Không tìm được đường đi giữa hai điểm này." Mất mạng: "Không kết nối được máy chủ." |

### Dẫn đường từng bước

| # | Tính năng | Hành vi trên web |
|---|---|---|
| N1 | Bắt đầu | Nút "Bắt đầu chỉ đường". Vào bước 1, bản đồ chuyển tới tầng của bước đó |
| N2 | Màn hình bước | Biểu tượng và tiêu đề bước, "Bước i/n", "Còn ~x phút", thanh tiến độ |
| N3 | Chuyển bước | Nút lùi, nút "Bước tiếp theo". Bước cuối thì nút là "Đã đến nơi", bấm là thoát dẫn đường. Nút "Thoát" |
| N4 | Đổi điểm khi đang dẫn đường | Có link "Đổi" cạnh điểm đi, điểm đến. Đổi xong thì tìm đường lại và tự vào lại chế độ dẫn đường |
| N5 | Giọng nói | Chuông rồi câu hướng dẫn (rẽ, đi thẳng, ngược hướng, lệch đường, đường mới, thang, sắp tới, đã tới), rung với câu cần làm ngay. Nút loa cạnh "Thoát" bật tắt, lưu lại. Cùng luật và cùng file âm thanh với app (`VoiceGuide.kt` bên app, `src/web/voice.js` bên web) |
| N6 | Chỉ đường bằng camera | Nút máy ảnh cạnh nút loa. Bấm thì camera sau phủ toàn màn hình, một mũi tên xanh nằm trên sàn chỉ hướng cần đi. Góc mũi tên = hướng đoạn tuyến dưới chấm xanh (`lineHeading` của tracker) trừ hướng máy đang chỉ (cùng giá trị với hình nón quanh chấm xanh). Thẻ trên cùng là bước hiện tại và "`<m>` m nữa rẽ trái/phải" hoặc "Còn `<m>` m". Ở bước thang thì ẩn mũi tên, chỉ hiện thẻ. Đi lệch tuyến thì hiện "Bạn đang đi khác tuyến". Không mở được camera thì mũi tên vẫn chạy trên nền tối. Dưới cùng nhắc "Chú ý xung quanh khi đi". Nút X đóng, thoát dẫn đường thì tự đóng. Không dùng ARCore. Bản web: `src/web/ar.js` |

App thêm: vị trí người dùng tự di chuyển trên bản đồ theo cảm biến (mục 7). Tới mốc thì có thể tự sang bước tiếp, nhưng vẫn giữ nút bấm tay.

### Định vị

| # | Tính năng | Hành vi trên web |
|---|---|---|
| P1 | Chế độ Baseline | Đếm bước, hướng từ gyro và la bàn, bám tuyến (mục 7). Mặc định |
| P2 | Chế độ RoNIN | Cảm biến gửi lên `/api/ronin`, server trả vận tốc, mỗi vận tốc thành một bước (mục 7b) |
| P3 | Nút đổi chế độ | Nút nổi trên bản đồ, ngay dưới nút căn giữa. Chữ "Baseline" hoặc "RoNIN". Đang ở RoNIN thì nút nền xanh, chữ trắng. Bấm là đổi chế độ và học lại hướng bắc của RoNIN từ đầu. Lựa chọn lưu lại (SharedPreferences), mở lại app vẫn giữ |
| P4 | Mất kết nối RoNIN | Dòng trạng thái định vị ghi "RoNIN (mất kết nối)". Tự nối lại sau 2 giây. Không tự chuyển về Baseline |

### Hỗ trợ và realtime

| # | Tính năng | Hành vi trên web |
|---|---|---|
| H1 | Gửi trạng thái lên CRM | Từ lúc người dùng chọn điểm đầu tiên, gửi `state` mỗi khi có thay đổi (mục 8) |
| H2 | Nút "Tôi bị lạc" | Hiện khi đã có điểm đi. Bấm thì gửi `help`. Các dòng trạng thái: "Đang gửi yêu cầu hỗ trợ…", "Đã gửi yêu cầu. Nhân viên sẽ tới chỗ bạn.", "Nhân viên đang tới hỗ trợ bạn.", "Yêu cầu hỗ trợ đã xong." Đang có yêu cầu thì ẩn nút, xong thì hiện lại |

### Chung

| # | Tính năng | Hành vi trên web |
|---|---|---|
| G1 | Hai ngôn ngữ | Nút VI/EN đổi toàn bộ chữ, cả tên phòng (`name` hoặc `name_en`), tên tầng, tên bệnh viện, các bước |
| G2 | Tên phòng | Đổi chữ in hoa sang viết hoa chữ đầu câu: "PHÒNG KHÁM NỘI" thành "Phòng khám nội". Từ ngắn không có nguyên âm (ví dụ "CT") giữ nguyên. Thang máy thêm mã ngắn từ `link`: `elevator-EF` thành "Thang máy EF". Phòng không tên thì ghi "Không tên". Tên phụ là tên ở ngôn ngữ còn lại (thang thì không có tên phụ) |
| G3 | Tên bệnh viện | Hiện ở đầu màn hình, lấy từ `hospital` |
| G4 | Lỗi tải bản đồ | "Không tải được dữ liệu bản đồ: `<lỗi>`" |
| G5 | Phím quay lại | Android: nút Back đóng lần lượt: tìm kiếm, rồi dẫn đường, rồi thẻ phòng. Không tự chuyển sang xem 3D. Web làm việc này bằng phím Esc |
| G6 | Không tự vào 3D | Mở app, tìm đường (kể cả khác tầng), sang bước đổi tầng: luôn ở sơ đồ 2D. App mở ở tầng của điểm đi. Bước "Lên/Xuống tầng" hiện tầng đang đứng (ô thang). Chỉ vào 3D khi người dùng bấm nút 3D trên thanh chọn tầng hoặc nút "Xem tất cả tầng" (B5). Lý do: chuyển 3D tự động gây chói mắt |

## 3. Địa chỉ

```kotlin
const val API_BASE = "https://45-128-222-24.sslip.io"
const val WS_BASE = "wss://45-128-222-24.sslip.io"
```

| Dùng cho | URL |
|---|---|
| Dữ liệu bản đồ | `https://45-128-222-24.sslip.io/api/floors` |
| Tìm đường | `https://45-128-222-24.sslip.io/api/route?from=tang-2:40&to=tang-3:1&pref=any` |
| Realtime | `wss://45-128-222-24.sslip.io/live?role=patient&id=<mã phiên>` |
| Trang CRM bác sĩ (để kiểm tra) | https://45-128-222-24.sslip.io/crm.html |
| Bản web cho bệnh nhân (để so sánh) | https://45-128-222-24.sslip.io |

- Để địa chỉ ở **một chỗ** trong app (hằng số hoặc `BuildConfig`), sau này đổi server chỉ sửa một chỗ.
- Thêm quyền `android.permission.INTERNET` vào `AndroidManifest.xml`. Server dùng https nên không cần cấu hình cleartext.
- Mở thử 2 URL HTTP ở trên bằng trình duyệt để xem dữ liệu thật.

## 4. Thư viện

Chỉ cần OkHttp (có sẵn WebSocket) và một thư viện JSON. App đã có thư viện nào (Retrofit, Ktor, Moshi, Gson, kotlinx.serialization) thì dùng tiếp, không thêm mới.

```kotlin
implementation("com.squareup.okhttp3:okhttp:4.12.0")
```

## 5. Dữ liệu bản đồ: `GET /api/floors`

Gọi một lần khi mở app. Dùng dữ liệu này để vẽ bản đồ, thay cho file bản đồ đang nhúng trong app (nếu có).

```json
{
  "hospital": { "name": "Bệnh viện Hoàn Mỹ Thủ Đức", "name_en": "Hoan My Thu Duc Hospital" },
  "positioning": {
    "plan_north_deg": 300, "step_k": 0.45,
    "reroute": { "every_m": 10, "pause_ms": 2000, "min_gap_ms": 5000 },
    "ronin": { "chunk_s": 0.5, "min_speed_mps": 0.2, "warmup_samples": 8 },
    "pdr": { "step": { "MIN_GAP": 0.28, "...": "..." }, "learner": { "...": "..." }, "fusion": { "...": "..." }, "tracker": { "...": "..." } }
  },
  "floors": [
    { "id": "tang-1", "level": 1, "name": "Tầng 1", "name_en": "Floor 1", "data": { "...": "giống tầng 2" } },
    { "id": "tang-2", "level": 2, "name": "Tầng 2", "name_en": "Floor 2",
      "data": {
        "floor_id": "tang-2", "width": 2121, "height": 885,
        "rooms": [
          { "id": 3, "name": "THANG BỘ 2", "name_en": "STAIRCASE 2", "kind": "stair", "link": "stair-2",
            "color": "#9f713a", "text_color": "#ffffff",
            "polygon": [[644,167],[753,167],[753,214],[644,214]] },
          { "id": 40, "name": "QUẦY ĐĂNG KÝ KHÁM", "name_en": "RECEPTION",
            "color": "#9b8588", "text_color": "#ffffff",
            "polygon": [[1864,375],[1991,375],[1991,411],[1864,411]] }
        ],
        "labels": [
          { "name": "SẢNH THÂN NHÂN THEO DÕI CA MỔ", "name_en": "OPERATING THEATRE WAITING ROOM",
            "at": [875,414], "w": 155, "h": 70 }
        ]
      }
    }
  ]
}
```

- **`positioning`: hằng số định vị, dùng chung với web.** App đọc mọi hằng số định vị từ đây, không ghi cứng trong app. Đổi số trên server là web và app cùng đổi.
  - `plan_north_deg`: độ la bàn khi quay mặt về phía trên của sơ đồ. Mọi tầng chung một khung (theo tầng 2) nên chỉ có một số. Đo tại Hoàn Mỹ ngày 2026-10-03. Hướng trên sơ đồ = `(compassDeg - plan_north_deg + 360) % 360`.
  - `step_k`: hệ số bước ban đầu, bước dài `step_k * (biên độ gia tốc)^0.25` mét, rồi học theo từng người.
  - `reroute`: đi lệch tuyến thì gọi lại `/api/route` sau mỗi `every_m` mét lệch, hoặc khi đứng yên `pause_ms`. Hai lần gọi cách nhau ít nhất `min_gap_ms`.
  - `ronin`: tham số chế độ RoNIN của web (mục 7).
  - `pdr`: mọi hằng số thuật toán PDR của web, tên giữ nguyên như trong `src/web/pdr.js`: `step` (phát hiện bước), `learner` (học độ dài bước), `fusion` (hợp nhất gyro và la bàn, kéo hướng về tuyến), `tracker` (bám tuyến, khúc cua, đi lệch). Ý nghĩa từng số: comment ở hàm tương ứng trong `pdr.js`.
- Chỉ tầng đã có bản đồ mới có trong danh sách (hiện có B1, 1 đến 5, 7, 8; tầng 6 là văn phòng nội bộ, không đưa vào). Tầng hầm có `level` âm (B1 là -1), nên hiện nút tầng bằng khóa `short` ("B1", "4"), không hiện `level`. Số tầng có thể tăng khi team số hóa thêm, nên app đọc danh sách này chứ không ghi cứng số tầng. Code app cũ có kiểm tra `data == null` thì cứ giữ, không sao.
- **Tọa độ** của mọi thứ là pixel trên sơ đồ tầng đó. Gốc (0,0) ở góc trên trái, `x` tăng sang phải, `y` tăng xuống dưới. Khung sơ đồ rộng `width`, cao `height`.
- **Mã phòng là vị trí của phòng trong mảng `rooms`** (index, đếm từ 0). Hiện field `id` trùng với index. Khi gọi API, dùng index.
- Phòng có `kind` (`"elevator"` hoặc `"stair"`) và `link` là ô thang. Cùng `link` ở hai tầng là cùng một thang.
- `labels`: chữ đặt trên sơ đồ, không phải phòng. `at` là tâm chữ, `w`, `h` là khung chữ.
- `frame`: `[x1, y1, x2, y2]`, khung vùng có sơ đồ. Chạm ngoài khung này thì không ghim điểm.
- Các field khác (`registration`, `walkways`...) app bỏ qua.
- Ô tìm kiếm chỉ hiện phòng có `name` không rỗng và không phải chỉ toàn chữ số.
- Hiện có tầng 2 và tầng 3. Không viết cứng số tầng trong app, đọc từ `floors`.

## 6. Tìm đường: `GET /api/route`

**Chuyển sang dùng API này thay cho code tìm đường trong app.** Lý do: web và app phải ra cùng một đường, để trang CRM khớp với cái bệnh nhân đang thấy. Code tìm đường cũ có thể giữ làm dự phòng khi mất mạng, không bắt buộc.

```
GET https://45-128-222-24.sslip.io/api/route?from=<điểm>&to=<điểm>&pref=any
```

Một **điểm** có 2 dạng:

| Dạng | Ví dụ | Khi nào |
|---|---|---|
| `<mã tầng>:<mã phòng>` | `tang-2:40` | Người dùng chọn một phòng |
| `<mã tầng>@<x>,<y>` | `tang-2@700,260` | Người dùng ghim một chỗ trên sơ đồ, hoặc dùng vị trí hiện tại của người dùng |

`pref`: `any` (mặc định), `elevator` (chỉ đi thang máy), `stair` (chỉ đi thang bộ).

Dùng `HttpUrl.Builder().addQueryParameter(...)` để mã hóa tham số.

Kết quả thật khi gọi `from=tang-2:40&to=tang-3:1`:

```json
{
  "from": { "floor": "tang-2", "id": 40 },
  "to": { "floor": "tang-3", "id": 1 },
  "pref": "any",
  "meters": 53,
  "minutes": 2,
  "segments": [
    { "floor": "tang-2", "meters": 17, "pts": [[1854,346],[1702,326],[1446,326]] },
    { "floor": "tang-3", "meters": 36, "pts": [[1346,334],[434,298]] }
  ],
  "transfer": { "link": "stair-1", "kind": "stair",
                "a": { "floor": "tang-2", "id": 36 }, "b": { "floor": "tang-3", "id": 23 } },
  "assumptions": { "metersPerPx": 0.0512, "pxPerM": { "tang-2": [23.51, 15.56], "tang-3": [25.46, 14.04] },
                   "walkSpeedMps": 1.1, "floorChangeSec": 40 },
  "computeMs": 273
}
```

- `segments`: 1 đoạn nếu cùng tầng, 2 đoạn nếu khác tầng. `pts` là đường gấp khúc, pixel trên sơ đồ tầng đó. Vẽ nối các điểm.
- `transfer`: `null` nếu cùng tầng. Khác tầng thì cho biết loại thang (`kind`), ô thang ở tầng đi (`a`) và ở tầng đến (`b`).
- `meters`, `minutes`: tổng quãng đường và thời gian. Hiện thẳng, không tự tính lại.
- `assumptions`: tỉ lệ và tốc độ server đang dùng. App dùng đúng các số này khi đổi pixel sang mét.
  - `pxPerM[tầng] = [sx, sy]`: số pixel cho 1 mét theo trục ngang và trục dọc của tầng đó. Bảng sơ đồ không đúng tỉ lệ nên 2 trục khác nhau. Đi 1 m theo hướng `heading` thì dịch `sx * sin(heading)` px ngang và `sy * cos(heading)` px dọc.
  - `metersPerPx`: một số trung bình, chỉ giữ cho app chưa đọc `pxPerM`. Có `pxPerM` thì dùng `pxPerM`.

### Các bước chỉ đường

Chia bước giống bản web:

- **Cùng tầng** (`transfer == null`): 1 bước. Tiêu đề "Đi tới `<tên phòng đích>`", phụ đề "`<tên tầng>` · `<segments[0].meters>` m".
- **Khác tầng**: 3 bước.
  1. "Đi tới `<tên ô thang a>`", phụ đề "`<tầng đi>` · `<segments[0].meters>` m".
  2. "Lên `<tầng đến>`" hoặc "Xuống `<tầng đến>`" (so `level` của 2 tầng), phụ đề "Bằng `<tên ô thang a>`".
  3. "Đi tới `<tên phòng đích>`", phụ đề "`<tầng đến>` · `<segments[1].meters>` m".

Tên ô thang lấy từ `rooms[transfer.a.id].name` của tầng `transfer.a.floor`. Phòng đích là một chỗ ghim thì gọi là "Gần `<phòng gần nhất>`" (cách tìm phòng gần nhất ở mục 8).

Thời gian còn lại khi đang ở bước `i`:

```
giây = (tổng meters các bước từ i trở đi) / walkSpeedMps + (số bước đổi tầng còn lại) * floorChangeSec
phút = max(1, làm tròn lên(giây / 60))
```

### Lỗi

| Trả về | Ý nghĩa | App làm gì |
|---|---|---|
| HTTP 400 `{"error":"bad-request","message":...}` | Sai dạng `from`/`to`, phòng không tồn tại, hoặc điểm nằm ngoài sơ đồ | Lỗi code, ghi log |
| HTTP 200 `{"error":"no-path"}` | Không có đường đi | Báo "Không tìm được đường" |
| HTTP 200 `{"error":"no-shaft"}` | Khác tầng nhưng không có thang nối, hoặc không có loại thang đã chọn | Báo, gợi ý đổi `pref` về `any` |
| Lỗi mạng | | Báo mất kết nối, cho thử lại |

**Luôn kiểm tra field `error` trước.** `no-path` và `no-shaft` trả về HTTP 200.

Người dùng đổi điểm đi hoặc điểm đến liên tục thì chỉ dùng kết quả của lần gọi mới nhất, bỏ các kết quả về muộn.

## 7. Vị trí realtime từ cảm biến

### Vì sao

GPS trong nhà sai từ 13 đến 262 m (team đã đo thực tế), và không biết đang ở tầng nào. Một tầng bệnh viện chỉ rộng vài chục mét, nên GPS không dùng được. App dùng **PDR** (Pedestrian Dead Reckoning, suy vị trí từ bước chân): biết điểm xuất phát, đếm bước bằng cảm biến, lấy hướng bằng la bàn, cộng dồn ra vị trí hiện tại.

Vị trí này phải gửi lên backend **realtime**. Khi bệnh nhân bấm "Tôi bị lạc", bác sĩ nhìn trang CRM biết ngay bệnh nhân đang ở đâu, đang đi hướng nào.

### Ai làm gì

| Phía | Việc |
|---|---|
| App | Đọc cảm biến, đếm bước, tính hướng, cộng dồn ra vị trí (`pos`) và hướng (`heading`) theo pixel sơ đồ. Gửi lên qua WebSocket (mục 8) |
| Backend | Không tính gì. Nhận `pos`, `heading` rồi chuyển cho trang CRM. Chỉ giữ giá trị mới nhất, không lưu lịch sử |
| Trang CRM | Chấm bệnh nhân tại `pos` |

PDR chạy hết trên điện thoại. Lý do: màn hình người dùng phản hồi ngay, mất mạng vẫn dẫn đường được, server không phải nhận dữ liệu cảm biến thô (hàng chục mẫu mỗi giây). **Ở chế độ Baseline không gửi dữ liệu cảm biến thô lên backend.** Chế độ RoNIN thì có gửi, xem mục 7b.

### Cách tính trên app

App đã có phần đếm bước và hướng. Nối phần đó với bản đồ và đường đi như sau:

1. **Điểm xuất phát:** điểm đầu của đường đi, `segments[0].pts[0]`.
2. **Mỗi bước chân** (cảm biến `Sensor.TYPE_STEP_DETECTOR`, hoặc cách đếm app đang có), dịch vị trí đi một bước theo `heading`:
   ```kotlin
   // heading in plan degrees: 0 = up, 90 = right, clockwise. Plan y grows downward.
   // (sx, sy) = assumptions.pxPerM[floor]: plan px per metre along x and along y
   x += stepLengthM * sx * sin(Math.toRadians(heading))
   y -= stepLengthM * sy * cos(Math.toRadians(heading))
   ```
3. **Đổi độ la bàn sang độ trên sơ đồ:** `heading = (compassDeg - northDeg + 360) % 360`. `northDeg` là `positioning.plan_north_deg` trong `/api/floors` (mục 5), đã đo tại bệnh viện, dùng cho mọi tầng. Không tự hiệu chỉnh nữa.
   Hướng của đoạn từ điểm `(x1,y1)` tới `(x2,y2)` trên sơ đồ: `(Math.toDegrees(atan2(x2 - x1, -(y2 - y1))) + 360) % 360`.
4. **Làm tròn hướng theo hành lang:** hành lang bệnh viện phần lớn vuông góc với nhau. Nếu `heading` lệch dưới khoảng 20 độ so với một trong 4 hướng 0, 90, 180, 270 thì làm tròn về hướng đó. Team đã thử: sai số sau một vòng đi giảm từ 10,8 m còn 4,1 m.
5. **Bám đường:** đang dẫn đường thì kéo vị trí về điểm gần nhất trên `pts` của đoạn hiện tại, nếu cách đường dưới khoảng 3 m (khoảng 40 px). Cách xa hơn khoảng 5 m (khoảng 60 px) thì coi là đi lệch: gọi lại `/api/route` với `from=<tầng>@<x>,<y>` là vị trí hiện tại. Giữa hai lần gọi lại, chờ ít nhất 5 giây.
5b. **Đi ngược chiều:** nếu `heading` lệch hướng đoạn tuyến hiện tại từ `positioning.pdr.tracker.BACK_DEG` (135°) trở lên, người dùng đang quay lại hành lang vừa đi. Lùi vị trí dọc theo tuyến đúng quãng vừa đi, không tiến về đích. Không lùi quá khúc cua vừa qua (hoặc điểm xuất phát). Lùi quá đó thêm `OFF_ROUTE_M` (4 m) thì coi là đi lệch (bước 5). Hiện dòng "Bạn đang đi ngược chiều. Quay lại theo đường màu xanh để tới nơi.". Đoạn có đi lùi không dùng để học chiều dài bước. Bản web: `tracker` trong `src/web/pdr.js`.
6. **Chốt vị trí ở mốc:** khi người dùng tới thang hoặc bấm sang bước tiếp, đặt vị trí đúng vào mốc đó. Sai số cộng dồn bị xóa ở đây. Đổi tầng thì vị trí mới là `segments[1].pts[0]`, tầng mới là `segments[1].floor`.
7. **Chiều dài bước khác nhau mỗi người:** ban đầu tính bằng `positioning.step_k` như web. Mỗi lần chốt ở mốc, app biết quãng đường thật (độ dài đoạn vừa đi, đổi ra mét bằng `pxPerM`) và số bước đã đếm. Chia ra chiều dài bước mới, lấy trung bình với giá trị cũ. Lưu vào SharedPreferences. Bản web làm đúng như vậy ở mỗi khúc cua (`PDR.stepLearner` trong `src/web/pdr.js`).

### Giới hạn, nói rõ khi demo

- Giả định người dùng cầm điện thoại trên tay, nhìn màn hình. Để trong túi thì hướng sai.
- La bàn bị nhiễu gần thang máy, tủ kim loại. Bước 4 và bước 6 giảm ảnh hưởng, không xóa hết.
- Cảm biến chỉ chạy khi app đang mở. Không theo dõi nền.

## 7b. Chế độ RoNIN: WebSocket `/api/ronin`

### Vì sao

RoNIN (Herath và cộng sự, ICRA 2020) là mạng nơ-ron đoán vận tốc đi bộ từ gyro và gia tốc, không đếm bước. Team đã thử trên 4 lượt đi thật: sai hướng 1,2° so với 7,9° của Baseline, sai quãng 14% so với 55%. Model chạy trên server, cùng một bản cho web và app.

**Không nhúng model vào app.** Giấy phép model (Simon Fraser University) chỉ cho dùng nghiên cứu phi thương mại và không cho chuyển cho người khác, nên không phát kèm APK được. Giữ một bản xử lý trên server thì web và app ra cùng kết quả. Chế độ này cần mạng.

### Ai làm gì

| Phía | Việc |
|---|---|
| App | Đọc cảm biến 200 Hz, gửi lên `/api/ronin`. Nhận vận tốc, đổi thành bước, đưa vào đúng phần bám tuyến của Baseline (mục 7 bước 1, 5, 6) |
| Backend | Xoay cảm biến về khung thẳng đứng, chạy mạng RoNIN, mỗi 0,5 s trả một vận tốc |

### Kết nối

```
wss://45-128-222-24.sslip.io/api/ronin
```

Nối khi chế độ RoNIN bật, đóng khi tắt. Mất kết nối thì tự nối lại sau 2 giây.

### Cảm biến

Đăng ký 3 cảm biến với chu kỳ 5000 µs (200 Hz, đúng tần số model đã học; web chỉ được khoảng 60 Hz):

- `Sensor.TYPE_ACCELEROMETER`: gia tốc **có** trọng lực, m/s².
- `Sensor.TYPE_GYROSCOPE`: rad/s.
- `Sensor.TYPE_GAME_ROTATION_VECTOR`: hướng máy không dùng từ kế, đúng nguồn RoNIN dùng khi huấn luyện.

Mỗi mẫu gia tốc tạo một dòng, ghép với giá trị gyro và hướng máy mới nhất.

### App gửi `imu`

Khoảng 4 lần mỗi giây, gom các mẫu từ lần gửi trước:

```json
{ "type": "imu", "s": [[t, ax, ay, az, ra, rb, rg, alpha, beta, gamma], ...] }
```

| Trường | Cách tính trên Android |
|---|---|
| `t` | `event.timestamp / 1e9` (giây, tăng dần). Mẫu có `t` không lớn hơn mẫu trước bị bỏ |
| `ax ay az` | `values[0..2]` của gia tốc kế |
| `ra rb rg` | Gyro đổi sang độ/giây theo thứ tự trục **z, x, y**: `deg(values[2])`, `deg(values[0])`, `deg(values[1])` (giống `rotationRate.alpha/beta/gamma` của trình duyệt) |
| `alpha beta gamma` | Góc hướng máy kiểu trình duyệt, tính từ game rotation vector, công thức dưới |

```kotlin
// Game rotation vector -> W3C deviceorientation angles (degrees), R = Rz(alpha) Rx(beta) Ry(gamma).
val R = FloatArray(9)
SensorManager.getRotationMatrixFromVector(R, gameRotation.values)   // row-major, device -> world
val alpha = Math.toDegrees(atan2(-R[1], R[4]).toDouble())
val beta = Math.toDegrees(asin(R[7].coerceIn(-1f, 1f)).toDouble())
val gamma = Math.toDegrees(atan2(-R[6], R[8]).toDouble())
```

- Tối đa 400 mẫu mỗi tin, tin tối đa 64 KB. Làm tròn số tới 4 chữ số thập phân cho nhẹ.
- Ngừng gửi quá 0,5 s (app ra nền) thì server bắt đầu lại, chờ thêm khoảng 1,5 s mới có vận tốc.

### Server gửi `v`

```json
{ "type": "v", "t": 12.5, "v": [0.31, 1.02] }
```

Vận tốc (m/s) trong khung của game rotation vector: `v[0]` theo trục x, `v[1]` theo trục y của khung đó. Khung này **không** có hướng bắc thật. Trễ khoảng 1,5 s so với lúc đi.

### Cách tính trên app

Hằng số lấy từ `positioning` (mục 5), gọi tắt là `P`: `P.ronin`, `P.plan_north_deg`, `P.pdr.fusion`.

1. **Hướng bắc của khung (một lần, khi bật chế độ):** 4 lần mỗi giây, lấy `d = wrap(compassDeg - azimuth(alpha, beta, gamma))`. `compassDeg` là la bàn app đang có (mục 7). `azimuth` là hướng mép trên của máy trong khung game rotation vector, hàm ở dưới. Đủ `P.ronin.warmup_samples` giá trị thì `offset` là trung bình vòng của chúng: cộng `cos` và `sin` từng giá trị, rồi lấy `atan2`.
2. **Mỗi tin `v`:** `speed = hypot(v[0], v[1])`. Nếu `speed < P.ronin.min_speed_mps` (đứng yên) hoặc chưa có `offset` thì bỏ qua.
3. **Hướng trên sơ đồ:** `raw = (deg(atan2(v[0], v[1])) + offset - P.plan_north_deg + 360) % 360`, rồi `heading = (raw + routeOffset + 360) % 360`. `routeOffset` bắt đầu bằng 0.
4. **Một bước:** dài `speed * P.ronin.chunk_s` mét, theo `heading`. Đưa vào đúng phần bám tuyến của Baseline (mục 7 bước 5, 6). **Không** dùng bước này để học chiều dài bước (mục 7 bước 7).
5. **Kéo hướng về tuyến:** sau mỗi bước, nếu đoạn tuyến hiện tại có hướng `line` và `abs(wrap(heading - line)) < P.pdr.fusion.ROUTE_GATE_DEG` thì `routeOffset += wrap(line - heading) * P.pdr.fusion.ROUTE_GAIN`.
6. **Hình nón hướng quanh chấm xanh:** không dùng `heading` (RoNIN chỉ cho hướng khi đang đi, đứng yên thì không đổi). Vẽ theo hướng máy đang chỉ: `facing = (azimuth(alpha, beta, gamma) + offset - P.plan_north_deg + routeOffset + 360) % 360`, cập nhật 4 lần mỗi giây, nên người dùng đứng xoay người thì hình nón xoay theo. Trước khi có `offset` thì vẽ theo hướng Baseline (mục 7).

`wrap(d)` đưa góc về khoảng (-180, 180]. Hàm `azimuth` giống `PDR.azimuth` của web, cùng cách chọn trục với la bàn:

```kotlin
// Heading (deg, clockwise from the frame's y axis) of the phone's top edge when flat, of its back when upright.
fun azimuth(alphaDeg: Double, betaDeg: Double, gammaDeg: Double): Double {
    val a = Math.toRadians(alphaDeg); val b = Math.toRadians(betaDeg); val g = Math.toRadians(gammaDeg)
    val top = doubleArrayOf(-cos(b) * sin(a), cos(a) * cos(b))
    val back = doubleArrayOf(-(cos(g) * sin(a) * sin(b) + cos(a) * sin(g)), -(sin(a) * sin(g) - cos(a) * cos(g) * sin(b)))
    val v = if (top[0] * top[0] + top[1] * top[1] >= back[0] * back[0] + back[1] * back[1]) top else back
    return (Math.toDegrees(atan2(v[0], v[1])) + 360) % 360
}
```

### Giới hạn

- Hướng bắc chỉ lấy từ la bàn lúc bật chế độ. La bàn lúc đó bị nhiễu thì hướng lệch, sau đó chỉ việc kéo về tuyến sửa dần.
- Mạng chậm hoặc mất mạng thì chấm đứng yên.
- Chưa thử trên Android thật. Số đo của team dùng phyphox 100 Hz.

## 8. Realtime với trang CRM: WebSocket `/live`

### Kết nối

```
wss://45-128-222-24.sslip.io/live?role=patient&id=<mã phiên>
```

- `id`: chuỗi ngẫu nhiên app tự tạo (chữ và số, 8 ký tự là đủ, tối đa 64). **Lưu vào SharedPreferences**, dùng lại khi mở lại app. Server nhận ra phiên cũ nhờ `id`, kể cả yêu cầu "Tôi bị lạc" đang mở.
- Nối khi người dùng chọn điểm đầu tiên. Không cần nối lúc vừa mở app.
- Mất kết nối thì **tự nối lại sau 2 giây**. Server giữ yêu cầu hỗ trợ đang mở, nên nối lại không mất gì.
- Mỗi tin là một chuỗi JSON, tối đa 4 KB.
- Server bỏ qua field lạ và field sai kiểu. Gửi sai không làm đứt kết nối, nhưng CRM sẽ không thấy giá trị đó.

### App gửi `state`

```json
{
  "type": "state",
  "ticket": "25",
  "from": { "floor": "tang-2", "id": 40 },
  "to": { "floor": "tang-3", "id": 4 },
  "at": { "floor": "tang-2", "id": 31 },
  "pos": { "floor": "tang-2", "x": 1430, "y": 278 },
  "heading": 270,
  "nav": true,
  "step": 0,
  "steps": 3,
  "title": "Đi tới THANG BỘ 1"
}
```

| Field | Kiểu | Ý nghĩa |
|---|---|---|
| `ticket` | chuỗi | Số thứ tự khám người dùng nhập, chỉ chữ số, tối đa 6. CRM hiện "STT 25" thay cho mã ngẫu nhiên. Chưa nhập thì gửi `""` |
| `from`, `to` | phòng hoặc `null` | Điểm đi, điểm đến. Luôn là **phòng** `{floor, id}`. Người dùng ghim một chỗ trên sơ đồ thì gửi phòng gần chỗ đó nhất |
| `at` | phòng hoặc `null` | Phòng gần vị trí hiện tại nhất. CRM ghi "Đang ở gần ...". Tính lại từ `pos` mỗi lần gửi |
| `pos` | `{floor, x, y}` hoặc `null` | Vị trí hiện tại app đang vẽ cho người dùng, pixel trên sơ đồ. CRM chấm đúng điểm này. Gửi `null` thì CRM chấm giữa phòng `at` |
| `heading` | số hoặc `null` | Hướng đang đi, độ **trên sơ đồ** (không phải độ la bàn): 0 = lên trên, 90 = sang phải, theo chiều kim đồng hồ |
| `nav` | bool | `true` khi đang dẫn đường từng bước |
| `step`, `steps` | số nguyên | Bước hiện tại (đếm từ 0) và tổng số bước |
| `title` | chuỗi | Tiêu đề bước hiện tại, tối đa 200 ký tự. Không dẫn đường thì gửi `""` |

**Phòng gần nhất** (dùng cho `from`, `to`, `at`): trong các phòng của tầng đó có `name` không rỗng và không chỉ toàn chữ số, chọn phòng có cạnh đa giác gần điểm nhất.

```kotlin
// Distance from (x, y) to the closest edge of a polygon.
fun edgeDist(poly: List<DoubleArray>, x: Double, y: Double): Double {
    var best = Double.MAX_VALUE
    for (i in poly.indices) {
        val a = poly[(i + poly.size - 1) % poly.size]; val b = poly[i]
        val dx = b[0] - a[0]; val dy = b[1] - a[1]; val len2 = dx * dx + dy * dy
        val t = if (len2 == 0.0) 0.0 else (((x - a[0]) * dx + (y - a[1]) * dy) / len2).coerceIn(0.0, 1.0)
        best = minOf(best, hypot(x - a[0] - t * dx, y - a[1] - t * dy))
    }
    return best
}

// Index of the closest named room on a floor, or null.
fun nearestRoom(rooms: List<Room>, x: Double, y: Double): Int? =
    rooms.indices
        .filter { rooms[it].name.isNotBlank() && !rooms[it].name.all(Char::isDigit) }
        .minByOrNull { edgeDist(rooms[it].polygon, x, y) }
```

**Khi nào gửi:**

- Đổi điểm đi, điểm đến, hoặc bước chỉ đường: gửi ngay.
- Đang đi: gửi sau **mỗi bước chân**, hoặc khi hướng quay hơn 30 độ. **Tối đa 2 lần mỗi giây.** Đứng yên thì không gửi.
- Làm tròn `x`, `y`, `heading` về số nguyên. Nội dung giống hệt lần gửi trước thì không gửi.

### App gửi `help`

```json
{ "type": "help" }
```

Gửi khi người dùng bấm "Tôi bị lạc". Gửi `state` mới nhất ngay trước đó để bác sĩ thấy đúng chỗ. Lúc bấm mà chưa nối được thì nhớ lại, nối xong thì gửi. Đã có yêu cầu đang mở thì server bỏ qua.

### Server gửi `help`

```json
{ "type": "help", "status": "coming" }
```

| `status` | App hiện |
|---|---|
| `null` | Không có yêu cầu. Hiện nút "Tôi bị lạc" |
| `"open"` | "Đã gửi yêu cầu, chờ nhân viên" |
| `"coming"` | "Nhân viên đang tới" |
| `"done"` | "Đã xử lý xong". Sau đó cho bấm lại nút |

- Server gửi tin này ngay khi nối, và mỗi khi trạng thái đổi.
- Bỏ qua mọi tin có `type` khác `help`.
- Vừa bấm "Tôi bị lạc" mà nhận `status: null` (tin chào khi vừa nối lại, trước khi server nhận được `help`) thì giữ nguyên trạng thái "đang gửi" trên màn hình.

### Phác thảo code

```kotlin
// Patient side of the /live channel. Reconnects on drop; the server keeps open help requests.
class LiveClient(
    private val sessionId: String,                 // random, persisted in SharedPreferences
    private val onHelpStatus: (String?) -> Unit    // called on a background thread
) {
    private val client = OkHttpClient()
    private val main = Handler(Looper.getMainLooper())
    private var ws: WebSocket? = null
    private var lastSent = ""
    private var pendingHelp = false

    fun connect() {
        val req = Request.Builder().url("$WS_BASE/live?role=patient&id=$sessionId").build()
        ws = client.newWebSocket(req, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                lastSent = ""
                if (pendingHelp) webSocket.send("""{"type":"help"}""")
            }
            override fun onMessage(webSocket: WebSocket, text: String) {
                val m = JSONObject(text)
                if (m.optString("type") != "help") return
                val status = if (m.isNull("status")) null else m.getString("status")
                if (status == null && pendingHelp) return
                if (status != null) pendingHelp = false
                onHelpStatus(status)
            }
            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) = retry()
            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) = retry()
        })
    }

    private fun retry() {
        ws = null
        main.postDelayed({ connect() }, 2000)
    }

    // stateJson: the "state" message built by the app. Skips duplicates.
    fun sendState(stateJson: String) {
        if (stateJson == lastSent) return
        if (ws?.send(stateJson) == true) lastSent = stateJson
    }

    fun askHelp() {
        pendingHelp = true
        ws?.send("""{"type":"help"}""")
    }
}
```

Đây chỉ là phác thảo. Đặt vào kiến trúc app đang có (ViewModel, coroutine, Flow...) cho hợp. Cập nhật UI trên main thread.

## 9. Thứ tự làm

1. Thêm `API_BASE`, `WS_BASE`, quyền INTERNET. Gọi `/api/floors`, vẽ bản đồ từ dữ liệu này.
2. Thay tìm đường trong app bằng `/api/route`. Vẽ `segments`, chia bước như mục 6.
3. Nối phần cảm biến đang có theo mục 7: điểm xuất phát lấy từ đường đi, bám đường, chốt ở mốc, đi lệch thì tìm đường lại. Mọi hằng số lấy từ `positioning`.
4. Thêm chế độ RoNIN (mục 7b) và nút đổi chế độ (P3).
5. Thêm `LiveClient`, gửi `state` kèm `pos` và `heading` sau mỗi bước.
6. Thêm nút "Tôi bị lạc" và hiện trạng thái `help`.
7. Đi hết checklist mục 2. Dòng nào app chưa có thì làm cho đủ.

## 10. Kiểm tra

1. Mở https://45-128-222-24.sslip.io/api/route?from=tang-2:40&to=tang-3:1 trên trình duyệt. Gọi cùng tham số trong app, kết quả phải giống.
2. Mở https://45-128-222-24.sslip.io/crm.html trên máy tính, để bên cạnh.
3. Trên app, chọn điểm đi, điểm đến, bắt đầu đi. CRM phải hiện bệnh nhân, chấm di chuyển theo người cầm điện thoại sau mỗi vài bước.
4. Đi một vòng hành lang rồi về chỗ cũ. Chấm trên CRM phải về gần điểm đầu.
5. Bấm "Tôi bị lạc" trên app. CRM bấm "Tôi đang tới", app phải đổi sang "Nhân viên đang tới". CRM bấm "Đã xử lý xong", app phải đổi sang "Đã xử lý xong".
6. Đang có yêu cầu mở thì tắt mạng điện thoại, rồi bật lại. App phải tự nối lại, CRM vẫn giữ yêu cầu.
7. Mở bản web https://45-128-222-24.sslip.io và app, chọn cùng điểm đi, điểm đến. Đường vẽ ra phải giống nhau.
8. Đặt web và app cạnh nhau, đi lần lượt từng dòng ở mục 2. Mỗi dòng phải làm được trên cả hai, chữ hiện ra giống nhau.
9. Bật chế độ RoNIN, cầm máy đứng yên 3 giây cho app học hướng bắc, rồi đi thẳng 20 bước. Chấm phải đi theo, trễ khoảng 1,5 s. Dừng lại thì chấm dừng.

## 11. Không làm

- Không tự tính lại số mét, số phút. Dùng `meters`, `minutes`, `assumptions` từ server.
- Không gửi dữ liệu cảm biến thô lên server, trừ chế độ RoNIN (`/api/ronin`).
- Không nhúng model RoNIN vào app (giấy phép, xem mục 7b).
- Không ghi cứng hằng số định vị. Đọc từ `positioning` trong `/api/floors`.
- Không viết cứng danh sách tầng, phòng. Luôn đọc từ `/api/floors`.
