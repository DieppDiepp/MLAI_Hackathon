# Lối Khám backend

Server dùng chung cho mọi client: web (`src/web/`) và app Android (repo khác). Gồm dữ liệu tầng, API tìm đường và kênh realtime cho nút "Tôi bị lạc". Không có giao diện.

```bash
npm install
npm start      # http://localhost:3000, đổi cổng bằng biến PORT
npm test       # live.test.js: luồng bệnh nhân và bác sĩ. routing.test.js: đường đi từ điểm ghim. ronin.test.js: xoay khung, chia đoạn, chạy model thật
```

| File | Nội dung |
|---|---|
| `server.js` | Server Express: 2 API bên dưới, bật CORS cho mọi nguồn, gắn WebSocket `/live` và `/api/ronin` |
| `routing.js` | Thuật toán tìm đường A* trên lưới, đi khác tầng qua thang máy hoặc thang bộ |
| `live.js` | Kênh realtime giữa bệnh nhân và bác sĩ. Trạng thái giữ trong bộ nhớ, mất khi khởi động lại |
| `scale.js` | Tỉ lệ mét từng tầng, theo 2 trục (`pxPerM = [sx, sy]`): lấy `scale.px_per_m` của file tầng, không có thì lấy kích thước tòa nhà đo trên Google Maps (80 x 50 m). Dùng tính số mét của đường đi, gửi cho app trong `assumptions.pxPerM` |
| `data/` | JSON bản đồ từng tầng (`tang-<số>.json`, tầng hầm là `tang-b<số>.json`; hiện có B1, 1 đến 5, 7, 8, không có tầng 6 vì là văn phòng nội bộ), đã ghép chung hệ tọa độ, lấy tầng 2 làm chuẩn. `server.js` tự nạp mọi file `tang-<số>.json` và `tang-b<số>.json` trong thư mục này, thêm tầng không cần sửa code. Tầng hầm B<số> có `level` âm (B1 là -1). Mỗi tầng có thêm khóa `short` ("B1", "4") là tên ngắn để hiện trên nút tầng. Nguồn: các lượt `claude -p` ở `generate_map_pipeline/runs/hoanmy_thuduc/tang-*_claude/`, có thêm khóa `you_are_here` (vị trí bảng "Bạn ở đây"). Ghép và chép bằng `generate_map_pipeline/tools/sync_backend.py`. Thứ tự phòng đổi theo từng lần chạy, nên kiểm tra lại các số phòng ghi cứng (`DEFAULT_FROM`, `DEFAULT_TO` trong `src/web/app.js`, test) |
| `ronin.js` | Chế độ định vị RoNIN: nhận mẫu cảm biến thô qua WebSocket `/api/ronin`, chạy mạng RoNIN, trả vận tốc đi bộ. Xem mục dưới |
| `models/ronin_resnet.onnx` | Mạng RoNIN ResNet (18,5 MB), xuất từ checkpoint của tác giả bằng `experiments/denoise/ronin/export_onnx.py`. Giấy phép SFU: chỉ nghiên cứu phi thương mại |
| `positioning.js` | Hằng số định vị dùng chung cho web và app Android, trả trong `/api/floors`. Hằng số của bệnh viện (hướng bắc 300°) nằm ở đây. Hằng số thuật toán lấy từ `src/web/pdr.js`, nơi duy nhất ghi chúng |
| `rooms.js` | Đổi tên phòng từ CRM, lưu ở `data/overrides.json` |
| `llm.js` | Gọi model OpenAI cho trợ lý: `askJson` (trả JSON theo schema) và `searchJson` (như trên, nhưng model được tìm web bằng công cụ `web_search` của OpenAI, trả về từng lượt tìm qua stream). Đổi nhà cung cấp model chỉ sửa file này |
| `tts.js` | `POST /api/tts`: đọc to câu trả lời của trợ lý bằng giọng nữ của OpenAI. Giọng chính treo thì đổi sang giọng dự phòng |
| `slip.js` | Đọc ảnh phiếu chỉ định dịch vụ (`POST /api/chat` có `images`) và xếp lộ trình: model đọc các nhóm nơi làm, dịch vụ, dấu "Đã thu tiền", phòng trên bản đồ; server kiểm tra mã phòng, đổi sang phòng cùng loại vắng nhất trong cùng khu, thêm quầy thu ngân nếu phiếu chưa thu tiền |
| `visit.js` | Tính thứ tự đi: hàng chờ giả lập (ổn định trong 10 phút), thử mọi thứ tự, chọn cách có đủ kết quả sớm nhất. Hàm thuần, test ở `visit.test.js` |
| `data/queue_sim.json` | Số liệu hàng chờ **giả lập** theo loại phòng (lấy mẫu, siêu âm, X-quang, CT/MRI, nội soi, điện tim, thu ngân): số người chờ, phút mỗi người, phút khám, phút có kết quả. Toàn bộ là giả định, chưa nối hệ thống xếp hàng của bệnh viện |
| `data/info/` | Chữ chép từ bảng thông tin dán tường của bệnh viện, mỗi bảng một file md, đầu file ghi `title`, nguồn, ngày chép. Hoàn Mỹ chỉ có 2 bảng: nội quy bệnh viện, quyền và nghĩa vụ người bệnh. `server.js` nạp mọi file md ở đây lúc khởi động, thêm bảng không cần sửa code |
| `ANDROID_INTEGRATION.md` | Hướng dẫn app Android (Kotlin) nối vào backend này, đưa cho agent bên repo app |

