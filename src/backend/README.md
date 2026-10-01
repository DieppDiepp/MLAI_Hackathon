# Lối Khám backend

Server dùng chung cho mọi client: web (`src/web/`) và app Android (repo khác). Gồm dữ liệu tầng, API tìm đường và kênh realtime cho nút "Tôi bị lạc". Không có giao diện.

```bash
npm install
npm start      # http://localhost:3000, đổi cổng bằng biến PORT
npm test       # live.test.js: luồng bệnh nhân và bác sĩ. routing.test.js: đường đi từ điểm ghim
```

| File | Nội dung |
|---|---|
| `server.js` | Server Express: 2 API bên dưới, bật CORS cho mọi nguồn, gắn WebSocket `/live` |
| `routing.js` | Thuật toán tìm đường A* trên lưới, đi khác tầng qua thang máy hoặc thang bộ |
| `live.js` | Kênh realtime giữa bệnh nhân và bác sĩ. Trạng thái giữ trong bộ nhớ, mất khi khởi động lại |
| `data/` | JSON bản đồ tầng 2, tầng 3 |

## HTTP API

- `GET /api/floors`: tên bệnh viện, danh sách tầng kèm toàn bộ dữ liệu bản đồ.
- `GET /api/route?from=tang-2:48&to=tang-3:4&pref=any`: tìm đường. `from`, `to` là một phòng, dạng `<mã tầng>:<số thứ tự phòng>`, hoặc một điểm bất kỳ trên sơ đồ, dạng `<mã tầng>@<x>,<y>` (tọa độ pixel trên sơ đồ, ví dụ `tang-2@700,260`). Với điểm, đường đi bắt đầu hoặc kết thúc đúng tại điểm đó. `pref` là `any`, `elevator` hoặc `stair`.

## WebSocket `/live`

Mọi tin nhắn là JSON. Một "điểm" (target) có dạng `{"floor": "tang-2", "id": 48}`, luôn là một phòng. Người dùng ghim một chỗ trên hành lang thì client gửi phòng gần chỗ đó nhất.

### Bệnh nhân: `ws://<host>/live?role=patient&id=<mã phiên>`

`id` là chuỗi ngẫu nhiên do client tự tạo, giữ nguyên khi mở lại app để nối lại đúng phiên. Nối khi người dùng chọn điểm đầu tiên.

Client gửi:

| Tin nhắn | Khi nào |
|---|---|
| `{"type":"state","from":T,"to":T,"at":T,"pos":S,"nav":bool,"step":int,"steps":int,"title":str}` | Mỗi khi đổi điểm đi, điểm đến hoặc bước chỉ đường. `at` là mốc gần nhất người dùng đã qua. `pos` là đúng điểm app đang vẽ cho người dùng, dạng `{"floor":"tang-2","x":700,"y":260}` (pixel trên sơ đồ): lúc ở điểm đi là chỗ bắt đầu đường đi (chỗ ghim, hoặc mép phòng xuất phát), khi đã sang bước thang là giữa ô thang. CRM chấm đúng `pos`. Client không gửi `pos` (gửi `null`) thì CRM chấm ở giữa phòng `at`. `title` là chữ của bước hiện tại |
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
