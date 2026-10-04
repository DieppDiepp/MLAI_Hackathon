# Giảm nhiễu định vị realtime: phương pháp có số liệu, kế hoạch thử nghiệm

Tra cứu ngày 2026-10-04. Phạm vi: bài 2020 đến 2026, ưu tiên 2023 trở đi, nguồn arXiv, MDPI Sensors, NAVIGATION (ION), Information Fusion, Scientific Reports, ACM IMWUT. Bài kinh điển cũ hơn chỉ dùng làm mốc so sánh và có ghi năm.

## 1. Nguyên tắc đọc file này

- Chỉ ghi "có ích" hoặc "không có ích" khi có số đo thật hoặc chứng minh đã công bố. Không suy ra từ công thức.
- Số trong bài báo đo trên dữ liệu và thiết bị của họ, không phải của mình. Mỗi số ghi kèm điều kiện đo (cầm tay hay gắn chân, phòng thí nghiệm hay hành lang thật). Con số cuối cùng cho dự án chỉ có sau khi chạy thử trên dữ liệu phyphox của team (mục 5).
- "Chưa tìm thấy bằng chứng" khác "đã chứng minh vô ích". Ghi rõ là loại nào.
- Một số số liệu lấy từ tóm tắt (abstract) vì trang đầy đủ chặn truy cập. Các dòng đó ghi "chỉ đọc tóm tắt".

## 2. Nhiễu đang nằm ở đâu trong code

Code: `src/web/pdr.js` (toán định vị, dùng chung số với app Android), `generate_map_pipeline/tools/pdr_phyphox.py` (dựng lại quỹ đạo từ file phyphox).

| Loại nhiễu (Dương báo) | Khối code hiện tại | Cách đang làm |
|---|---|---|
| Hướng đi | `headingFusion` | Bộ lọc bù (complementary filter): con quay là chính, la bàn chỉ nhích nhẹ (`COMPASS_GAIN = 0.02`), bỏ mẫu la bàn lệch quá 25°, hướng tuyến kéo về (`alignTo`) |
| Đếm bước, dài bước | `stepDetector`, `stepLearner` | Đỉnh và đáy gia tốc, ngưỡng tự thích nghi. Dài bước kiểu Weinberg `k * (đỉnh - đáy)^0.25`, `k` tự học ở mỗi góc rẽ |
| Chấm xanh nhảy, giật | `tracker`, `snapToAxis` | Chấm trượt dọc tuyến, nhảy về góc khi rẽ, làm tròn hướng theo trục hành lang |

Lưu ý: `headingFusion` hiện tại đã là một bộ lọc hợp nhất cảm biến. Câu hỏi đúng không phải "có lọc hay không" mà "Kalman (EKF, UKF) hay bộ lọc khác có tốt hơn bộ lọc bù hiện tại trên dữ liệu của mình không".

## 3. Danh sách phương pháp và bằng chứng

### A. Hướng đi

| # | Phương pháp | Số liệu đã công bố | Điều kiện đo | Ghi chú cho dự án |
|---|---|---|---|---|
| A1 | EKF có ước lượng sai lệch từ kế (magnetometer bias), lan truyền bằng con quay | Sai hướng RMSE 17,4°, tốt hơn ít nhất 40% so với Madgwick, MAGYQ (EKF), Han (EKF) | 3 điện thoại cầm tay tự do, 12 quỹ đạo, phòng thí nghiệm có đặt nam châm, mốc chuẩn bằng laser tracker. NAVIGATION 2024 [1] | Gần bối cảnh mình nhất (điện thoại, nhiễu từ). Số baseline cụ thể chỉ đọc qua tóm tắt |
| A2 | Phát hiện nhiễu từ bằng CNN + SVM, rồi hợp nhất hướng bằng UKF | Phát hiện nhiễu đúng 99,38%. Sai hướng mỗi bước 2,19° và 1,58°. Sai vị trí 0,76 m và 0,39 m | Điện thoại, trong nhà có nhiễu từ, quỹ đạo vuông và tam giác. Sensors 2023 [2] | Chỉ đọc tóm tắt, chưa thấy bảng so với UKF không có bước phát hiện nhiễu. Ý giống cổng 25° của mình nhưng dùng model |
| A3 | VQF: tách nghiêng và hướng, ước lượng sai lệch con quay, loại nhiễu từ | Sai hướng trung bình 2,9° so với 5,3° đến 16,7° của các phương pháp khác (tốt hơn khoảng 45%) | IMU rời trên bộ dữ liệu công khai BROAD, không phải điện thoại. Information Fusion 2023 [3] | Có thư viện mã nguồn mở (Python, C++). Cần đo lại trên điện thoại |
| A4 | Lọc bù so với Kalman trên điện thoại | Gia tốc + từ: 7,1° đến 9,3°. Thêm con quay (lọc bù): 6,7° đến 7,8°. Thêm camera qua Kalman: 6,6° đến 7,4° (sai số tuyệt đối trung bình, lúc đi) | Huawei Mate20, 6 lượt. Scientific Reports 2025 [4] | Chênh lệch giữa các bộ lọc ở đây nhỏ (dưới 1°). Mẫu nhỏ |
| A5 | Làm tròn hướng theo trục tòa nhà (HDE, MiHDE) | Bài gốc dùng cảm biến gắn chân, chưa lấy được số cho điện thoại cầm tay [5] | Gắn chân | Mình đã làm (`snapToAxis`). Số thật của team: sai số khép vòng 10,8 m còn 4,1 m (phyphox 2026-09-26) |

