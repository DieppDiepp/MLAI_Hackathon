# Các quyết định đã chốt

Mỗi quyết định ghi ngày chốt. Khi một quyết định thay đổi, sửa trực tiếp và ghi ngày mới.

| # | Quyết định | Ngày |
|---|---|---|
| D1 | Repo này chứa `_context/` và `generate_map_pipeline/` (Nguyên, AIE). App Android do SWE tự khởi tạo riêng. Hai bên nối qua file JSON bản đồ. | 2026-09-28 |
| D2 | Pipeline và AI viết bằng Python. App là Android, do SWE chọn công nghệ. | 2026-09-28 |
| D3 | Pipeline sinh bản đồ chạy batch trên máy local, chạy một lần cho mỗi bệnh viện. Output đẩy lên Cloudflare R2. Backend đọc từ R2. | 2026-09-24 |
| D4 | Mọi bước gọi model trong pipeline (generate, verify lớp 2, refine, xếp inbox) chạy bằng Codex CLI (`codex exec`), dùng credit OpenAI 100 USD. Claude (gói Pro) chỉ dùng để code và thiết kế trong phiên chat, không gọi trong pipeline. Bước verify dùng model hoặc cấu hình khác bước generate (chọn bằng `-m`), và luôn có lớp kiểm tra bằng code không phụ thuộc model. | 2026-09-29 |
| D5 | Schema bản đồ do Nguyên và Claude chốt. Schema chỉ cần vị trí, không cần polygon chính xác. Mỗi thực thể lưu nguồn gốc. | 2026-09-24 |
| D6 | Demo 1 đến 2 bệnh viện, mỗi bệnh viện 1 đến 3 tòa. Ưu tiên Hoàn Mỹ Thủ Đức (xem D13). | 2026-09-28 |
| D7 | Dữ liệu thô (ảnh, video) lưu trên R2 hoặc Google Drive. Không đưa lên git. | 2026-09-24 |
| D8 | Chưa làm cập nhật từng phần khi bản đồ thay đổi. | 2026-09-24 |
| D10 | Không dùng mã QR. Định vị trong nhà bằng bước chân và la bàn điện thoại, hiệu chỉnh theo mốc thực tế. Chỉ dẫn đường luôn dựa trên mốc người dùng nhìn thấy. | 2026-09-25 |
| D11 | Ước tính chi phí AI cho mỗi bệnh viện là 100 USD. | 2026-09-25 |
| D12 | Khảo sát hành lang bằng ghi âm tả đường kèm phyphox, thay cho quay video. Video chỉ dùng ở chỗ phức tạp. | 2026-09-26 |
| D13 | Chia 2 trường hợp. Case 1 (làm trước): bệnh viện Hoàn Mỹ có sơ đồ tầng dán ở mỗi tầng. Số hóa sơ đồ thành JSON và HTML, đi hết lối đi bằng phyphox để lấy dữ liệu định vị, tập trung vào tính năng dẫn đường. Case 2 (làm sau): BV Đa khoa khu vực Thủ Đức không có sơ đồ, dùng ghi âm tả đường kèm phyphox. | 2026-09-26 |
| D14 | Pipeline không dùng Docker hay docker compose. Chạy bằng Python trên máy local, gọi Codex CLI (`codex exec`) bằng tài khoản đã đăng nhập sẵn. Kết quả là JSON bản đồ, đẩy lên R2 hoặc commit vào `generate_map_pipeline/maps/`. Chỉ đóng image khi cần chạy trên máy khác. | 2026-09-28 |
| D15 | Git: mỗi việc một nhánh phụ tạo từ `main`, Nguyên squash merge vào `main`. Chỉ commit khi Nguyên yêu cầu, lời commit và pull request tiếng Anh, không ghi Claude là đồng tác giả. | 2026-09-29 |
| D16 | Ảnh sơ đồ tầng đã nắn phẳng được commit vào repo (`generate_map_pipeline/maps/<bệnh viện>/plans/`), vì repo để private. Ảnh gốc vẫn không commit. | 2026-09-29 |
| D17 | Dữ liệu khảo sát đổ chung vào `data/<bệnh viện>/inbox/`. Codex (`codex exec`) xếp vào cây thư mục định sẵn theo `generate_map_pipeline/prompts/sort_inbox.md`. Ảnh bảng thông tin và tài liệu được chép chữ ra md trong `info/`, làm dữ liệu cho chatbot. | 2026-09-29 |
| D18 | Codex chạy bằng credit OpenAI 100 USD qua Codex CLI. Báo Nguyên trước mỗi lần chạy tốn credit. | 2026-09-29 |
| D19 | Kiểm thử bằng pytest, fixture lấy từ ground truth gán tay. Làm ground truth tầng 2 Hoàn Mỹ trước. | 2026-09-29 |
| D20 | Môi trường Python quản lý bằng uv. `pyproject.toml` và `uv.lock` ở gốc repo, Python 3.13. Bỏ `requirements.txt`. | 2026-09-29 |
| D21 | Web app có nút "Tôi bị lạc" và trang CRM cho bác sĩ (`src/web/crm.html`). Realtime qua WebSocket `/live` (thư viện `ws`). Không multi-tenant, không đăng nhập, chỉ 2 vai: bệnh nhân và bác sĩ. Trạng thái giữ trong bộ nhớ server. Backend tách riêng ở `src/backend/` để web và app Android dùng chung, web ở `src/web/`. Vị trí bệnh nhân lấy theo mốc: phòng xuất phát và bước chỉ đường hiện tại, chưa có định vị thật. | 2026-10-01 |
| D22 | Backend chạy trên VPS của team, chưa có domain. HTTPS dùng Caddy với tên miễn phí `<ip-gạch-nối>.sslip.io`. Web tĩnh cũng do Caddy trên VPS phục vụ, cùng địa chỉ với backend (người làm không phải chủ repo nên không nối được provider vào GitHub). CD bằng 1 file GitHub Actions (`.github/workflows/ci-cd.yml`): chạy test, code vào `main` thì SSH vào VPS, kéo code, chạy lại server bằng `nohup`. SSH key để trong GitHub Secrets, không commit. | 2026-10-01 |
| D23 | Web có định vị trong nhà bằng cảm biến điện thoại, giống hệt app Android (cùng thuật toán, cùng hằng số). Không GPS, không thư viện. Code thuần trong `src/web/pdr.js` (có test `pdr.test.js`), nối vào `app.js`. Chỉ một chấm xanh của người dùng. Chấm chỉ đi khi đang chỉ đường. Đổi tầng chỉ bằng nút bước, web không gợi ý đổi tầng vì không có khí áp kế. Rời tuyến thì tự tìm đường lại từ chỗ chấm. | 2026-10-03 |
| D28 | Tỉ lệ mét riêng từng tầng và từng trục (`pxPerM = [sx, sy]`), vì bảng sơ đồ không đúng tỉ lệ và bị giãn khác nhau theo 2 trục. Nguồn: khóa `scale.px_per_m` của file tầng nếu có, không thì lấy kích thước tòa nhà đo trên Google Maps (80 x 50 m, sai số khoảng 10%) chia cho khung các phòng của tầng (`src/backend/scale.js`). Thay số 0,08 m/px đoán chung trước đây. Kiểm tra chéo: phòng bệnh tầng 3 ra rộng khoảng 3,3 đến 3,6 m, hợp lý. Hướng bắc sơ đồ: la bàn 300° khi quay mặt về phía trên bảng, đo tại chỗ, khớp với hướng tòa nhà trên ảnh vệ tinh. | 2026-10-03 |
| D29 | Khi chỉ đường, web xoay bản đồ theo hướng tuyến (đoạn đường dưới chấm luôn chỉ lên trên), nghiêng 40°, chấm ở thấp trên màn hình, giống Google Maps. Xoay theo tuyến chứ không theo la bàn, vì la bàn trong nhà nhiễu làm bản đồ rung. Kéo bản đồ thì ngừng bám, nút "Về giữa" bám lại. Chiều dài bước tự học theo từng người: mỗi khúc cua là một lần so quãng đường thật với quãng đếm bước, lưu trong trình duyệt. Tự học chỉ đúng khi tỉ lệ mét đúng (D28): từ dữ liệu người dùng tự đi không tách được bước dài hay bản đồ to. | 2026-10-03 |
| D30 | Lọc nhiễu từ cho la bàn (`PDR.headingFusion`): hướng chính từ con quay; la bàn đặt hướng lúc đầu (trung bình 8 mẫu) rồi chỉ nhích nhẹ (hệ số 0,02); mẫu nào lệch con quay quá 25° thì bỏ; lệch liên tục 30 giây mới đặt lại từ la bàn. Đi lệch tuyến thì làm tròn hướng về trục hành lang khi lệch dưới 20°. Mô phỏng nhiễu 30° đến 90° trong 12 giây: sai hướng tối đa 0,4°, bộ cũ 16° đến 82°. Chưa đo trên dữ liệu thật. | 2026-10-03 |
| D9 | Tài liệu viết tiếng Việt, ngắn, tường minh, không dùng gạch dài. `AGENTS.md` là file gốc, `CLAUDE.md` import `AGENTS.md`. | 2026-09-24 |

## Chưa chốt

- Kênh để agent hỏi team: file `questions.jsonl` hoặc Google Sheet.
- Timeline: ngày nộp, ngày pitch, ngày đi thực địa.
- Nguyên nhân mã phòng lệch tầng (G2.x ở tầng 1).