## HTTP API

- `GET /api/floors`: tên bệnh viện, hằng số định vị (`positioning`), danh sách tầng kèm toàn bộ dữ liệu bản đồ. `positioning` lấy từ `positioning.js`: hướng bắc của sơ đồ, hệ số bước ban đầu, ngưỡng tìm đường lại, tham số chế độ RoNIN, và mọi hằng số thuật toán PDR (`pdr`, lấy nguyên `PDR.DEFAULTS` trong `src/web/pdr.js`). Web và app Android cùng đọc từ đây, đổi một chỗ là cả hai theo.
- `GET /api/route?from=tang-2:40&to=tang-3:1&pref=any`: tìm đường. `from`, `to` là một phòng, dạng `<mã tầng>:<số thứ tự phòng>`, hoặc một điểm bất kỳ trên sơ đồ, dạng `<mã tầng>@<x>,<y>` (tọa độ pixel trên sơ đồ, ví dụ `tang-2@700,260`). Với điểm, đường đi bắt đầu hoặc kết thúc đúng tại điểm đó. `pref` là `any`, `elevator` hoặc `stair`.
- `PUT /api/rooms/<mã tầng>/<số thứ tự phòng>/name`, body `{"name":"Phòng siêu âm","name_en":"Ultrasound"}`: đổi tên phòng (dùng khi bệnh viện đổi tên hoặc đổi chức năng phòng). `name` bắt buộc, `name_en` bỏ trống thì phòng không có tên tiếng Anh. Mỗi tên tối đa 120 ký tự. Trả về `{"room": ...}` là phòng sau khi sửa. Lỗi: 400 `name-required`, 404 `not-found`. Không cần đăng nhập (bản demo, xem D39).
- `POST /api/chat`: trợ lý hỏi đường và hỏi thông tin bệnh viện, gọi OpenAI (`chat.js`, phần gọi model ở `llm.js`, Responses API qua REST, không dùng SDK). Body `{"messages":[{"role":"user"|"model","text":"..."}],"from":{"floor":"tang-2","id":40},"lang":"vi"|"en","stream":true}`, `messages` là 10 câu gần nhất, câu cuối là của người dùng, `stream` tùy chọn.
  - Luồng: (1) model phân loại câu hỏi: `route` (hỏi đường), `info` (giờ khám, nội quy, bảo hiểm...), `help` (bị lạc), `other`. Cùng lúc, câu trả lời hỏi đường được gọi song song để đỡ khoảng 1,5 giây. (2) Không phải `info`: dùng câu trả lời hỏi đường (model thấy danh mục khoảng 365 phòng có tên). Là `info`: gọi lại model, prompt có thêm các bảng trong `data/info/`, model được tìm web (`web_search`, ưu tiên hoanmy.com). Bảng thắng web khi mâu thuẫn. Phân loại lỗi thì coi như hỏi đường.
  - Trả về `{"reply":"...","action":A,"sources":[...]}`. `A` là `{"type":"route","to":{"floor","id"}}` (app vẽ đường tới phòng đó), `{"type":"help"}` (app gửi yêu cầu "Tôi bị lạc") hoặc `null`. `sources` là nguồn câu trả lời: `{"type":"board","title"}` (bảng tại bệnh viện, server chỉ nhận tên bảng có thật) hoặc `{"type":"web","title","url","domain"}` (trang model trích dẫn; model không trích dẫn thì là các trang đã tìm qua). Câu trả lời bỏ markdown và link, vì app tự hiện nguồn.
  - Có `"stream":true`: trả server-sent events (`text/event-stream`). Trong lúc chạy là các sự kiện `step` `{"id","state":"run"|"done","title",...}`: `classify` (kèm `intent`), `rooms`, `boards` (kèm `detail` là tên các bảng), `web-1`, `web-2`... (kèm `sites`: `[{"url","domain"}]`), `nearest`. Cùng `id` thì bước `run` được thay bằng `done`. Cuối cùng là một sự kiện `answer` (JSON như trên) hoặc `error` `{"error":"model-failed"}`. Đây là dòng "các bước" web hiện trên câu trả lời, không phải suy nghĩ của model: server tự gửi khi bắt đầu và xong mỗi bước. App Android không gửi `stream` thì vẫn nhận JSON như cũ.
  - Server chỉ nhận mã phòng có thật và có tên. Câu hỏi kiểu "nhà vệ sinh gần nhất": server chọn phòng cùng tên có đường đi ngắn nhất. Cần `OPENAI_API_KEY` trong `src/backend/.env` (không commit, mẫu ở `.env.example`). Model đổi bằng `OPENAI_MODEL` (mặc định `gpt-6-luna`, model nhỏ và nhanh nhất của OpenAI), mức suy luận bằng `OPENAI_REASONING` (mặc định `none`). Gửi `store: false` để OpenAI không lưu câu hỏi. Thời gian đo ở máy local ngày 2026-10-12: hỏi đường 3 đến 4 giây, hỏi thông tin có trong bảng khoảng 6 giây, có tìm web 7 đến 10 giây.
  - Lỗi trước khi stream (JSON): 400 `bad-request`, 429 `rate-limited` (quá 12 câu một phút mỗi IP), 503 `no-key`. Lỗi model: 502 `model-failed`, hoặc sự kiện `error` khi đang stream. Kiểm tra: `npm test` (`chat.test.js`, thay OpenAI bằng fetch giả, khóa hợp đồng request, response, mã lỗi và thứ tự sự kiện stream).
  - Ảnh phiếu chỉ định: thêm `"images":["data:image/jpeg;base64,..."]` (tối đa 4 ảnh, mỗi ảnh tối đa khoảng 2 MB, chỉ jpeg, png, webp; web đã thu nhỏ còn khoảng 150 kB). Có ảnh thì bỏ bước phân loại, `slip.js` đọc phiếu. Các bước stream: `slip`, `rooms`, `queue`, `order`. `action` là `{"type":"plan","simulated":true,"back":"Phòng khám 106","readyAt":<ms>,"stops":[{"to":{"floor","id"},"place","services":[...],"kind","label","waiting","walkMin","waitMin","doneAt","resultAt"}]}` theo thứ tự nên đi. Ảnh không lưu ở server, gọi OpenAI với `store: false`, prompt cấm model trả về họ tên, ngày sinh, địa chỉ, điện thoại, chẩn đoán. Ảnh sai định dạng: 400 `bad-image`. Kiểm tra: `slip.test.js`, `visit.test.js` (phiếu tự tạo, không dùng phiếu thật).