Đọc chung: chưa có bài nào trong danh sách so trực tiếp "bộ lọc bù có cổng chặn nhiễu" (cách của mình) với EKF/UKF trên cùng dữ liệu điện thoại. A1 và A3 cho thấy cách xử lý nhiễu từ tốt hơn giảm được 40 đến 45% sai hướng so với Madgwick và EKF cơ bản. Phải đo mới biết so với bộ lọc của mình thì sao.

### B. Đếm bước và dài bước

| # | Phương pháp | Số liệu đã công bố | Điều kiện đo | Ghi chú cho dự án |
|---|---|---|---|---|
| B1 | So 9 cách đếm bước (đỉnh theo cửa sổ, tự tương quan, DTW, wavelet, HMM, k-means...) | Đỉnh theo cửa sổ, HMM, wavelet liên tục tốt nhất, sai số đếm trung vị khoảng 1,3% | 27 người, 130 bản ghi, cầm tay, túi trước, túi sau, túi xách. Brajdic và Harle, UbiComp 2013 (mốc cũ) [6] | Bộ đếm của mình thuộc nhóm "đỉnh". Cần đo sai số đếm của mình trước |
| B2 | Hệ số Weinberg cố định, chỉnh theo trạng thái chuyển động (Random Forest), thêm EMA, thêm Transformer | Sai quãng đường trong hành lang 271 m: cố định 2,79%, chuyển chế độ 2,29%, tuyến tính 2,22%, tuyến tính + EMA 1,80%, Transformer 1,79% | 23 người, khoảng 30 km, tách người train và test. Sensors 2026 [7] | Tuyến tính + EMA gần bằng Transformer. Mình đã có tự học `k`, có thể thử thêm EMA |
| B3 | Weinberg, Kim (công thức chung, chưa chỉnh theo người) | Sai trung bình khoảng 20% | Điện thoại, 10 đến 40 m, nhiều tốc độ. Sensors 2016 (mốc cũ) [8] | Lý do mình phải tự học `k` theo người |
| B4 | Học sâu ước lượng dài bước (StepNet) | Sai 2,1% đến 3,2% | Điện thoại. 2020 [9] | Cần dữ liệu có nhãn. Mỗi góc rẽ của mình sinh ra một nhãn |

### C. Vị trí, chấm xanh nhảy

| # | Phương pháp | Số liệu đã công bố | Điều kiện đo | Ghi chú cho dự án |
|---|---|---|---|---|
| C1 | Lọc hạt (particle filter) chỉ dùng ràng buộc bản đồ (hạt đi xuyên tường bị bỏ) | Sai khoảng cách trung bình: 0,61 m còn 0,22 m (hành lang 92 m); 0,80 m còn 0,18 m (175 m) | iPhone X, 5 người. Sensors 2019 [10] | Mình đã có tường và hành lang trong JSON bản đồ |
| C2 | PDR + định vị sóng + lọc hạt khớp bản đồ | Sai cuối quãng 1.084 m: PDR thuần 22,08 m, thêm sóng 1,84 m, thêm lọc hạt khớp bản đồ 1,36 m | iPhone 5s. Sensors 2015 (mốc cũ) [11] | Phần lọc hạt bản đồ thêm khoảng 26% |
| C3 | Bản đồ học được làm tiền nghiệm cho lọc hạt | Tốt hơn 49% so với chỉ dùng quán tính | arXiv 2022, chỉ đọc tóm tắt [12] | Cần nhiều dữ liệu đi bộ trên cùng tòa |
| C4 | Phát hiện rẽ: ngưỡng, PELT, HMM | Bỏ sót / báo nhầm: ngưỡng 20,35% / 7,65%; PELT 8,93% / 6,97%; HMM 5,14% / 2,00% | Điện thoại, đo thực địa. arXiv 2023 [13] | Rất sát cơ chế "nhảy về góc khi rẽ" của mình. Rẽ nhầm hay sót gây chấm nhảy |
| C5 | HMM + Viterbi khớp quỹ đạo vào đồ thị đường đi trong nhà | Tăng độ chính xác PDR tối đa 40,56% | Sensors 2016 (mốc cũ) [14] | Đồ thị tuyến của mình dùng được ngay |
| C6 | Mạng nơ-ron quán tính (RoNIN ResNet) | Sai quỹ đạo tuyệt đối (ATE): người chưa thấy khi train 5,14 m so với PDR 27,67 m | Bộ RoNIN 42,7 giờ, điện thoại cầm tự do. 2020 [15] | PDR baseline trong bài không có khớp bản đồ, không học bước theo người |
| C7 | Mạng quán tính mới (EqNIO, IONext, TLIO, RNIN, CTIN) | ATE chuẩn hóa trên RoNIN: EqNIO 0,99, IONext 1,03, RoNIN 1,09, RNIN 1,20, TLIO 1,42 (x10^-2) | Bộ công khai. arXiv 2024, 2025 [16] [17] | Bài mới chỉ hơn RoNIN khoảng 5 đến 10% |
| C8 | Mạng quán tính nhỏ cho vi điều khiển (TinyOdom) | Trên RoNIN: ATE 23,9 đến 28,3 m so với RoNIN TCN 4,73 m. Model 16 đến 118 KB | ACM IMWUT 2022 [18] | Bằng chứng thật: thu nhỏ model mất nhiều độ chính xác trên dữ liệu điện thoại |

