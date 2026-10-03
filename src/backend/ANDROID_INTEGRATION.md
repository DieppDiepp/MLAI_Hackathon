# Tích hợp app Android (Kotlin) với backend Lối Khám

File này để đưa cho agent đang làm app Android. Mục tiêu: app Kotlin hiện tự tìm đường và tự cập nhật vị trí người dùng khi đi. Giờ app cần nối vào backend dùng chung, giống bản web (`src/web/`).

Đọc thêm: `src/backend/README.md` (mô tả gốc của API), `src/web/app.js` (client web, làm mẫu để bắt chước).

## 1. Bức tranh chung

```
Web (src/web)  ─┐
                ├──>  Backend (Node, src/backend)  <──  CRM bác sĩ (src/web/crm.html)
App Android   ──┘
```

- Web và app đều là client của **cùng một backend**. Không làm backend riêng cho app.
- Backend có 3 thứ:
  1. `GET /api/floors`: dữ liệu bản đồ mọi tầng.
  2. `GET /api/route`: tìm đường (kể cả khác tầng).
  3. WebSocket `/live`: gửi vị trí, trạng thái chỉ đường của bệnh nhân lên CRM, và nút "Tôi bị lạc".
- Không có đăng nhập. Không cần token.

## 2. Địa chỉ

| Môi trường | HTTP | WebSocket |
|---|---|---|
| Server thật (VPS) | `https://45-128-222-24.sslip.io` | `wss://45-128-222-24.sslip.io/live` |
| Chạy local (`npm start` trong `src/backend`) | `http://<IP máy chạy BE>:3000` | `ws://<IP máy chạy BE>:3000/live` |

- Để địa chỉ ở **một chỗ** trong app (ví dụ `BuildConfig.API_BASE` hoặc một hằng số). WebSocket base = API base, đổi `http` thành `ws`. Giống `src/web/config.js`.
- Máy ảo Android gọi máy tính chạy BE qua `10.0.2.2`, không phải `localhost`.
- Gọi `http://` (không phải https) khi chạy local thì cần bật cleartext trong `network_security_config.xml`. Server thật dùng https nên không cần.
- Thêm quyền `android.permission.INTERNET` vào `AndroidManifest.xml`.

## 3. Thư viện gợi ý

Chỉ cần OkHttp (có sẵn WebSocket) và một thư viện JSON. Không cần Retrofit.

```kotlin
implementation("com.squareup.okhttp3:okhttp:4.12.0")
implementation("org.jetbrains.kotlinx:kotlinx-serialization-json:1.7.3") // hoặc Moshi/Gson, dùng cái app đã có
```

Nếu app đã dùng Retrofit hoặc Ktor thì dùng tiếp, không thêm thư viện mới.

## 4. Dữ liệu bản đồ: `GET /api/floors`

Gọi một lần khi mở app. Thay cho file JSON bản đồ đang nhúng trong app (nếu có).

```json
{
  "hospital": { "name": "Bệnh viện Hoàn Mỹ Thủ Đức", "name_en": "Hoan My Thu Duc Hospital" },
  "floors": [
    { "id": "tang-1", "level": 1, "name": "Tầng 1", "name_en": "Floor 1", "data": null },
    { "id": "tang-2", "level": 2, "name": "Tầng 2", "name_en": "Floor 2",
      "data": { "width": 1795, "height": 734, "rooms": [ ... ], "labels": [...], "walkways": [...] } }
  ]
}
```

- `data = null`: tầng có trong tòa nhà nhưng chưa có bản đồ. Vẫn hiện tên tầng, không vẽ, không cho chọn phòng.
- Tọa độ mọi thứ là **pixel trên ảnh sơ đồ** của tầng đó. Gốc (0,0) ở góc trên trái, `x` sang phải, `y` xuống dưới. Khung là `width` x `height`.
- Mỗi phòng trong `rooms`:
  ```json
  { "id": 48, "name": "QUẦY ĐĂNG KÝ KHÁM", "name_en": "RECEPTION", "color": "#e8c3cf",
    "text_color": "#222222", "polygon": [[1570,296],[1670,296],[1670,325],[1570,325]] }
  ```
  - **Mã phòng = vị trí của phòng trong mảng `rooms`** (index). Dùng index này khi gọi API.
  - Phòng có `link` và `kind` (`"elevator"` hoặc `"stair"`) là ô thang. Cùng `link` ở các tầng = cùng một thang.
  - Phòng có `name` rỗng hoặc chỉ là số thì không hiện trong ô tìm kiếm (web đang lọc như vậy).