- `POST /api/tts`: đọc to câu trả lời của trợ lý (`tts.js`). Body `{"text":"...","lang":"vi"|"en"}`, chữ tối đa 600 ký tự. Trả về `audio/mpeg` (mp3), gửi dần khi OpenAI trả về. Giọng nữ: chính là `gpt-4o-mini-tts` giọng `marin` (kèm hướng dẫn "giọng lễ tân, chậm vừa cho người lớn tuổi"). Đo ngày 2026-10-12: khoảng 1 trong 3 lần gọi model này treo 20 đến 60 giây, nên sau 4 giây chưa có âm thanh thì bỏ và gọi `tts-1` giọng `nova` (cũng là giọng nữ, ổn định khoảng 2,5 giây). Thường mất khoảng 1,5 giây, chậm nhất khoảng 7 giây. Đổi giọng chính bằng `OPENAI_TTS_MODEL`, `OPENAI_TTS_VOICE`. Lỗi: 400 `bad-request`, 429 `rate-limited` (quá 30 lần một phút mỗi IP), 502 `tts-failed`, 503 `no-key`. Kiểm tra: `npm test` (`tts.test.js`, fetch giả, có trường hợp giọng chính treo).
- `DELETE /api/rooms/<mã tầng>/<số thứ tự phòng>/name`: trả phòng về tên gốc trong file tầng.