### D. Học tăng cường (RL)

| # | Hướng | Bằng chứng tìm được | Đánh giá |
|---|---|---|---|
| D1 | RL chỉnh ma trận nhiễu của Kalman (RL-AKF, DDPG) | Có, nhưng cho xe mặt đất GNSS/INS. Remote Sensing 2020 [19]. Chưa lấy được bảng số | Chưa có số cho người đi bộ cầm điện thoại |
| D2 | RL hợp nhất BLE (AoA, RSSI) + lọc hạt + PDR (RL-IFF) | Tóm tắt nói "tốt hơn", không có số. arXiv 2022 [20] | Cần beacon, ngoài phạm vi dự án |
| D3 | RL chọn tham số bộ lọc phi tuyến (UKF) theo thời gian | Tóm tắt nói tốt hơn tham số cố định, không có số, không nói ứng dụng. FUSION 2026 [21] | Chưa áp dụng vào PDR |
| D4 | Hai bài tổng quan lớn | Tổng quan học sâu cho định vị quán tính (2023) chỉ nhắc RL cho hiệu chỉnh cảm biến của hệ camera + IMU, và xếp RL vào "hướng tương lai" [22]. Tổng quan PDR của Klein (2024) không nhắc RL [23] | |

Kết luận cho RL: **chưa tìm thấy bằng chứng có số liệu** cho RL trong PDR điện thoại cầm tay. Đây không phải kết luận RL vô ích. Nếu muốn thử, cách công bằng là dùng RL để chỉnh các núm (`GATE_DEG`, `COMPASS_GAIN`, `ROUTE_GAIN`, ngưỡng bước) và so với cách dò lưới (grid search) trên cùng tập dữ liệu (mục 5, E7).

## 4. Khoảng trống của bằng chứng

1. Phần lớn số liệu "hơn X%" so với baseline yếu (PDR thuần, Madgwick). Hệ của mình đã có khớp tuyến, học bước, cổng chặn nhiễu, nên mức cải thiện thật có thể nhỏ hơn. Chỉ biết sau khi đo.
2. Số của mạng nơ-ron (C6, C7) đo trên bộ dữ liệu cùng phân phối với tập train. Người già đi chậm trong bệnh viện Việt Nam là phân phối khác. C8 cho thấy model nhỏ giảm mạnh độ chính xác.
3. Nhiều bài chỉ 1 đến 5 người đi thử. Mình cũng sẽ chỉ có vài người. Ghi rõ cỡ mẫu khi báo số.

## 5. Quy trình thử nghiệm, từng bước

Nguyên tắc chung:
- Mọi phương pháp chạy trên **cùng một bộ file phyphox**. Lúc đi chỉ ghi phyphox, không chạy định vị trên web.
- **Chốt luật quyết định trước khi chạy** (bước 6). Không đổi luật sau khi thấy kết quả.
- **Tách dữ liệu chỉnh tham số và dữ liệu chấm điểm.** Không xem tập chấm điểm khi đang chỉnh.
- Mỗi lần chỉ đổi một khối so với E0. Không gộp nhiều thay đổi rồi đo chung.
- Không gọi model trả phí (Codex). Mọi bước chạy trên máy, không tốn credit.

Code: `experiments/denoise/`. Lệnh cho từng bước nằm ở `experiments/denoise/README.md`, mục "Quy trình từ lúc có dữ liệu tới con số cuối": tạo tuyến (`routes/make_route.js`), kiểm tra lượt đi (`check`), chỉnh tham số (`tune`), chạy hết (`run_all`), so sánh theo luật ở bước 6 (`compare`). Kết quả ra `experiments/denoise/artifacts/`.

### Bước 1. Chuẩn bị phyphox

1. Cài thí nghiệm `PDR` theo `07_field_survey/huong_dan_do_di_chuyen.md` mục 2: 100 Hz, Linear Acceleration, Gyroscope, Gravity, Magnetometer, Pressure.
2. Gia tốc có trọng lực (thứ web nhận qua `devicemotion`) = Linear Acceleration + Gravity. Script tự cộng, không cần bật thêm cảm biến.
3. Ghi lại tên máy. Tần số thật của từng cảm biến lấy từ file CSV, không tin con số đã đặt.

### Bước 2. Chọn chỗ đi và tuyến

