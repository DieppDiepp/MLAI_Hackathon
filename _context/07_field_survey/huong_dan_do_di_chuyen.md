# Hướng dẫn đi đo định vị di chuyển (Hoàn Mỹ Thủ Đức)

Trạng thái: bản nháp 2026-10-03, chờ Nguyên duyệt hướng định vị.
Mục tiêu: một buổi đi là đủ dữ liệu để (1) điền tỉ lệ mét `scale.px_per_m` cho từng tầng, (2) chạy lại quỹ đạo đi bộ trên bản đồ làm demo, (3) đo sai số thật để nói với giám khảo.
Thời gian: khoảng 25 phút mỗi tầng, cộng 15 phút đo bước và đổi tầng.

## 0. Dữ liệu này dùng để làm gì

Hướng định vị đề xuất (gọi tắt là **bám tuyến**): app đếm bước, biết hướng rẽ, và cho chấm vị trí chạy dọc theo đường đã vẽ. Mỗi khi người dùng rẽ ở một góc của tuyến, hoặc đi qua một mốc, chấm được đặt lại đúng góc đó. Sai số chỉ tích lũy trong một đoạn thẳng, không cộng dồn cả quãng đường.

| Dữ liệu | Dùng cho |
|---|---|
| Đoạn đo tỉ lệ giữa 2 mốc | Tính `px_per_m` theo trục ngang và trục dọc (`compute_scale` trong `generate_map_pipeline/extras.py`) |
| Đo bước trên đoạn 10 m | Chiều dài bước của người đo, ở 3 tốc độ |
| Vòng đi hết tầng, khép về "Bạn ở đây" | Sai số khép vòng, kiểm tra hướng trục hành lang |
| Lộ trình demo đi 2 lượt | Lượt 1 để chỉnh tham số, lượt 2 để chấm sai số (không chỉnh trên dữ liệu dùng để chấm) |
| Đi thang bộ và thang máy giữa tầng 2 và 3 | Áp suất khi đổi tầng, thời gian chờ và đi thang máy |

## 1. Chuẩn bị ở nhà

- [ ] In `tang-2.preview.png` và `tang-3.preview.png` (trong `generate_map_pipeline/runs/hoanmy_thuduc/tang-*_claude/`) ra giấy A4, mang theo bút. Vẽ tay đường đã đi lên đó tại chỗ.
- [ ] Đo trên Google Maps chiều dài và chiều rộng tòa nhà. Ghi vào `scale_refs` (`span: frame_width` và `frame_height`, `source: gmaps`) trong `generate_map_pipeline/configs/hoanmy_thuduc.json`.
- [ ] Mang thước dây 5 m hoặc 10 m. Không có thì dùng một viên gạch lát sàn làm thước (đo 1 viên, đếm số viên).
- [ ] Pin đầy, sạc dự phòng. Tắt tiết kiệm pin. Màn hình tự tắt sau 10 phút trở lên.
- [ ] Ghi âm và phyphox chạy song song được (đã thử ở `checklist.md`).

## 2. Cài phyphox

1. Mở phyphox, bấm `+`, chọn **Thêm thí nghiệm đơn giản** (Add simple experiment).
2. Tên: `PDR`. Tần số lấy mẫu: **100 Hz** (máy không đạt thì phyphox tự lấy mức cao nhất).
3. Chọn các cảm biến sau:
   - **Gia tốc tuyến tính** (Linear Acceleration): đếm bước,
   - **Con quay hồi chuyển** (Gyroscope) và **Trọng lực** (Gravity): tính hướng rẽ, kể cả khi máy hơi nghiêng,
   - **Từ trường** (Magnetometer): hướng bắc thô, chỉ để tham khảo vì nhiễu trong nhà,
   - **Áp suất** (Pressure): đổi tầng,
   - **Vị trí** (Location): chỉ để chứng minh GPS sai trong nhà.
   Cập nhật 2026-10-03: điện thoại đi đo ở Hoàn Mỹ không có cảm biến Orientation trong danh sách. Vì vậy dùng con quay cộng trọng lực thay thế. Script `pdr_phyphox.py` cần sửa để đọc dữ liệu này.
4. Mỗi lượt đi là **một lần bấm Start và Stop riêng**. Không đi nhiều lượt trong một bản ghi.
5. Export: menu `⋮` > **Xuất dữ liệu** > **CSV (Comma, decimal point)** > lưu vào Google Drive. Giữ nguyên tên file zip phyphox đặt (có ngày giờ). Không đổi tên trên điện thoại.
6. Mã lượt đi ghi trong sổ ghi chép (mục 6) và đọc vào ghi âm, không ghi vào tên file.

## 3. Cách cầm máy và cách đi

- Cầm một tay trước ngực, màn hình ngửa lên, **đỉnh máy chỉ về phía trước**. Script lấy hướng đỉnh máy làm hướng đi.
- Không đổi tay, không bỏ túi, không giơ máy lên chụp ảnh giữa lượt. Cần chụp thì dùng máy thứ hai, hoặc chụp sau khi bấm Stop.
- Khi rẽ, xoay cả người. Không xoay riêng điện thoại.
- Đi tốc độ bình thường, như người tìm phòng. Riêng phần đo bước có thêm chậm và nhanh.
- Đi giữa hành lang. Né người thì né, không cần dừng lại đo lại.