- Tỉ lệ thật: tạm tính `1 px ≈ 0.08 m`. Số này trả về trong `assumptions` của `/api/route`. App dùng số đó, không tự đặt số riêng.

## 5. Tìm đường: `GET /api/route`

**Chuyển sang dùng API này thay cho thuật toán tìm đường trong app.** Lý do: web và app phải ra cùng một đường, CRM mới khớp với cái bệnh nhân đang thấy. Code tìm đường cũ trong app có thể giữ lại làm dự phòng khi mất mạng, nhưng không bắt buộc.

```
GET /api/route?from=<điểm>&to=<điểm>&pref=any|elevator|stair
```

Một **điểm** có 2 dạng:

| Dạng | Ví dụ | Khi nào |
|---|---|---|
| `<mã tầng>:<mã phòng>` | `tang-2:48` | Người dùng chọn một phòng |
| `<mã tầng>@<x>,<y>` | `tang-2@700,260` | Người dùng ghim một chỗ trên sơ đồ, hoặc vị trí hiện tại của người dùng |

Nhớ URL-encode tham số (`HttpUrl.Builder().addQueryParameter(...)` làm sẵn).

Kết quả thành công:

```json
{
  "from": { "floor": "tang-2", "id": 48 },
  "to":   { "floor": "tang-3", "id": 4 },
  "pref": "any",
  "meters": 85,
  "minutes": 2,
  "segments": [
    { "floor": "tang-2", "meters": 40, "pts": [[1620.0, 310.5], [1500.0, 310.5], ...] },
    { "floor": "tang-3", "meters": 45, "pts": [[...], ...] }
  ],
  "transfer": { "link": "TM1", "kind": "elevator",
                "a": { "floor": "tang-2", "id": 12 }, "b": { "floor": "tang-3", "id": 9 } },
  "assumptions": { "metersPerPx": 0.08, "walkSpeedMps": 1.1, "floorChangeSec": 40 },
  "computeMs": 12
}
```

- `segments`: 1 đoạn nếu cùng tầng, 2 đoạn nếu khác tầng. `pts` là đường gấp khúc, pixel trên sơ đồ tầng đó. Vẽ thẳng các điểm này.
- `transfer`: `null` nếu cùng tầng. Khác tầng thì cho biết đi thang nào (`kind`), ô thang ở tầng đi (`a`) và tầng đến (`b`).
- Chia bước chỉ đường giống web (`buildSteps` trong `src/web/app.js`): cùng tầng thì 1 bước, khác tầng thì 3 bước (đi tới thang, đổi tầng, đi tới đích).

Lỗi:

| Trả về | Ý nghĩa | App làm gì |
|---|---|---|
| HTTP 400 `{"error":"bad-request", ...}` | Sai dạng `from`/`to`, phòng không tồn tại, điểm nằm ngoài sơ đồ | Lỗi code, log ra |
| HTTP 200 `{"error":"no-path"}` | Không có đường đi | Báo "Không tìm được đường" |
| HTTP 200 `{"error":"no-shaft"}` | Khác tầng nhưng không có thang nối (hoặc không có loại thang đã chọn) | Báo, gợi ý đổi `pref` sang `any` |
| Lỗi mạng | | Báo mất kết nối, cho thử lại |

**Luôn kiểm tra field `error` trước**, vì `no-path` và `no-shaft` trả về HTTP 200.

### Khi người dùng đi lệch đường

App đang tự cập nhật vị trí khi người dùng di chuyển. Nếu vị trí lệch khỏi đường quá xa (ví dụ hơn 5 m, tức khoảng 60 px), gọi lại `/api/route` với `from = <tầng>@<x>,<y>` là vị trí hiện tại. Không gọi lại mỗi lần vị trí đổi. Chỉ gọi khi lệch, và chờ ít nhất vài giây giữa hai lần gọi.