| Bộ | Chỗ | Tuyến | Dùng cho |
|---|---|---|---|
| Bộ chỉnh (tune) | Tòa nhà bất kỳ | T1: đoạn thẳng 20 m đã đo bằng thước hoặc đếm gạch, đi rồi quay lại. T2: chữ L. T3: vòng chữ nhật khép kín, về đúng điểm đầu | Chỉnh tham số, gỡ lỗi script. Đếm bước, dài bước, phát hiện rẽ |
| Bộ chấm (test) | Hoàn Mỹ | 2 đến 3 tuyến có trên bản đồ, mỗi tuyến ít nhất 3 góc rẽ. Ít nhất 1 tuyến đi qua chỗ nhiễu từ (cạnh thang máy, phòng máy). 1 tuyến có đoạn cố ý đi lệch khỏi tuyến | Số cuối cùng. Lọc nhiễu hướng, khớp bản đồ |

- Mỗi tuyến: ít nhất 3 lượt mỗi người, ít nhất 2 người, chiều cao khác nhau. Ước tính khoảng 18 file mỗi bộ.
- Thêm 1 lượt đi chậm và 1 lượt có dừng giữa đường, nếu kịp.

### Bước 3. Cách đi mỗi lượt (mốc chuẩn)

1. Đứng ở điểm đầu. Bấm Start. **Đứng yên 10 giây** để script ước lượng sai lệch con quay.
2. Gõ máy 2 lần. Đây là mốc 0.
3. Cầm máy như lúc nhìn màn hình chỉ đường, đi bình thường.
4. Tại mỗi góc rẽ và mỗi mốc đã chọn: gõ 2 lần, không cần dừng.
5. Tới đích: gõ 2 lần, đứng yên 5 giây, bấm Stop.
6. Ghi một dòng vào `route.txt` cạnh file: mã tuyến, danh sách mốc theo thứ tự (mã góc hoặc mã phòng trên bản đồ), người đi, chiều cao, cách cầm, máy, ghi chú (gõ thiếu, gõ nhầm).
7. Trên đoạn thẳng đã đo của bộ chỉnh: một người đi theo đếm số bước bằng tay. Ghi vào `route.txt` dạng `steps_counted: <mốc đầu>,<mốc cuối>,<số bước>`, ví dụ `steps_counted: 0,1,31`.
8. Export CSV, lưu Drive, tải về `data/<nơi>/walks/` theo `data/README.md`.

### Bước 4. Dựng dữ liệu chuẩn (script, làm một lần)

1. Đọc file, tìm cú gõ (đã có trong `pdr_phyphox.py`). Số cú gõ phải khớp số mốc trong `route.txt`, lệch thì đánh dấu file để người xem lại, không tự đoán.
2. Mỗi mốc: thời điểm (từ cú gõ) và vị trí thật (tọa độ trên bản đồ đổi sang mét, hoặc mét đo tay ở bộ chỉnh).
3. Mỗi đoạn giữa 2 mốc: chiều dài thật, hướng thật (hướng hành lang).
4. Đánh dấu vùng nhiễu từ: độ lớn từ trường lệch quá 10 µT so với trung vị lúc đứng yên đầu lượt. Ngưỡng 10 µT là núm chỉnh, ghi lại giá trị đã dùng.
5. Ghi danh sách file vào 2 tập: `tune` và `test`. Chốt danh sách trước bước 7.

### Bước 5. Công cụ chạy lại (replay harness)

1. Script Node đọc file phyphox, phát lại mẫu đúng như trình duyệt đưa cho `pdr.js`:
   - gia tốc có trọng lực khoảng 60 Hz cho `stepDetector`,
   - hướng la bàn (từ kế bù nghiêng bằng trọng lực) và góc yaw con quay (tích phân quanh trục trọng lực) mỗi 0,25 giây cho `headingFusion`.
2. Mỗi biến thể là một hàm thay một khối trong `pdr.js`. Chạy trên cùng file, ra quỹ đạo (thời gian, vị trí, hướng) và các sự kiện (rẽ, rời tuyến).
3. Phương pháp viết bằng Python (VQF, RoNIN) xuất chuỗi hướng hoặc vận tốc ra CSV. Harness đọc CSV đó thay cho khối tương ứng.
4. **Kiểm tra harness trước khi dùng:** E0 chạy lại phải cho số bước và hình quỹ đạo khớp với `pdr_phyphox.py` trên cùng file. Không khớp thì sửa harness trước, chưa so gì cả.

### Bước 6. Chỉ số và luật quyết định (chốt trước khi chạy)

