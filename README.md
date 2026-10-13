# Lối Khám: bản đồ trong bệnh viện

Dẫn đường trong nhà cho người đi khám bệnh: tìm phòng, đường đi ngắn nhất qua nhiều tầng, chỉ đường theo mốc nhìn thấy được.
Dự thi hackathon Tasco "Xây dựng lớp ứng dụng cho bản đồ của người Việt".

## Thư mục

- `_context/`: bối cảnh dự án, quyết định, spec. Bắt đầu đọc từ `_context/README.md`.
- `generate_map_pipeline/`: pipeline sinh JSON bản đồ từ ảnh sơ đồ tầng và dữ liệu đi bộ.
- `data/`: dữ liệu thô, không commit. Cách tổ chức xem `data/README.md`.
- `src/backend/`: server Node.js Express dùng chung cho web và app Android: API tìm đường, WebSocket realtime.
- `src/web/`: web app bản đồ và trang CRM bác sĩ (HTML, CSS, JS thuần).

App Android nằm ở repo khác do SWE quản lý.

## Chạy thử

Cần cài [uv](https://docs.astral.sh/uv/). uv tự tải Python 3.13 và cài thư viện theo `pyproject.toml`.

```bash
uv sync
```

```bash
uv run generate_map_pipeline/tools/pdr_phyphox.py data/<thư mục export phyphox>
```

```bash
uv run pytest
```

## Chạy thử web

Tách 2 phần, chạy ở 2 cửa sổ. Cần Node.js 18 trở lên.

Backend (`src/backend/`): API tìm đường và kênh realtime, dùng chung cho web và app Android. Chi tiết API và giao thức WebSocket xem `src/backend/README.md`.

```bash
cd src/backend
npm install
npm start
```

Web (`src/web/`): file tĩnh, không cần build. Phục vụ bằng server tĩnh bất kỳ, ví dụ:

```bash
uv run python -m http.server 5173 -d src/web
```

Bệnh nhân mở http://localhost:5173, bác sĩ mở http://localhost:5173/crm.html. Địa chỉ backend khai báo trong `src/web/config.js`: mở web từ `localhost` thì tự dùng backend ở máy (http://localhost:3000), mở ở chỗ khác thì dùng backend trên VPS (https://45-128-222-24.sslip.io). Backend chỉ đọc file tầng lúc khởi động, nên thêm hay sửa file trong `src/backend/data/` thì chạy lại `npm start`.

Bản chạy thật: https://45-128-222-24.sslip.io (bác sĩ: `/crm.html`). Web và backend cùng nằm trên VPS, tự deploy khi code vào `main`. Xem `src/backend/README.md`, mục "Deploy lên VPS".

Cấu trúc `src/web/`:

- `index.html`, `app.js`, `styles.css`: app bản đồ cho bệnh nhân. Màn hình rộng: panel bên trái, bản đồ bên phải. Màn hình hẹp (từ 760 px trở xuống): bản đồ toàn màn hình, panel thành bảng kéo ở đáy. Kéo thanh nhỏ hoặc dòng "Lối Khám" xuống để thu bảng còn mỗi dòng tiêu đề (bản đồ rộng ra), kéo lên để mở lại; bảng chạy theo ngón tay, thả ra thì bám vào trạng thái gần nhất. Chạm thanh nhỏ cũng thu gọn hoặc mở ra. Điểm đi không cần là một phòng: chạm vào hành lang trên mặt bằng 2D để ghim chỗ đang đứng, rồi bấm "Tôi đang ở đây" (hoặc "Đến đây"). App gọi điểm đó là "Gần <phòng gần nhất>". Đang dẫn đường vẫn đổi được điểm đi và điểm đến, bằng nút "Đổi" hoặc chạm bản đồ, đổi xong app chỉ đường lại từ bước 1. Có nút "Tôi bị lạc". App nối WebSocket khi người dùng chọn điểm đầu tiên, rồi gửi trạng thái mỗi khi đổi điểm, đổi bước hay mỗi bước chân. Vị trí gửi đi (`pos`) là chấm xanh trên bản đồ.
- Định vị trong nhà bằng cảm biến điện thoại, giống hệt app Android (không GPS). Một chấm xanh duy nhất là người dùng, có hình nón hướng nhìn khi biết hướng. Chưa chỉ đường: chấm ở điểm đầu tuyến (hoặc điểm xuất phát). Bấm "Bắt đầu chỉ đường": web xin quyền cảm biến (iPhone), giữ màn hình sáng, chấm đi theo bước chân, trượt dọc đường xanh và chờ ở góc rẽ. Đổi tầng chỉ bằng nút "Bước tiếp theo". Rời tuyến: chấm đi tự do trong hành lang, web tự tìm đường mới từ chỗ chấm; chạm chỗ mình đứng trên bản đồ để chỉnh. Dòng "📡 la bàn° · số bước · mét · m/bước · k" trong panel dùng để đo 2 núm chỉnh ở đầu `app.js`: `PLAN_NORTH_DEG` (số la bàn khi quay mặt về phía trên sơ đồ, Hoàn Mỹ là 300) và `STEP_K` (hệ số bước lúc đầu).
- Khi chỉ đường, bản đồ bám theo chấm như Google Maps: phóng to, nghiêng 52°, xoay để đoạn đường dưới chấm chỉ lên trên màn hình. Bản đồ xoay khi người dùng rẽ ở góc, không xoay theo la bàn nên không rung. Kéo bản đồ thì ngừng bám, nút tròn bên phải chuyển xanh, bấm vào để bám lại. Chụm hai ngón chỉ đổi độ phóng to, vẫn bám. Các số chỉnh ở `FOLLOW` đầu `app.js`.
- Chiều dài bước tự học: mỗi khúc cua, web so quãng đường thật của đoạn vừa đi với quãng đếm bước, chỉnh hệ số bước của người đó và lưu trong trình duyệt (`localStorage.stepK`). Số lần đã học hiện ở dòng 📡.
- Lọc nhiễu từ cho la bàn: hướng lấy từ con quay, la bàn chỉ đặt hướng lúc đầu rồi nhích nhẹ. Mẫu la bàn lệch con quay quá 25° bị bỏ (la bàn quay mà con quay đứng yên là nhiễu từ). Đi lệch tuyến thì hướng được làm tròn theo trục hành lang. Số mẫu đã bỏ hiện ở dòng 📡 ("lọc nhiễu từ N"). Các ý này và số liệu để pitch: `_context/01_product/pitch_dinh_vi.md`.
- `assistant.js`: trợ lý hỏi đường và hỏi thông tin bệnh viện (giờ khám, nội quy, bảo hiểm) trong panel (bảng kéo ở đáy trên điện thoại). Mở bằng nút trợ lý cạnh nút VI/EN hoặc thẻ "Hỏi trợ lý". Gõ hoặc bấm micro để nói (Web Speech API, tốt nhất trên Chrome và Android). Câu trả lời hiện dần từng chữ, đọc to nếu loa đang bật, bằng giọng nữ của OpenAI qua backend (`POST /api/tts`). Backend lỗi thì dùng giọng của trình duyệt (máy không có giọng tiếng Việt thì im). Nút loa trên thẻ câu trả lời đọc lại ngay, không gọi lại server. Trợ lý trả về một hành động: vẽ đường tới phòng (đổi tầng thì bản đồ chuyển sang chồng tầng 3D) kèm thẻ phút, mét, số tầng và nút "Dẫn tôi đi", hoặc gửi yêu cầu "Tôi bị lạc" kèm thẻ trạng thái cập nhật theo CRM. Trong lúc chờ, trên câu trả lời hiện dòng các bước (đang hiểu câu hỏi, đã đọc bảng thông tin, đã tìm web kèm logo các trang), xong thì gọn thành một dòng, bấm để mở lại. Dưới câu trả lời có dòng "Nguồn" (bảng tại bệnh viện hoặc trang web). Nút máy ảnh: chụp 1 đến 4 tờ phiếu chỉ định (ảnh thu nhỏ trong trình duyệt rồi mới gửi), trợ lý trả về thẻ lộ trình: các phòng theo thứ tự nên đi, số người chờ (giả lập), giờ xong, giờ đủ kết quả, nơi quay lại; nút "Dẫn tôi tới điểm 1" (hoặc "Chỉ đường tới điểm 1" khi chưa vẽ đường), "Sang điểm tiếp theo" (đường đi bắt đầu từ điểm vừa xong). Backend: `POST /api/chat`, xem `src/backend/README.md`.
- Tỉ lệ mét lấy từ backend, riêng từng tầng và từng trục (`assumptions.pxPerM`, xem `src/backend/scale.js`).
- `pdr.js`: phần toán định vị (đếm bước, tự học chiều dài bước, gộp la bàn và con quay, bám tuyến, rời tuyến), không đụng DOM. Kiểm tra: `node src/web/pdr.test.js`.
- Hướng dẫn bằng giọng nói khi chỉ đường, giống app Android: "Bắt đầu dẫn đường", "Phía trước rẽ trái" 5 m trước góc rẽ, "Rẽ trái" ở góc, "Chếch sang trái" với góc dưới 50°, "Đi thẳng" mỗi 20 giây trên đoạn dài, "Bạn đang đi ngược hướng", "Bạn đã đi lệch đường", "Đã có đường mới", thang máy hoặc thang bộ lên / xuống ở cuối đoạn trước khi đổi tầng, "Sắp tới nơi", "Bạn đã tới nơi". Mỗi câu có tiếng chuông ngắn trước, câu cần làm ngay (rẽ, ngược hướng, lệch đường, tới nơi) thì rung (Android Chrome; iPhone không rung). Nút loa cạnh nút "Thoát" bật tắt, lựa chọn lưu trong trình duyệt (`localStorage.voiceOn`). Logic chọn câu ở `voice.js`, kiểm tra: `node src/web/voice.test.js`. File âm thanh ở `voice/` (`<câu>_<vi|en>.mp3`, `chime.wav`), sinh bằng ElevenLabs qua `tools/gen_voice_prompts.py` của repo Android, chép nguyên. iPhone chỉ cho phát tiếng sau một lần chạm, nên câu "Bắt đầu" (phát lúc bấm "Bắt đầu chỉ đường") mở khóa âm thanh cho cả chuyến.
- `crm.html`: trang CRM cho bác sĩ. Bên phải là bản đồ từng tầng có tên phòng (tên dài hơn ô phòng thì ẩn), mỗi bệnh nhân là một chấm (giống app gọi xe). Chấm xanh: đang dùng bình thường. Chấm đỏ nháy: đang bị lạc. Chấm cam: đã có người tới. Chấm xám: mất kết nối. Tab tầng ghi số người và số người lạc. Có người mới bấm "Tôi bị lạc" thì bản đồ tự nhảy sang tầng của người đó. Bên trái là danh sách, ai bị lạc nằm trên cùng. Chạm chấm hoặc thẻ để làm nổi người đó ở cả hai bên. Bác sĩ bấm "Tôi đang tới" rồi "Đã xử lý xong", bệnh nhân thấy trạng thái ngay trên app. Bấm vào một phòng trên bản đồ để sửa tên tiếng Việt, tiếng Anh, hoặc khôi phục tên gốc (khi bệnh viện đổi tên hay đổi chức năng phòng). CRM hiện tên mới ngay. App bệnh nhân thấy tên mới khi mở lại trang. API xem `src/backend/README.md`.
- `gl.js`: vẽ bản đồ bằng WebGL. Phòng là khối 3D thấp (khoảng 1 m), tô sáng theo hướng mặt tường. Đường đi là dải xanh có mũi tên trắng chạy về phía đích. Cột sáng nhấp nháy ở điểm đến (đỏ) và ở thang đổi tầng (xanh). Dùng chung camera với `app.js` nên nhãn, ghim, chấm xanh (lớp HTML phía trên) khớp với hình. Tối ưu: mỗi tầng là 1 bộ đệm đỉnh dựng một lần lúc tải, vẽ bằng 1 lệnh draw (batch). Chọn phòng, đổi tuyến, mờ dần tầng chỉ đổi biến uniform của shader, không dựng lại hình. Hình tuyến chỉ dựng lại khi tuyến đổi. Chỉ vẽ lại khi camera đổi, trừ lúc có tuyến (mũi tên chạy). Nhãn trên bản đồ giữ nguyên node HTML, mỗi khung chỉ đổi vị trí. Tam giác hóa đa giác phòng bằng thư viện `earcut` (CDN). Máy không có WebGL hay không tải được `earcut`: tự quay về cách vẽ cũ (CSS 3D và SVG). Kiểm tra: `node src/web/gl.test.js`.
- `config.js`: địa chỉ backend.
- `names.js`: cách đặt tên phòng (viết hoa chữ đầu, thêm mã thang máy như "Thang máy EF"), dùng chung cho `app.js` và `crm.html` để hai bản đồ hiện cùng một tên.

Giao diện có 2 chế độ xem. "Tất cả" là các tầng xếp chồng nhìn nghiêng (3D). Chạm một tầng thì camera hạ xuống thành mặt bằng 2D của tầng đó trong 0,9 giây. Khi chỉ đường, bản đồ nghiêng nên các khối phòng hiện rõ 3D; đoạn đường bị khối phòng che vẫn hiện mờ xuyên qua. Màn hình đứng thì mặt bằng xoay 90 độ cho vừa.

Giả định tạm, nằm ở đầu `src/backend/server.js`: 1 px trên sơ đồ bằng 0,08 m, đi bộ 1,1 m/s, mỗi lần đổi tầng mất 40 giây. Thay bằng `px_per_m` thật khi pipeline có dữ liệu đi bộ (xem `_context/04_pipeline/io_spec.md`).