## 6. Realtime với CRM: WebSocket `/live`

Cái này để bác sĩ (trang `crm.html`) thấy bệnh nhân đang ở đâu và nhận yêu cầu "Tôi bị lạc".

### Kết nối

```
wss://45-128-222-24.sslip.io/live?role=patient&id=<mã phiên>
```

- `id`: chuỗi ngẫu nhiên app tự tạo (ví dụ 8 ký tự), **lưu vào SharedPreferences hoặc DataStore**, dùng lại khi mở lại app. Server nhận ra phiên cũ nhờ `id` này, kể cả yêu cầu hỗ trợ đang mở.
- Nối khi người dùng chọn điểm đầu tiên (giống web). Không cần nối ngay lúc mở app.
- Mất kết nối thì **tự nối lại sau 2 giây**. Server giữ yêu cầu hỗ trợ đang mở nên nối lại không mất gì.
- Tin nhắn tối đa 4 KB. Mọi tin là JSON.

### App gửi `state`

Gửi mỗi khi một trong các thứ sau đổi: điểm đi, điểm đến, bước chỉ đường, vị trí người dùng.

```json
{
  "type": "state",
  "from": { "floor": "tang-2", "id": 48 },
  "to":   { "floor": "tang-3", "id": 4 },
  "at":   { "floor": "tang-2", "id": 31 },
  "pos":  { "floor": "tang-2", "x": 700, "y": 260 },
  "heading": 90,
  "nav": true,
  "step": 0,
  "steps": 3,
  "title": "Đi tới thang máy TM1"
}
```

| Field | Ý nghĩa |
|---|---|
| `from`, `to`, `at` | Luôn là **phòng** `{floor, id}`. Người dùng ghim một chỗ trên sơ đồ thì gửi phòng gần chỗ đó nhất (xem `nearestRoom` trong `src/web/app.js`: phòng có tên, gần mép đa giác nhất). Chưa có thì gửi `null` |
| `at` | Phòng gần vị trí hiện tại của người dùng nhất. CRM dùng để ghi "Đang ở gần ..." |
| `pos` | **Vị trí hiện tại app đang vẽ cho người dùng**, pixel trên sơ đồ. CRM chấm đúng điểm này. App Kotlin tính vị trí từ cảm biến khi người dùng di chuyển (mục 7), nên gửi vị trí đó (web chỉ gửi được điểm xuất phát hoặc ô thang) |
| `heading` | Hướng người dùng đang đi, độ, **trên sơ đồ** (không phải độ la bàn): 0 = lên trên sơ đồ, 90 = sang phải, theo chiều kim đồng hồ. Server tự đưa về 0 đến 360. Không có thì gửi `null`. Cách đổi từ la bàn xem mục 7 |
| `nav` | `true` khi đang trong chế độ chỉ đường từng bước |
| `step`, `steps` | Bước hiện tại (đếm từ 0) và tổng số bước |
| `title` | Chữ của bước hiện tại, ví dụ "Đi tới thang máy". Tối đa 200 ký tự |

Giới hạn tần suất gửi khi người dùng đang đi:

- Chỉ gửi khi nội dung khác lần gửi trước (web so sánh chuỗi JSON).
- Vị trí và hướng đổi liên tục. Gửi **mỗi bước chân** (khi cảm biến đếm thêm một bước), hoặc khi hướng quay hơn 30 độ, nhưng **tối đa 2 lần mỗi giây**. Đứng yên thì không gửi. Đổi điểm đi, điểm đến, bước chỉ đường thì gửi ngay.
- Làm tròn `x`, `y` về số nguyên và `heading` về độ nguyên trước khi so sánh, để rung tay nhỏ không sinh tin mới.

### App gửi `help`

```json
{ "type": "help" }
```

Khi bấm "Tôi bị lạc". Gửi `state` mới nhất ngay trước đó để bác sĩ thấy đúng chỗ. Nếu lúc bấm chưa nối được thì nhớ lại, nối xong gửi.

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

Server gửi tin này ngay khi nối và mỗi khi trạng thái đổi. Bỏ qua mọi tin có `type` khác.