| Chỉ số | Cách tính | Vai trò |
|---|---|---|
| Sai vị trí tại mốc | Khoảng cách từ chấm lúc gõ tới mốc thật, mét, p75 và trung bình | **Chỉ số chính** |
| Độ giật | Bước nhảy vị trí giữa 2 lần cập nhật, p95, mét. Số lần rời tuyến oan | Chỉ số chính cho chấm nhảy |
| Sai hướng | Hướng ước lượng so với hướng hành lang mỗi đoạn, trung bình và p95, độ. Tách riêng đoạn trong vùng nhiễu từ | Phụ |
| Sai đếm bước | So với đếm tay, % | Phụ |
| Sai quãng | Quãng mỗi đoạn so với chiều dài thật, % | Phụ |
| Phát hiện rẽ | Tỉ lệ bỏ sót và báo nhầm, so với cú gõ ở góc | Phụ, riêng E1 |
| Chi phí | Thời gian xử lý mỗi mẫu, kích thước model | Ràng buộc |

Tên cột tương ứng trong `metrics.csv` của mọi hướng: xem `experiments/denoise/README.md`, mục "Chỉ số".

Luật nhận một phương pháp (đề xuất, chốt lại trước bước 7):
- Chỉ số chính tốt hơn E0 ít nhất 10%,
- khoảng tin cậy 95% của mức chênh (bootstrap theo từng lượt đi, so theo cặp cùng file) không chứa 0,
- không chỉ số phụ nào xấu đi quá 10%,
- chạy kịp realtime trên điện thoại: dưới 5 ms mỗi lần cập nhật cho bản web.

Cỡ mẫu nhỏ (vài chục lượt) thì khoảng tin cậy rộng. Báo kèm số lượt và số người, không làm tròn kết luận.

### Bước 7. Chạy E0 (hệ hiện tại)

1. Chạy E0 trên tập `tune`, xem quỹ đạo vẽ chồng lên bản đồ, sửa lỗi harness nếu có.
2. Chạy E0 trên tập `test` một lần. Ghi vào mục 6.

### Bước 8. Chạy từng biến thể

Mỗi biến thể: chỉnh tham số trên `tune` bằng dò lưới, **cùng số lần chạy cho mọi biến thể** (ví dụ 50 lần). Chọn bộ tốt nhất, chạy `test` đúng một lần, áp luật ở bước 6.

| Mã | Thay khối nào | Việc riêng |
|---|---|---|
| E1 | Nhận rẽ trong `tracker` | HMM 2 trạng thái (đi thẳng, đang rẽ) trên tốc độ quay yaw. Đo bỏ sót và báo nhầm so với cú gõ ở góc, rồi đo ảnh hưởng tới vị trí |
| E2 | Đi tự do khi lệch tuyến | Lọc hạt: hạt đi xuyên tường bị loại, dùng tường và hành lang từ JSON bản đồ. Đo trên tuyến có đoạn cố ý đi lệch |
| E3 | `stepLearner` | Thêm EMA cho hệ số `k`. Đo sai quãng và sai vị trí |
| E4 | `headingFusion` | E4a: EKF có trạng thái sai lệch từ kế. E4b: VQF (thư viện `vqf`, Python). Báo sai hướng riêng cho đoạn trong vùng nhiễu từ |
| E5 | Cổng 25° trong `headingFusion` | Gán nhãn nhiễu từ từ bước 4.4. Bắt đầu bằng bộ phân loại đơn giản (ngưỡng, SVM), CNN chỉ khi đơn giản không đủ. Kiểm chéo bỏ từng lượt đi (leave-one-walk-out) |
| E6 | Cả khối bước + hướng | RoNIN pretrained, chạy offline. Lấy hướng máy từ VQF. Kiểm tra giấy phép mã nguồn trước khi dùng. Đổi tần số mẫu về đúng mức model cần |
| E7 | Cách chỉnh tham số | RL chọn bộ núm (`GATE_DEG`, `COMPASS_GAIN`, `ROUTE_GAIN`, ngưỡng bước), thưởng = âm chỉ số chính trên `tune`. So với dò lưới cùng số lần chạy. Chỉ làm khi đủ dữ liệu |

### Bước 9. Gộp các biến thể thắng

1. Gộp các biến thể đạt luật ở bước 6 vào một cấu hình.
2. Chạy lại trên `test`, vì các cải thiện có thể chồng lên nhau không cộng dồn.
3. Ghi bảng cuối vào mục 6. Chỉ số đã đo mới được đưa vào `01_product/pitch_dinh_vi.md`.

### Bước 10. Kiểm tra trên điện thoại thật

Đưa cấu hình thắng vào `pdr.js` và app Android. Đi lại 1 tuyến Hoàn Mỹ bằng web app, bật quay màn hình điện thoại. Tại mỗi mốc dừng 2 giây để tìm lại được trong video. Đọc vị trí chấm tại mỗi mốc từ video, so với số offline. Lệch nhiều thì harness chưa mô phỏng đúng trình duyệt, quay lại bước 5.

## 6. Kết quả đo của team

Điền sau bước 7 (E0), bước 8 (từng biến thể) và bước 9 (cấu hình gộp).