Tên đã sửa không ghi vào `data/tang-*.json`, vì pipeline (`sync_backend.py`) ghi đè các file này và mỗi lần deploy chạy `git reset --hard`. Tên đã sửa nằm ở `data/overrides.json` (không commit, chỉ có trên server, deploy không xóa). Server ghép file này lên dữ liệu tầng lúc khởi động. Mỗi tên đã sửa nhớ tên gốc lúc sửa (`was`). Nếu pipeline sinh lại tầng làm số thứ tự phòng đổi, tên gốc không còn khớp thì server bỏ qua tên đã sửa đó và ghi cảnh báo vào log, không gán nhầm sang phòng khác. Code: `rooms.js`, test: `rooms.test.js`.

## WebSocket `/live`

Mọi tin nhắn là JSON. Một "điểm" (target) có dạng `{"floor": "tang-2", "id": 40}`, luôn là một phòng. Người dùng ghim một chỗ trên hành lang thì client gửi phòng gần chỗ đó nhất.

### Bệnh nhân: `ws://<host>/live?role=patient&id=<mã phiên>`

`id` là chuỗi ngẫu nhiên do client tự tạo, giữ nguyên khi mở lại app để nối lại đúng phiên. Nối khi người dùng chọn điểm đầu tiên.

Client gửi:

| Tin nhắn | Khi nào |
|---|---|
| `{"type":"state","ticket":str,"from":T,"to":T,"at":T,"pos":S,"heading":num,"nav":bool,"step":int,"steps":int,"title":str}` | Mỗi khi đổi điểm đi, điểm đến hoặc bước chỉ đường. `at` là mốc gần nhất người dùng đã qua. `pos` là đúng điểm app đang vẽ cho người dùng, dạng `{"floor":"tang-2","x":700,"y":260}` (pixel trên sơ đồ): lúc ở điểm đi là chỗ bắt đầu đường đi (chỗ ghim, hoặc mép phòng xuất phát), khi đã sang bước thang là giữa ô thang. CRM chấm đúng `pos`. Client không gửi `pos` (gửi `null`) thì CRM chấm ở giữa phòng `at`. `title` là chữ của bước hiện tại. `ticket` là số thứ tự khám người dùng tự nhập (chỉ giữ chữ số, tối đa 6), `""` nếu chưa nhập. CRM hiện "STT <ticket>" thay cho mã ngẫu nhiên. `heading` là hướng đi tính từ cảm biến điện thoại, độ trên sơ đồ (0 = lên trên, 90 = sang phải), `null` nếu không có. Server đưa về 0 đến 360. App Android gửi `pos`, `heading` sau mỗi bước chân, xem `ANDROID_INTEGRATION.md` |
| `{"type":"help"}` | Bấm "Tôi bị lạc". Bỏ qua nếu đã có yêu cầu đang mở |

