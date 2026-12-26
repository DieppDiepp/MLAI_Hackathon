# Lối Khám | Dẫn đường trong bệnh viện

**Lối Khám** giúp người đi khám tìm phòng, chọn đường đi qua nhiều tầng và nhận chỉ dẫn theo các mốc dễ thấy trong bệnh viện.

## 🏆 Mèo Cam của Schrödinger tại [MLAI Hackathon 2026](https://mlai-hackathon.devpost.com/)

- 🥇 **Giải Nhất Track A (bản đồ số)** · Giải Xuất sắc của TASCO tại *Vietnam Map Challenge*
- 🥈 **Giải Nhì chung cuộc** · MLAI Hackathon 2026

Trong gần **200 đội đăng ký**, Mèo Cam của Schrödinger là một trong **39 đội** vào [vòng chung kết tại HUTECH](https://www.hutech.edu.vn/homepage/hoat-dong-sinh-vien/14635960-video-chung-ket-mlai-hackathon-2026-san-choi-ket-noi-tai-nang-tre-ai-voi-bai-toan-doanh-nghiep).

<p align="center">
  <img src="image_for_readme/mlai-2026-nhat-track-a.webp" width="49%" alt="Đội Mèo Cam của Schrödinger nhận Giải Xuất sắc của TASCO ở Track A" />
  <img src="image_for_readme/mlai-2026-giai-nhi.webp" width="49%" alt="Đội Mèo Cam của Schrödinger nhận Giải Nhì chung cuộc MLAI Hackathon 2026" />
</p>

<p align="center">
  <img src="image_for_readme/mlai-2026-meo-cam.webp" width="64%" alt="Bốn thành viên Mèo Cam của Schrödinger cùng hai giải thưởng tại HUTECH" />
  <br />
  <em>📸 Mèo Cam của Schrödinger tại lễ trao giải ở HUTECH, ngày 17/10/2026</em>
</p>

### Bản dự thi tại Bệnh viện Hoàn Mỹ Thủ Đức

Với đề bài “Xây dựng lớp ứng dụng cho bản đồ của người Việt” do TASCO đưa ra, nhóm bắt đầu từ một câu hỏi. *Khi bản đồ đã đưa mình đến cổng bệnh viện, làm sao đi tiếp đến đúng phòng trên phiếu chỉ định?*

Qua ba chuyến khảo sát, nhóm thu thập ảnh sơ đồ tầng và dữ liệu đi bộ để dựng bản đồ 3D gồm [506 phòng trên 8 tầng](_context/01_product/pitch_dinh_vi.md). Lối Khám dùng thuật toán A* để tìm đường giữa các tầng. Vì tín hiệu GPS trong nhà thiếu ổn định, bản Android dùng mô hình RoNIN để ước tính quỹ đạo di chuyển từ dữ liệu cảm biến điện thoại.

---

## Bản demo Tháp B, BVĐK khu vực Thủ Đức

Web, CRM và Android dùng chung 119 vùng. Dữ liệu từ Field Twin Studio gồm tầng hầm, tầng 1 và sân ngoài trời. Tuyến mẫu từ Nội tổng quát 2 tới dãy siêu âm đi qua thang bộ B. Độ dài chỉ ước tính cho phần đi bộ. Vị trí cửa và kết nối thang chưa được kiểm chứng tại chỗ. Không dùng để hướng dẫn bệnh nhân ngoài thực địa.

**Đổi ngôn ngữ.** Nút VI/EN trên bản đồ người bệnh đổi tên phòng, tên khu vực, ghi chú khảo sát và từng bước chỉ đường. Có thể tìm bằng cả hai ngôn ngữ. Hai đầu cầu thang dùng chung tên Thang bộ B (Stairs B). Khi đổi ngôn ngữ, ứng dụng giữ nguyên tuyến và bước hiện tại.

**Cập nhật bản đồ.** Khi nhập lại dữ liệu Field Twin, cập nhật bản dịch trong `src/backend/twin-labels.json` rồi chạy `node src/backend/import-twin.js <thư-mục-chứa-building.json>`. Commit cả `src/backend/data/thap-b.json` và triển khai backend. Kiểm tra `GET /api/floors` có `kind: "outdoor"` cho sân, `name_en` cho các địa điểm và `message_en` cho ghi chú. Web lấy dữ liệu khi tải trang. Android kiểm tra ETag, giữ bản đã tải khi mất mạng và đợi kết thúc dẫn đường để áp dụng bản mới. Thay đổi tương thích với định dạng hiện có không cần build APK mới.

### Xem thử giao diện

- Mỗi lần mở hoặc tải lại, trang chính hiển thị hai tầng trong nhà ở góc 3D. Nét đứt nối hai chiếu nghỉ là giả định. Ô bản đồ nhỏ “Sân ngoài trời” chuyển sang khu khảo sát riêng. Dùng ô “Tháp B · 3D” để quay về trong nhà. Không có tầng S. Khi chạm gần mép ngoài, kiểm tra tên vùng được gợi ý rồi chọn “Đi từ đây” hoặc “Đến đây”.
- Hình 12. Trên điện thoại, mở trợ lý và chọn “Xem phiếu mẫu” để kiểm tra hai điểm đến. Có thể dùng nút máy ảnh để gửi phiếu thật khi máy chủ có cấu hình trợ lý. Chọn “Xác nhận lộ trình” rồi “Dẫn tôi đi”. Câu “Siêu âm 5–6 ở đâu vậy?” được tra tại máy, đích là dãy siêu âm vì chưa xác định được từng cửa. Bấm “Bước tiếp theo” để chuyển chặng.
- Hình 13. Mở `/crm.html?demo=1` để duyệt năm yêu cầu mẫu của hai tầng, thử nhận và hoàn tất yêu cầu. Mở `/crm.html` để xem yêu cầu trực tuyến gửi bằng nút “Tôi bị lạc”.
- Hình 14. Mở `/crm.html?demo=1&view=edit` để thử sửa tên G2.2.19. Các sửa đổi trong chế độ mẫu chỉ nằm trong bộ nhớ của trang. Khi làm việc trực tuyến, trang quản lý bản đồ ghi tên tiếng Việt và tiếng Anh vào máy chủ hiện tại và giữ mã phòng.
- Hình 15. Mở `/crm.html?view=traffic` để so sánh dự báo 08:40. Chuyển 4 lượt có cùng điểm đến từ A sang B, tổng vẫn là 70. Ba tầng, ba sảnh, số người và các lối trong minh họa độc lập với sơ đồ Tháp B. Chưa kết nối CameraAI hoặc gửi điều hướng đến người bệnh.


Trường `data.relief` chứa các khối hiển thị tường, ghế, quầy và ký hiệu cầu thang. Chiều cao được giản lược để nhìn rõ đường đi. Các khối này không tạo kết nối mới cho thuật toán tìm đường.

### Cập nhật khi có đợt khảo sát mới

Chạy từ gốc repo, thay đường dẫn bằng thư mục xuất có `building.json` và `hashes.json`. Ví dụ bên dưới giả sử repo Android nằm cạnh repo này.

```sh
node src/backend/import-twin.js /path/to/exports/g1-06 ../internal-hospital-map/app/src/main/assets/building/thap-b.json
cmp src/backend/data/thap-b.json ../internal-hospital-map/app/src/main/assets/building/thap-b.json
cd src/backend
npm ci
npm test
node --test ../web/*.test.js
```

- `hospital.revision` là SHA-256 của bản xuất nguồn. Đối chiếu phòng theo mã tầng và `zoneId`. Số thứ tự phòng chỉ dùng trong một phiên bản.
- `alerts` lưu ghi chú kèm số khung hình. `edges` lưu lối đi, nguồn và trạng thái suy luận. Chỉ thêm cửa cho vùng cô lập có đúng một hành lang hoặc khu dịch vụ phù hợp chung cạnh. Lối do Studio cung cấp thay thế suy luận khi nhập lại.
- Bảng `next` ưu tiên lối đã rà soát, cộng 12 m chi phí cho mỗi cửa suy luận khi chọn đường. Phần cộng này không tính vào quãng đường hiển thị. Vị trí đi qua cạnh lấy ở trung điểm, chưa đo cửa thật.
- Chưa xác thực thang máy, hướng la bàn hoặc đường từ sân vào nhà. Mã nhập chỉ chấp nhận cặp đầu thang B được chọn trong bản xuất và giữ cờ suy luận. Rà soát lại cặp này và bộ kiểm thử trước khi phát hành dữ liệu mới.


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
- Định vị trong nhà bằng cảm biến điện thoại, giống hệt app Android (không GPS). Một chấm xanh duy nhất là người dùng, có hình nón hướng nhìn khi biết hướng. Chưa chỉ đường: chấm ở điểm đầu tuyến (hoặc điểm xuất phát). Bấm "Bắt đầu chỉ đường": web xin quyền cảm biến (iPhone), giữ màn hình sáng, chấm đi theo bước chân, trượt dọc đường xanh và chờ ở góc rẽ. Đổi tầng chỉ bằng nút "Bước tiếp theo". Rời tuyến: chấm đi tự do trong hành lang, web tự tìm đường mới từ chỗ chấm; chạm chỗ mình đứng trên bản đồ để chỉnh. Dòng "📡 la bàn° · số bước · mét · m/bước · k" trong panel dùng để đo 2 núm chỉnh ở đầu `app.js`: `PLAN_NORTH_DEG` (số la bàn khi quay mặt về phía trên sơ đồ, cần đo lại tại Tháp B) và `STEP_K` (hệ số bước lúc đầu).
- Khi chỉ đường, bản đồ bám theo chấm như Google Maps: phóng to, nghiêng 33°, xoay để đoạn đường dưới chấm chỉ lên trên màn hình. Bản đồ xoay khi người dùng rẽ ở góc, không xoay theo la bàn nên không rung. Kéo bản đồ thì ngừng bám, nút tròn bên phải chuyển xanh, bấm vào để bám lại. Chụm hai ngón chỉ đổi độ phóng to, vẫn bám. Các số chỉnh ở `FOLLOW` đầu `app.js`.
- Chiều dài bước tự học: mỗi khúc cua, web so quãng đường thật của đoạn vừa đi với quãng đếm bước, chỉnh hệ số bước của người đó và lưu trong trình duyệt (`localStorage.stepK`). Số lần đã học hiện ở dòng 📡.
- Lọc nhiễu từ cho la bàn: hướng lấy từ con quay, la bàn chỉ đặt hướng lúc đầu rồi nhích nhẹ. Mẫu la bàn lệch con quay quá 25° bị bỏ (la bàn quay mà con quay đứng yên là nhiễu từ). Đi lệch tuyến thì hướng được làm tròn theo trục hành lang. Số mẫu đã bỏ hiện ở dòng 📡 ("lọc nhiễu từ N"). Các ý này và số liệu để pitch: `_context/01_product/pitch_dinh_vi.md`.
- `assistant.js`: trợ lý hỏi đường và hỏi thông tin bệnh viện (giờ khám, nội quy, bảo hiểm) trong panel (bảng kéo ở đáy trên điện thoại). Mở bằng nút trợ lý cạnh nút VI/EN hoặc thẻ "Hỏi trợ lý". Gõ hoặc bấm micro để nói (Web Speech API, tốt nhất trên Chrome và Android). Câu trả lời hiện dần từng chữ, đọc to nếu loa đang bật, bằng giọng nữ của OpenAI qua backend (`POST /api/tts`). Backend lỗi thì dùng giọng của trình duyệt (máy không có giọng tiếng Việt thì im). Nút loa trên thẻ câu trả lời đọc lại ngay, không gọi lại server. Trợ lý trả về một hành động: vẽ đường tới phòng (đổi tầng thì bản đồ chuyển sang chồng tầng 3D) kèm thẻ phút, mét, số tầng và nút "Dẫn tôi đi", hoặc gửi yêu cầu "Tôi bị lạc" kèm thẻ trạng thái cập nhật theo CRM. Trong lúc chờ, trên câu trả lời hiện dòng các bước (đang hiểu câu hỏi, đã đọc bảng thông tin, đã tìm web kèm logo các trang), xong thì gọn thành một dòng, bấm để mở lại. Dưới câu trả lời có dòng "Nguồn" (bảng tại bệnh viện hoặc trang web). Nút máy ảnh: chụp 1 đến 4 tờ phiếu chỉ định (ảnh thu nhỏ trong trình duyệt rồi mới gửi), trợ lý trả về thẻ lộ trình: các phòng theo thứ tự nên đi, số người chờ (giả lập), giờ xong, giờ đủ kết quả, nơi quay lại; nút "Dẫn tôi tới điểm 1" (hoặc "Chỉ đường tới điểm 1" khi chưa vẽ đường), "Sang điểm tiếp theo" (đường đi bắt đầu từ điểm vừa xong). Backend: `POST /api/chat`, xem `src/backend/README.md`.
- Tỉ lệ mét lấy từ backend, riêng từng tầng và từng trục (`assumptions.pxPerM`, xem `src/backend/scale.js`).
- `pdr.js`: phần toán định vị (đếm bước, tự học chiều dài bước, gộp la bàn và con quay, bám tuyến, rời tuyến), không đụng DOM. Kiểm tra: `node src/web/pdr.test.js`.
- Hướng dẫn bằng giọng nói khi chỉ đường, giống app Android: "Bắt đầu dẫn đường", "Phía trước rẽ trái" 5 m trước góc rẽ, "Rẽ trái" ở góc, "Chếch sang trái" với góc dưới 50°, "Đi thẳng" mỗi 20 giây trên đoạn dài, "Bạn đang đi ngược hướng", "Bạn đã đi lệch đường", "Đã có đường mới", thang máy hoặc thang bộ lên / xuống ở cuối đoạn trước khi đổi tầng, "Sắp tới nơi", "Bạn đã tới nơi". Mỗi câu có tiếng chuông ngắn trước, câu cần làm ngay (rẽ, ngược hướng, lệch đường, tới nơi) thì rung (Android Chrome; iPhone không rung). Nút loa cạnh nút "Thoát" bật tắt, lựa chọn lưu trong trình duyệt (`localStorage.voiceOn`). Logic chọn câu ở `voice.js`, kiểm tra: `node src/web/voice.test.js`. File âm thanh ở `voice/` (`<câu>_<vi|en>.mp3`, `chime.wav`), sinh bằng ElevenLabs qua `tools/gen_voice_prompts.py` của repo Android, chép nguyên. iPhone chỉ cho phát tiếng sau một lần chạm, nên câu "Bắt đầu" (phát lúc bấm "Bắt đầu chỉ đường") mở khóa âm thanh cho cả chuyến.
- `crm.html`, `crm.css` và `crm.js` hiển thị các yêu cầu hỗ trợ trên bản đồ. Nhân viên có thể chọn một yêu cầu, xác nhận đang tới và đóng khi đã hỗ trợ xong. Trong mục quản lý bản đồ, chọn phòng để sửa hoặc khôi phục tên. Mục điều phối minh họa thay đổi tải dự kiến sau 10 phút ở ba sảnh.
- `scene.js` dựng các mặt khối của bản đồ Tháp B bằng phép chiếu trực giao trên Canvas. Nhãn, điểm chạm và tuyến dùng cùng hệ trục. Web và Android trực tuyến dùng nguyên các điểm, mét, phút và cảnh báo do `/api/route` trả về cho cùng phiên bản. Tuyến mẫu dài 61 m theo ước tính trên bản đồ, gồm 38 m ở tầng 1 và 23 m ở tầng hầm. Nếu phiên bản khác, web đề nghị tải lại trang. Android có thể tính từ bảng cửa đã lưu khi mất mạng hoặc đang dùng phiên bản khác. Khối cạnh dãy siêu âm chỉ để minh họa. `traffic.js` dùng lại phép chiếu cho sa bàn mô phỏng. Kiểm tra bằng `node --test src/web/*.test.js`.
- `config.js`: địa chỉ backend.
- `names.js`: cách đặt tên phòng (viết hoa chữ đầu, thêm mã thang máy như "Thang máy EF"), dùng chung cho `app.js` và `crm.html` để hai bản đồ hiện cùng một tên.

Giao diện có 2 chế độ xem. "Tất cả" là các tầng xếp chồng nhìn nghiêng (3D). Chạm một tầng thì camera hạ xuống thành mặt bằng 2D của tầng đó trong 0,9 giây. Khi chỉ đường, bản đồ nghiêng nên các khối phòng hiện rõ 3D; đoạn đường bị khối phòng che vẫn hiện mờ xuyên qua. Màn hình đứng thì mặt bằng xoay 90 độ cho vừa.

Giả định tạm, nằm ở đầu `src/backend/server.js`: 1 px trên sơ đồ bằng 0,08 m, đi bộ 1,1 m/s, mỗi lần đổi tầng mất 40 giây. Thay bằng `px_per_m` thật khi pipeline có dữ liệu đi bộ (xem `_context/04_pipeline/io_spec.md`).