**Lượt thật đầu tiên (2026-10-04, Dương, cao 1,60 m, tầng 1, Phòng tán sỏi tới Cấp cứu B, 37 m, Samsung SM-M146B).** Một lượt, chưa đủ để so các phương pháp. Đã thấy:
- Dò cú gõ cũ (gia tốc tuyến tính đã hạ về 100 Hz, ngưỡng 12 m/s²) không thấy mốc nào. Đã sửa: dò trên Accelerometer gốc 496 Hz, trừ trung vị chạy 100 ms, ngưỡng 8 m/s². Tìm đủ 3 mốc.
- E0 với `north_deg = 300` (hướng bắc của tòa nhà, Dương xác nhận lại 2026-10-04): sai hướng trung bình 89°, sai tại mốc góc 22,9 m, chấm rời tuyến. Nguyên nhân: nhiễu từ rất mạnh trên tuyến. Góc nghiêng từ trường -15° ở điểm đầu (Trái Đất ở TP.HCM khoảng +10°), 45° ở đoạn 2; độ lớn 17 đến 55 µT. La bàn tính từ từ kế và hướng do điện thoại tự tính (`Orientation.csv`) lệch nhau khoảng 118°. Con quay đo cú rẽ phải khoảng 90° sạch. Nguồn nghi ngờ: máy tán sỏi ở điểm đầu, cụm thang máy ở đoạn 2.
- Vì sao E0 hỏng: `headingFusion` đặt hướng ban đầu từ 8 mẫu la bàn đầu tiên. La bàn ở điểm đầu sai khoảng 100°, cổng 25° sau đó chặn các mẫu la bàn tốt, kéo theo tuyến chỉ chạy khi lệch dưới 20°. Đây là trường hợp nhiễu đúng mục tiêu của các thử nghiệm.
- Đã chuyển tuyến của lượt này sang `routes/ktx_ah_L.json` (lượt đi ở KTX khu A tòa AH, không phải Hoàn Mỹ). Hướng tòa nhà đo trên ảnh vệ tinh: KTX 32,5°, Hoàn Mỹ 47,9° (chênh 15,4°). Chiều dài 2 đoạn ước từ số bước vì chưa đo thước, nên sai vị trí chỉ để tham khảo (`compare` ghi n/a).
- Rà công bằng (2026-10-04) và sửa: (1) hướng do phương pháp tự đưa vào trước đây không được kéo theo tuyến như E0, nay được kéo giống hệt; (2) RoNIN trước dùng hướng có từ kế, nay dùng hướng không từ kế như bài gốc, hướng ban đầu từ la bàn 2 giây đầu như E0; (3) sai hướng mỗi đoạn chỉ tính 70% giữa đoạn; (4) lọc hạt không chấm khi tuyến không có tường; (5) ghi rõ E1, E3, EKF, E5 là biến thể của team, không phải thuật toán trong bài (bảng ở `experiments/denoise/README.md`).
- Sau khi sửa: mọi hướng vẫn sai hướng khoảng 100° trên lượt này, vì đều lấy hướng ban đầu từ la bàn bị nhiễu ở điểm đầu. Một lượt, chưa kết luận được hướng nào tốt hơn.
- 76 bước cho 36,5 m theo bản đồ (khoảng 0,48 m mỗi bước), quãng ước lượng dài hơn bản đồ khoảng 22%. Chưa tách được do bước hay do tỉ lệ bản đồ (sai khoảng 10%). Cần đếm bước tay ở các lượt sau.

| Mã | Ngày | Dữ liệu (lộ trình, số lượt, số người) | Sai hướng | Sai đếm bước | Sai vị trí tại mốc | Độ giật p95 | Kết luận |
|---|---|---|---|---|---|---|---|
| E0 | 2026-10-04 | KTX tòa AH, đi thẳng 47,4 m rồi quay về, 4 lượt, 1 người, cầm tay, đi tự nhiên | 7,9° | chưa đếm | p75 26,4 m | 0,78 m | Quãng ước lượng 73,4 m mỗi đoạn so với 47,4 m (dư 55%), vượt điểm quay đầu, rời tuyến |
| E1 hmm / thr | như trên | như trên | 9,5° | | p75 26,8 m | 0,78 m | Không hơn E0 |
| E3 step_ema | như trên | như trên | 7,9° | | p75 26,4 m | 0,78 m | Như E0 (không có góc rẽ trên tuyến để học bước) |
| E4 EKF / VQF | như trên | như trên | 8,0° / 8,2° | | p75 26,4 m | 0,78 m | Như E0. Hướng không phải lỗi chính ở lượt này |
| E5 mag_detect | như trên | như trên | 9,7° | | p75 26,4 m | 0,78 m | Không hơn E0 |
| E6 RoNIN | như trên | như trên | 1,2° | | p75 0,0 m (bị kẹp theo tuyến, xem dưới) | 0,59 m | Quãng 54,2 m mỗi đoạn (dư 14%), không rời tuyến. Chậm hơn E0 khoảng 370 lần |
| E2 | | | | | | | Không chấm: tuyến không có tường |