Server gửi: `{"type":"help","status":S}`. `S` là `null` (không có yêu cầu), `"open"` (đã nhận yêu cầu), `"coming"` (bác sĩ đang tới) hoặc `"done"` (đã xử lý xong). Gửi ngay khi nối và mỗi khi trạng thái đổi.

### Bác sĩ: `ws://<host>/live?role=doctor`

Server gửi:

| Tin nhắn | Ý nghĩa |
|---|---|
| `{"type":"snapshot","patients":[P]}` | Ngay khi nối: mọi bệnh nhân hiện có |
| `{"type":"patient","patient":P}` | Một bệnh nhân mới hoặc vừa đổi trạng thái |
| `{"type":"gone","id":str}` | Bệnh nhân rời đi |

`P` có dạng `{"id","state","help","online","updatedAt"}`. `state` giống tin `state` ở trên. `online` là `false` khi bệnh nhân mất kết nối mà còn yêu cầu hỗ trợ đang mở.

Client gửi: `{"type":"ack","id":str}` (bấm "Tôi đang tới") và `{"type":"done","id":str}` (bấm "Đã xử lý xong").

Không có đăng nhập: ai biết địa chỉ đều nối được với vai bác sĩ. Chỉ dùng cho demo.

## WebSocket `/api/ronin`

Chế độ định vị thứ 2 của web (nút "Baseline / RoNIN" trên bản đồ). Baseline là cách cũ trong `src/web/pdr.js`: đếm bước, hướng từ gyro và la bàn. RoNIN (Herath và cộng sự, ICRA 2020) là mạng nơ-ron đoán vận tốc đi bộ từ gyro và gia tốc. Thí nghiệm E6 trong `experiments/denoise/` đo được: sai hướng 1,2° so với 7,9°, sai quãng 14% so với 55%.

Client gửi khoảng 4 lần mỗi giây: `{"type":"imu","s":[[t, ax, ay, az, ra, rb, rg, alpha, beta, gamma], ...]}`.

- `t`: giây, `e.timeStamp / 1000` của `devicemotion`.
- `ax ay az`: `accelerationIncludingGravity` (m/s²). Dấu ngược trên iOS thì server tự lật.
- `ra rb rg`: `rotationRate.alpha/beta/gamma` (độ/giây).
- `alpha beta gamma`: góc `deviceorientation` (độ, hướng tương đối).
- Tối đa 400 mẫu mỗi tin. Mẫu sai dạng bị bỏ.

Server trả mỗi 0,5 s: `{"type":"v","t":giây,"v":[x,y]}`, vận tốc (m/s) trong khung tương đối của `deviceorientation`. Client tự xoay khung về hướng bắc bằng la bàn 2 s đầu. Mỗi tin có tốc độ từ 0,2 m/s trở lên thành 1 bước giả dài `tốc độ x 0,5 s`.