**Đánh dấu mốc** (để biết "tại giây thứ mấy, đứng ở đâu"):
- Đầu lượt: đứng yên 5 giây, gõ mạnh 3 lần vào lưng máy, nói "mốc, bắt đầu, [mã lượt], đứng ở [vị trí]".
- Tại mỗi mốc (góc hành lang, cửa thang, cửa WC, quầy): **đứng yên 3 giây**, nói "mốc, [tên]". Script nhận ra chỗ dừng khi khoảng giữa 2 bước dài hơn 1,2 giây.
- Cuối lượt: đứng yên 5 giây, nói "kết thúc". Dừng ghi âm trước, dừng phyphox sau.
- Mốc phải là thứ **có trên bản đồ**. Mốc chỉ có ngoài thực tế (cây xanh, ghế) thì vẫn nói, nhưng không dùng để đo tỉ lệ.

## 4. Đo chiều dài bước (làm 1 lần, ở sảnh hoặc hành lang thẳng)

1. Đo một đoạn thẳng **10 m** bằng thước dây (hoặc đếm gạch). Dán băng keo hoặc nhớ 2 viên gạch đầu cuối.
2. Mã lượt `BUOC`. Đi đoạn 10 m ở 3 tốc độ: chậm, bình thường, nhanh. Mỗi tốc độ đi 2 lần (đi và về). Tổng 6 lần, chung một bản ghi, đứng yên 3 giây ở mỗi đầu.
3. Đếm số bước bằng miệng mỗi lần, nói ra để ghi âm bắt được. Dùng để kiểm tra script đếm bước.
4. Nếu đi cùng người khác: người đó đi đoạn 10 m ở tốc độ bình thường 2 lần, bản ghi riêng `BUOC-<tên>`.

**Mỗi người bước dài ngắn khác nhau, xử lý thế nào:**
- Người đo: chiều dài bước của Nguyên ở 3 tốc độ dùng để đổi số bước sang mét khi tính tỉ lệ bản đồ.
- Người dùng app: mặc định lấy 0,415 x chiều cao (công thức phổ biến), hoặc 0,65 m nếu không biết. Sau mỗi góc rẽ hay mốc đã xác nhận, app biết đoạn vừa đi dài bao nhiêu mét và bao nhiêu bước, nên tự chỉnh lại chiều dài bước của chính người đó.
- Dữ liệu 3 tốc độ là bằng chứng: bước thay đổi theo nhịp đi, nên phải tự chỉnh liên tục chứ không đặt cố định.

## 5. Lộ trình từng tầng

Bắt đầu mọi lượt ở **"Bạn ở đây"** (tấm bảng sơ đồ). Hành lang trên bảng chỉ là sơ đồ, nên tại chỗ đối chiếu với thực tế và vẽ lại đường thật lên tờ in.

### Việc ở tấm bảng, trước khi đi (mỗi tầng)
- [ ] Chụp bảng: đứng thẳng giữa bảng, máy song song mặt bảng, đủ 4 góc, đứng lệch nhẹ để không lóa, tắt flash. Phóng to kiểm tra đọc được chữ nhỏ. Thêm 1 ảnh cận vùng chú thích và "Bạn ở đây".
- [ ] Chụp 4 ảnh từ chỗ đứng ở bảng, nhìn 4 hướng hành lang. Dùng để xác nhận bảng thật sự treo ở đâu trên sơ đồ.
- [ ] Lượt `Tx-BANG`: đứng quay mặt vào bảng 10 giây, rồi quay sang hướng mà trên bảng là "sang phải" (trục x tăng), đứng 10 giây. Cho biết trục x của bản đồ ứng với hướng la bàn nào.

### Tầng 2 (`tang-2`)

"Bạn ở đây" nằm ở hành lang cạnh **Thang bộ 1** (`stair-1`) và **Thang khách A-B** (`elevator-AB`).

| Mã lượt | Từ → tới | Trục | Đo tỉ lệ | Số lượt |
|---|---|---|---|---|
| `T2-H1` | Bạn ở đây → sang trái theo hành lang trên, tới cửa **Thang máy C-D** / **Thang bộ 2** | Ngang | Có | Đi và về |
| `T2-H2` | Bạn ở đây → sang phải, tới cuối hành lang khu **Khám nhi** / **Quầy đăng ký khám** | Ngang | Có | Đi và về |
| `T2-V1` | Bạn ở đây → xuống dưới, tới cửa **Thang bộ 3** | Dọc | Có | Đi và về |
| `T2-V2` | Hành lang dọc bên trái, từ khu **Thang bộ 2** xuống **Thang bộ 4**, nếu được phép vào | Dọc | Có | Đi và về |
| `T2-LOOP` | Đi hết các hành lang được phép, khép vòng về Bạn ở đây | Cả hai | Không | 1 |
| `T2-DEMO` | Bạn ở đây → **Phòng xét nghiệm** (hoặc một phòng xa có rẽ ít nhất 2 lần) | Cả hai | Không | 2 |