Đọc bảng (2026-10-04):
- Sai vị trí 0,0 m của RoNIN là do bám tuyến: quãng dư dưới 10 m thì chấm đứng chờ ở điểm quay đầu và bị kẹp ở đích. Cột phân biệt thật là sai quãng: RoNIN 14% so với E0 55%.
- Kết luận phụ thuộc cỡ gạch "khoảng 30 cm". Gạch 35 cm thì E0 dư 33%, RoNIN dư 2%. Gạch 40 cm thì E0 dư 16%, RoNIN thiếu 14%. Cần đo một viên gạch bằng thước để chốt.
- E0 dư quãng vì chiều dài bước mặc định 0,68 m với người cao 1,60 m đi khoảng 0,83 m/s (bước thật khoảng 0,47 m), và tuyến không có góc rẽ trước điểm quay đầu nên `stepLearner` chưa kịp học. Lượt đi chậm đếm gạch (16-18-31) cho cùng kết luận mạnh hơn: E0 dư 139%, RoNIN 18%.
- Các phương pháp chỉ thay phần hướng (E1, E4, E5) không giúp gì ở đây, vì la bàn đủ tốt (sai khoảng 8°) và lỗi chính nằm ở quãng.
- 4 lượt, 1 người, 1 hành lang: là bằng chứng ban đầu, chưa phải kết quả có khoảng tin cậy. Số trong bảng chạy lại trên code đã commit `cefb1db` (không `-dirty`), ra đúng như trên. Bảng đầy đủ: `experiments/denoise/artifacts/compare/20261004-170512_test/` (không commit, chạy lại bằng `run_all --split test --ronin true`).
- Hình minh họa: `experiments/denoise/artifacts/figures/` (fig1 quãng mỗi đoạn, fig2 sai hướng, fig3 sai quãng, fig4 chi phí, fig5 quãng theo thời gian, fig6 góc nghiêng từ trường của lượt đầu so với lượt khép vòng).
- Lỗi đã sửa trong lần này: EKF trước đặt hướng ban đầu từ một mẫu la bàn đầu tiên (mẫu hỏng, lệch 180°), nay lấy trung bình 2 giây đầu như các hướng khác.

### Tách riêng phần đóng góp của RoNIN (2026-10-04)

Câu hỏi: con số tốt của E6 có nhờ phần bám tuyến của ta không, và có nên làm như paper RoNIN (không bản đồ) không. Paper RoNIN lúc chấm điểm lấy điểm và hướng xuất phát từ hệ đo chuẩn, không dùng bản đồ, hiệu chỉnh sai lệch gyro khi đặt máy yên. ATE của RoNIN ResNet trên bộ của họ: 3,54 m (người đã gặp), 5,14 m (người mới), lượt 4 đến 10 phút. Ta chạy lại 4 lượt test, cùng model, đổi 3 thứ. Script: `experiments/denoise/ronin/ablation.py`.

| Cấu hình | Sai ở điểm quay đầu | Sai lúc về đích | Sai hướng |
|---|---|---|---|
| E6 như app (bám tuyến, la bàn, trừ sai lệch gyro) | 0,0 m (bị kẹp) | 0,0 m (bị kẹp) | 1,2° |
| Tự do, la bàn, trừ sai lệch gyro | 14,1 m | 7,8 m | 17,3° |
| Tự do, hướng từ đoạn đường đầu | 7,7 m | 7,8 m | 6,6° |
| Tự do, la bàn, không trừ sai lệch gyro | 10,2 m | 3,1 m | 7,9° |
| Bám tuyến, la bàn, không trừ sai lệch gyro | 0,0 m (bị kẹp) | 0,0 m (bị kẹp) | 0,6° |
| E0 tự do (so sánh) | 27,1 m | 24,3 m | 9,0° |

Trung bình 4 lượt, đoạn đi 47,4 m rồi quay về. "Tự do" = chỉ cộng dồn vận tốc từ điểm đầu, không kéo về tuyến (đúng setup paper). Sai quãng không đổi ở mọi cấu hình RoNIN (dư 14%), vì quãng không phụ thuộc hướng.

Đọc bảng:
- **Không có tuyến, RoNIN vẫn hơn E0 rõ:** sai lúc về đích 3 đến 8 m so với 24 m.
- **Sai ở điểm quay đầu phần lớn là sai quãng:** dư 14% của 47,4 m là khoảng 6,8 m dọc theo hướng đi. Bám tuyến không sửa được loại sai này; chỉ khúc cua có độ dài đã biết mới sửa được. Con số 0,0 m khi bám tuyến là do chấm bị kẹp ở mốc, không phải do RoNIN đúng tuyệt đối.
- **Không nên trừ sai lệch gyro từ lúc người dùng cầm máy đứng chờ.** 8 giây đầu máy rung 2 đến 5 °/s vì cầm tay. Trung bình đoạn đó (0,1 đến 0,5 °/s) là chuyển động tay, không phải sai lệch cảm biến. Trừ đi làm hướng trôi thêm: sai lúc về đích 7,8 m so với 3,1 m khi không trừ. Gyro điện thoại đã được hệ điều hành hiệu chỉnh. Web và backend hiện không trừ là đúng. E6 trong bảng chính vẫn để mặc định có trừ (giữ để so với số cũ).
- **Lấy hướng từ đoạn đường đầu thay la bàn** giảm sai hướng từ 17,3° xuống 6,6° khi không bám tuyến. Đúng với giả định người dùng bắt đầu đi dọc đoạn đầu. Đáng thử trên lượt có la bàn nhiễu lúc khởi đầu.
- **Chưa đo được:** chỉ chặn tường, không kéo về tuyến (tuyến KTX không có tường); và lượt có khúc cua. 4 lượt đều là hành lang thẳng, 1 người.
- **Chốt:** giữ nguyên cách app đang chạy (bám tuyến, la bàn cộng 300°, không trừ sai lệch gyro), trùng cấu hình tốt nhất trong bảng. Ngày 2026-10-04 Dương thử chế độ RoNIN trên điện thoại thật: chấm bám khá tốt (đánh giá bằng mắt, chưa có số đo).