Lưu ý: lúc vừa bấm "Tôi bị lạc" mà server gửi `null` (tin chào khi vừa nối lại) thì đừng xóa trạng thái "đang gửi" trên màn hình. Web xử lý như vậy ở `liveConnect` trong `src/web/app.js`.

### Phác thảo code Kotlin

```kotlin
// Patient side of the /live channel. Reconnects on drop; the server keeps open help requests.
class LiveClient(
    private val wsBase: String,          // e.g. "wss://45-128-222-24.sslip.io"
    private val sessionId: String,       // random, persisted in SharedPreferences
    private val onHelpStatus: (String?) -> Unit
) {
    private val client = OkHttpClient()
    private var ws: WebSocket? = null
    private var lastSent = ""
    private var pendingHelp = false

    fun connect() {
        val req = Request.Builder().url("$wsBase/live?role=patient&id=$sessionId").build()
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
                onHelpStatus(status) // switch to the main thread before touching the UI
            }
            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) = retry()
            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) = retry()
        })
    }

    private fun retry() {
        ws = null
        Handler(Looper.getMainLooper()).postDelayed({ connect() }, 2000)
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

Đây chỉ là phác thảo. Theo kiến trúc app đang có (ViewModel, coroutine, Flow...) mà đặt cho hợp. Gọi `onHelpStatus` và cập nhật UI trên main thread.

## 7. Vị trí realtime từ cảm biến điện thoại

### Vì sao

GPS trong nhà sai từ 13 đến 262 m (đã thử thực tế), và không biết đang ở tầng nào. Phạm vi một tầng bệnh viện chỉ vài chục mét, nên GPS vô dụng. App dùng cách **PDR** (Pedestrian Dead Reckoning, suy vị trí từ bước chân): biết điểm xuất phát, đếm bước bằng cảm biến, lấy hướng bằng la bàn, cộng dồn ra vị trí hiện tại. Bác sĩ trên CRM cần thấy vị trí này realtime, để khi bệnh nhân bấm "Tôi bị lạc" thì biết đúng chỗ tìm.

### Ai làm gì

| Phía | Việc |
|---|---|
| App | Đọc cảm biến, đếm bước, tính hướng, cộng dồn ra `pos` và `heading` theo pixel sơ đồ. Gửi lên qua tin `state` |
| Backend | Không tính gì. Chỉ nhận `pos`, `heading` rồi chuyển tiếp cho CRM. Không lưu lịch sử, mất khi khởi động lại |
| CRM | Chấm bệnh nhân ở `pos` |

Toàn bộ PDR chạy trên điện thoại. Lý do: phản hồi tức thì trên màn hình người dùng, mất mạng vẫn dẫn đường được, server không phải nhận luồng cảm biến thô (hàng chục mẫu mỗi giây). Không gửi dữ liệu cảm biến thô lên BE.

### Cách tính trên app

1. **Điểm xuất phát:** đầu đoạn đường đầu tiên, `segments[0].pts[0]` của `/api/route`. Đây là chỗ người dùng ghim hoặc mép phòng xuất phát.
2. **Mỗi bước chân** (cảm biến `TYPE_STEP_DETECTOR`, hoặc tự đếm từ gia tốc kế): đi thêm một đoạn `stepLengthM / metersPerPx` pixel theo hướng `heading`.
   ```kotlin
   // heading in plan degrees: 0 = up, 90 = right. Plan y grows downward.
   val px = stepLengthM / metersPerPx
   x += px * sin(Math.toRadians(heading))
   y -= px * cos(Math.toRadians(heading))
   ```
   `metersPerPx` lấy từ `assumptions` của `/api/route`.
3. **Đổi độ la bàn sang độ trên sơ đồ:** `heading = (compassDeg - northDeg + 360) % 360`. `northDeg` là hướng la bàn ứng với "lên trên" của sơ đồ tầng đó. JSON tầng **chưa có** số này (`north_deg` trong `_context/04_pipeline/io_spec.md` mới là đề xuất). Trong lúc chờ, tự hiệu chỉnh: khi người dùng bắt đầu đi theo đoạn đầu của đường, lấy độ la bàn trung bình vài bước đầu so với hướng đoạn đó trên sơ đồ, hiệu số chính là `northDeg`. Lưu lại theo từng tầng.
4. **Làm tròn hướng theo hành lang:** hành lang bệnh viện phần lớn vuông góc. Làm tròn `heading` về 4 hướng chính (0, 90, 180, 270) của sơ đồ khi lệch dưới khoảng 20 độ. Lần thử thực tế: sai số khép vòng giảm từ 10,8 m còn 4,1 m.
5. **Bám đường:** đang dẫn đường thì kéo `pos` về điểm gần nhất trên `pts` của đoạn hiện tại, nếu cách đường dưới khoảng 3 m. Xa hơn thì coi là đi lệch, gọi lại `/api/route` (mục 5).
6. **Chốt lại vị trí ở mốc:** khi người dùng tới thang hoặc bấm sang bước tiếp theo, đặt `pos` đúng vào mốc đó (giữa ô thang, hoặc đầu đoạn tiếp theo). Sai số cộng dồn được xóa ở đây. Đổi tầng thì đổi `pos.floor` sang tầng mới, vị trí là đầu `segments[1]`.
7. **Chiều dài bước khác nhau mỗi người:** mặc định khoảng 0,65 m. Mỗi lần chốt ở mốc, app biết quãng đường thật (độ dài đoạn trên sơ đồ) và số bước đã đếm, từ đó chỉnh lại `stepLengthM` cho người này. Lưu vào SharedPreferences.

`at` (phòng gần nhất) tính lại từ `pos` mỗi lần gửi, cùng cách `nearestRoom`.

### Giới hạn cần nói rõ khi demo

- Giả định người dùng cầm điện thoại trên tay, nhìn màn hình. Để trong túi thì hướng sai.
- La bàn bị nhiễu gần thang máy, tủ kim loại. Bước 4 và bước 6 giảm ảnh hưởng, không xóa hết.
- Cảm biến chỉ chạy khi app mở. Không làm theo dõi nền.

## 8. Thứ tự làm gợi ý

1. Thêm `API_BASE` và quyền INTERNET. Gọi `/api/floors`, vẽ bản đồ từ dữ liệu này.
2. Thay tìm đường trong app bằng `/api/route`. Vẽ `segments`, chia bước từ `transfer`.
3. Nối PDR đang có vào theo mục 7: điểm xuất phát từ route, bám đường, chốt ở mốc. Lệch đường thì gọi lại `/api/route` từ vị trí hiện tại.
4. Thêm `LiveClient`, gửi `state` kèm `pos` và `heading` thật sau mỗi bước.
5. Thêm nút "Tôi bị lạc" và hiện trạng thái `help`.

## 9. Kiểm tra

- Chạy BE local: `cd src/backend && npm install && npm start`.
- Thử API bằng trình duyệt: `http://localhost:3000/api/floors`, `http://localhost:3000/api/route?from=tang-2:48&to=tang-3:4`.
- Mở CRM bác sĩ: chạy web (`src/web`, sửa `config.js` trỏ về BE local) rồi mở `crm.html`, hoặc dùng https://45-128-222-24.sslip.io/crm.html khi app nối server thật.
- Mở app, chọn điểm đi, điểm đến, bắt đầu đi. Trên CRM phải thấy bệnh nhân, chấm di chuyển theo `pos` sau mỗi vài bước. Đi một vòng hành lang rồi về chỗ cũ: chấm trên CRM phải về gần điểm đầu.
- Bấm "Tôi bị lạc" trên app. CRM bấm "Tôi đang tới", app phải đổi sang "Nhân viên đang tới". CRM bấm "Đã xử lý xong", app đổi sang "Đã xử lý xong".
- Tắt mạng rồi bật lại khi đang có yêu cầu mở. App phải tự nối lại, CRM vẫn giữ yêu cầu.
- Mở web và app cùng lúc, cùng điểm đi và điểm đến. Đường vẽ ra phải giống nhau.

## 10. Không làm

- Không sửa backend từ repo Android. Cần đổi API thì báo người giữ `src/backend`, sửa ở đây, để web không bị vỡ.
- Không tự tính lại số mét, số phút. Dùng `meters`, `minutes`, `assumptions` từ server.
- Không đưa địa chỉ IP thật hay khóa nào khác vào code ngoài `API_BASE`.