### Tầng 3 (`tang-3`)

"Bạn ở đây" nằm cạnh **Thang bộ 1** (`stair-1`) và **Thang máy A-B** (`elevator-AB`).

| Mã lượt | Từ → tới | Trục | Đo tỉ lệ | Số lượt |
|---|---|---|---|---|
| `T3-H1` | Bạn ở đây → sang trái dọc dãy phòng **01 đến 14**, tới cuối hành lang (phòng 14) | Ngang | Có, đoạn dài nhất | Đi và về |
| `T3-H2` | Từ **Thang máy C-D** sang **Thang máy E-F** / **Thang bộ 2** (hành lang trên bên trái) | Ngang | Có | Đi và về |
| `T3-V1` | Bạn ở đây → xuống hành lang bên phải, tới cửa **Thang bộ 3** | Dọc | Có | Đi và về |
| `T3-LOOP` | Đi hết các hành lang, khép vòng về Bạn ở đây | Cả hai | Không | 1 |
| `T3-DEMO` | Bạn ở đây → **phòng 309** hoặc **phòng 01** | Cả hai | Không | 2 |

### Các tầng còn lại
Mỗi tầng: chụp bảng, lượt `Tx-BANG`, ít nhất **2 đoạn ngang và 2 đoạn dọc** ở hai nửa khác nhau của tầng, 1 vòng `Tx-LOOP`. Không cần lượt demo.

**Chọn đoạn đo tỉ lệ:** thẳng, dài từ 15 m trở lên, hai đầu là mốc có trên bản đồ (cửa thang, góc hành lang, cửa WC). Đo ở cả nửa trái và nửa phải tầng, vì bảng có thể bị kéo giãn không đều. Đoạn nào đếm được gạch thì đếm thêm (sai số khoảng 3%, tốt hơn đếm bước).

**Vì sao đi và về:** lượt về là lượt kiểm tra. Hai lượt lệch nhau quá 10% thì đi thêm lượt thứ ba.

### Đổi tầng
- [ ] `CT-T2T3`: từ Bạn ở đây tầng 2, đi **Thang bộ 1** lên tầng 3, đi tới Bạn ở đây tầng 3. Một bản ghi liền.
- [ ] `TM-T2T3`: từ Bạn ở đây tầng 2, đi **Thang máy A-B** lên tầng 3. Nói "mốc, bấm thang", "mốc, vào thang", "mốc, ra thang". Cho thời gian chờ và thời gian đi thang thật.
- [ ] Kiểm tra tại chỗ: Thang bộ 1 và thang máy A-B ở tầng 3 có đúng chỗ tương ứng tầng 2 không. Ghi lại nếu khác.

## 6. Ghi chú, ảnh, ghi âm

- **Sổ ghi chép** (`notes.txt`, mỗi lượt một dòng): `giờ bắt đầu | mã lượt | tầng | từ → tới | số bước tự đếm | ghi chú`.
- **Ghi âm** chạy song song phyphox mỗi lượt. Lời mốc như mục 3.
- **Ảnh mốc**: chụp mỗi mốc dùng đo tỉ lệ, đứng cách 3 đến 5 m, đúng góc người đi tới nhìn thấy. Chụp sau khi dừng phyphox.
- **Ảnh gạch lát**: 1 ảnh viên gạch có thước dây đặt lên, ở mỗi tầng.
- **Vẽ tay** đường đã đi lên tờ in preview, ghi mã lượt cạnh từng đường. Đánh dấu khu không được vào (phòng mổ, khu hồi sức).
- **Tùy chọn cho demo**: nếu đi 2 người, người thứ hai quay video từ sau lưng trong 2 lượt `DEMO`. Video này đặt cạnh chấm chạy trên bản đồ khi trình diễn. Không quay bằng máy đang chạy phyphox, vì cầm máy dựng đứng làm sai hướng đi.

## 7. Kiểm tra trước khi về

- [ ] Ảnh bảng sơ đồ của **mọi tầng** có bảng, đọc được chữ nhỏ, không lóa, đủ 4 góc.
- [ ] Lượt `BUOC` có đủ 6 lần đi, có số bước tự đếm.
- [ ] Mỗi tầng: `Tx-BANG`, ít nhất 2 đoạn ngang và 2 đoạn dọc (đi và về), 1 `Tx-LOOP`.
- [ ] Tầng 2 và 3: mỗi tầng 2 lượt `DEMO`.
- [ ] `CT-T2T3` và `TM-T2T3`.
- [ ] Mở 2 file phyphox bất kỳ ngay tại chỗ: có đủ 4 cảm biến, thời lượng khớp lượt đi.
- [ ] `notes.txt` đủ dòng cho mọi file phyphox. Số file phyphox bằng số file ghi âm.
- [ ] Tờ in có vẽ tay đường đi và khu cấm.
- [ ] Tải lên Drive trong ngày, rồi về `data/hoanmy_thuduc/inbox/` (xem `data/README.md`).