## Nguồn

1. Robust Determination of Smartphone Heading by Mitigation of Magnetic Anomalies, NAVIGATION 71(1), 2024. https://navi.ion.org/content/71/1/navi.632
2. Zhu và cộng sự, Improving Indoor PDR for Smartphones under Magnetic Interference Using Deep Learning, Sensors 23(23):9348, 2023. https://www.mdpi.com/1424-8220/23/23/9348
3. Laidig, Seel, VQF: Highly Accurate IMU Orientation Estimation with Bias Estimation and Magnetic Disturbance Rejection, Information Fusion 91, 2023. https://arxiv.org/abs/2203.17024
4. Enhancing real-time heading estimation for pedestrian navigation via deep learning and smartphone embedded sensors, Scientific Reports, 2025. https://pmc.ncbi.nlm.nih.gov/articles/PMC12391363/
5. An Improved Heuristic Drift Elimination Method for Indoor Pedestrian Positioning, Sensors 18(6):1874, 2018. https://www.mdpi.com/1424-8220/18/6/1874
6. Brajdic, Harle, Walk Detection and Step Counting on Unconstrained Smartphones, UbiComp 2013.
7. Motion-State-Aware Adaptive Step-Length Smartphone PDR for GPS-Denied Pedestrian Localization, Sensors, 2026. https://pmc.ncbi.nlm.nih.gov/articles/PMC13468752/
8. Step-Detection and Adaptive Step-Length Estimation for PDR at Various Walking Speeds Using a Smartphone, Sensors, 2016. https://pmc.ncbi.nlm.nih.gov/articles/PMC5038701/
9. Klein, Asraf, StepNet: Deep Learning Approaches for Step Length Estimation, IEEE Access, 2020. https://www.researchgate.net/publication/341262097
10. Smartphone-Based 3D Indoor Pedestrian Positioning through Multi-Modal Data Fusion, Sensors 19(20):4554, 2019. https://pmc.ncbi.nlm.nih.gov/articles/PMC6832213/
11. A Hybrid Indoor Localization and Navigation System with Map Matching for Pedestrians Using Smartphones, Sensors, 2015. https://pmc.ncbi.nlm.nih.gov/articles/PMC4721747/
12. Learnable Spatio-Temporal Map Embeddings for Deep Inertial Localization, arXiv 2211.07635, 2022. https://arxiv.org/abs/2211.07635
13. Park và cộng sự, Detection of Pedestrian Turning Motions to Enhance Indoor Map Matching Performance, arXiv 2309.01405, 2023. https://arxiv.org/abs/2309.01405
14. A Context-Recognition-Aided PDR Localization Method Based on the Hidden Markov Model, Sensors 16(12):2030, 2016. https://doi.org/10.3390/s16122030
15. Herath, Yan, Furukawa, RoNIN: Robust Neural Inertial Navigation in the Wild, ICRA 2020. https://arxiv.org/abs/1905.12853
16. EqNIO: Subequivariant Neural Inertial Odometry, arXiv 2408.06321, 2024. https://arxiv.org/abs/2408.06321
17. IONext: Unlocking the Next Era of Inertial Odometry, arXiv 2507.17089, 2025. https://arxiv.org/abs/2507.17089
18. Saha và cộng sự, TinyOdom: Hardware-Aware Efficient Neural Inertial Navigation, ACM IMWUT, 2022. https://pmc.ncbi.nlm.nih.gov/articles/PMC10957141/
19. Gao và cộng sự, RL-AKF: An Adaptive Kalman Filter Navigation Algorithm Based on Reinforcement Learning for Ground Vehicles, Remote Sensing 12(11):1704, 2020.
20. Hybrid Indoor Localization via Reinforcement Learning-based Information Fusion, arXiv 2210.15132, 2022. https://arxiv.org/abs/2210.15132
21. Learning Adaptive Parameter Policies for Nonlinear Bayesian Filtering, arXiv 2603.19910, FUSION 2026. https://arxiv.org/abs/2603.19910
22. Chen, Pan, Deep Learning for Inertial Positioning: A Survey, arXiv 2303.03757, 2023. https://arxiv.org/abs/2303.03757
23. Klein, Pedestrian Inertial Navigation: An Overview of Model and Data-Driven Approaches, arXiv 2407.21676, 2024. https://arxiv.org/abs/2407.21676