- Cách tính giống E6 (`experiments/denoise/ronin/run.py`): xoay gyro và gia tốc về khung thẳng đứng, nội suy 200 Hz, cửa sổ 200 mẫu, mỗi 10 mẫu một cửa sổ, lấy trung bình mỗi 0,5 s. Đã so trên 1 lượt đi thật: lệch trung vị 0,013 m/s so với bản Python, qua đường đi của web ra đúng 211 bước, 108,26 m như Python.
- Đường nằm dưới `/api/` vì Caddy trên VPS chỉ chuyển `/api/*` và `/live` sang Node. Đường khác Caddy tự trả 404, kể cả WebSocket. Thêm WebSocket mới thì đặt dưới `/api/`, hoặc sửa cấu hình Caddy trên VPS.
- Trễ khoảng 1,5 s: mỗi cửa sổ nhìn trước 1 s dữ liệu.
- Ngắt quá 0,5 s (ẩn trang) thì server bắt đầu lại luồng.
- Chưa thử trên điện thoại thật. Trình duyệt thường cho 60 Hz, model học ở 200 Hz, thí nghiệm dùng phyphox 100 Hz.
- Không bỏ sai lệch gyro như E6 (E6 lấy từ lúc đứng yên đầu lượt). Gyro điện thoại đã được hệ điều hành hiệu chỉnh.

## Deploy lên VPS (CD)

Một file: `.github/workflows/ci-cd.yml`.

- Push hoặc mở pull request vào `main`: chạy `npm test` (CI).
- Code vào `main` (push hoặc merge pull request) và CI xanh: SSH vào VPS, kéo code mới, `npm ci`, tắt server cũ, chạy lại bằng `nohup`, gọi thử `/api/floors`. Log ở `~/loikham-backend.log` trên VPS.
- Chạy tay: tab Actions, chọn "CI/CD", bấm "Run workflow".

Cài một lần trên VPS: Node.js 20 trở lên, git, clone repo (repo private nên cần deploy key chỉ đọc, thêm ở repo > Settings > Deploy keys).

Secrets (repo > Settings > Secrets and variables > Actions). Không commit các giá trị này vào repo.

| Secret | Giá trị |
|---|---|
| `VPS_HOST` | IP của VPS |
| `VPS_USER` | User SSH |
| `VPS_SSH_KEY` | Nội dung khóa riêng SSH vào VPS |
| `VPS_APP_DIR` | Thư mục repo trên VPS, ví dụ `/home/ubuntu/MLAI_Hackathon` |
| `VPS_PORT` | Cổng SSH, bỏ trống thì dùng 22 |

Trên VPS, backend chạy ở cổng **3100** (cổng 3000 của VPS đã có dịch vụ khác). Đổi cổng: sửa 2 chỗ `3100` trong `.github/workflows/ci-cd.yml` và cổng trong Caddyfile.

HTTPS không cần domain: Caddy trên VPS, tên `45-128-222-24.sslip.io` (dịch vụ DNS miễn phí, tự trỏ về IP `45.128.222.24`). Caddy phục vụ cả web (`src/web`, file tĩnh đọc thẳng từ thư mục repo) lẫn backend (`/api/*`, `/live`), cùng một địa chỉ. CD kéo code mới là web cũng mới, không cần bước riêng. VPS đã có nginx giữ cổng 80, nên Caddy chỉ dùng cổng 443 và lấy chứng chỉ qua cổng 443. `/etc/caddy/Caddyfile`:

```
{
	http_port 8081
}

https://45-128-222-24.sslip.io {
	tls {
		issuer acme {
			disable_http_challenge
		}
	}
	@backend path /api/* /live
	reverse_proxy @backend localhost:3100
	root * /home/trieu/MLAI_Hackathon/src/web
	file_server
}
```

Caddy chạy bằng user `caddy`, cần quyền đi qua thư mục nhà: `chmod o+x /home/trieu /home/trieu/MLAI_Hackathon /home/trieu/MLAI_Hackathon/src`. Sau đó `sudo systemctl restart caddy`.

Địa chỉ: bệnh nhân https://45-128-222-24.sslip.io, bác sĩ https://45-128-222-24.sslip.io/crm.html.
