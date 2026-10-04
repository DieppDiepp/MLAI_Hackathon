# experiments/denoise: thử nghiệm giảm nhiễu định vị

Code cho quy trình ở `_context/05_research/giam_nhieu_dinh_vi.md` mục 5. Mỗi hướng tiếp cận một thư mục, chạy độc lập, cùng một bộ chỉ số. Mọi kết quả ra `artifacts/`, mỗi hướng một thư mục con. Không gọi model trả phí.

## Quy trình từ lúc có dữ liệu tới con số cuối

Mọi lệnh chạy từ gốc repo.

**1. Tạo file tuyến trước khi đi** (một lần cho mỗi tuyến):

```
node experiments/denoise/routes/make_route.js --list tang-4                       # xem mã phòng
node experiments/denoise/routes/make_route.js t4_here_412 tang-4@here tang-4:0   # tạo routes/t4_here_412.json
```

Lệnh in ra danh sách mốc cần gõ máy (điểm đầu, từng góc rẽ kèm số mét và hướng rẽ, đích). Mang danh sách này theo khi đi. `tang-4@here` là ghim "Bạn ở đây" của tầng, `tang-4@512,300` là một điểm trên bản đồ (pixel), `tang-4:12` là phòng số 12. Mỗi tuyến chỉ một tầng.

Tòa nhà bất kỳ (không có trong bản đồ): chép `routes/example_L.json`, sửa `pts_m`, `marks` theo số đo thước, `north_deg` = số la bàn khi quay mặt về hướng "lên" của khung tọa độ bạn tự đặt.

**2. Đi đo** theo bước 3 của tài liệu: đứng yên 10 giây, gõ mạnh 2 hoặc 3 cái vào lưng máy ở mỗi mốc, mỗi lượt một bản ghi phyphox. Bật cảm biến Accelerometer: cú gõ được dò trên file này ở tần số gốc (lượt đầu tiên, máy Samsung SM-M146B: cú gõ 16 đến 36 m/s², bước chân tối đa 4,3 m/s²).

**3. Chép dữ liệu** vào `data/` theo `data/README.md`, mỗi lượt một thư mục chứa các file CSV của phyphox (giải nén zip) và `route.txt`:

```
route: t4_here_412
walker: duong
hold: reading
steps_counted: 0,1,31        # không bắt buộc: đếm tay 31 bước từ mốc 0 tới mốc 1; nhiều đoạn ngăn bằng ;
```

**4. Kiểm tra từng lượt:**

```
uv run python -m experiments.denoise.check data/hoanmy_thuduc/floors/T4/walks/walk01 data/...
```

In cảm biến tìm thấy và tần số thật, kiểm tra 8 giây đầu có đứng yên, độ lớn từ trường, số mốc tìm thấy so với tuyến. Vẽ đồ thị vào `artifacts/check/<lượt>.png`. Nếu số mốc lệch: mở đồ thị, đọc thời điểm các cú gõ, ghi vào `route.txt` một trong hai dòng sau rồi chạy lại `check`:

```
tap_height: 6                # ngưỡng cú gõ (m/s²), mặc định 8: hạ xuống khi gõ nhẹ bị sót, tăng khi bước chân bị tính là gõ
marks_t: 9.2, 31.0, 58.4     # thời điểm từng mốc (giây) đọc trên đồ thị, bỏ qua dò cú gõ
```

**5. Chia tập** trong `splits.json`: lượt dùng chỉnh tham số vào `tune`, lượt chấm điểm vào `test`. Một lượt chỉ được nằm ở một tập (script chặn nếu trùng). Đường dẫn tính từ gốc repo hoặc tuyệt đối.

**6. Chạy E0 trên `tune`, xem quỹ đạo, rồi chỉnh tham số từng hướng** (cùng ngân sách 27 lần chạy mỗi hướng):

```
uv run python -m experiments.denoise.baseline.run --split tune
uv run python -m experiments.denoise.tune kalman --algo ekf --final true
uv run python -m experiments.denoise.tune kalman --algo vqf --final true
uv run python -m experiments.denoise.tune hmm_turn --detector hmm --final true
uv run python -m experiments.denoise.tune hmm_turn --detector thr --final true
uv run python -m experiments.denoise.tune particle_filter --final true
uv run python -m experiments.denoise.tune step_ema --final true
uv run python -m experiments.denoise.tune mag_detect --final true
uv run python -m experiments.denoise.rl.run --final true                      # E7, lâu nhất
```

`--final true`: chạy bộ tham số tốt nhất một lần trên `test`, lưu vào `artifacts/<hướng>_tuned/`.

**7. Chạy mọi hướng với tham số mặc định trên `test` và so sánh:**

```
uv run python -m experiments.denoise.run_all --split test
```

`run_all` chạy E0 và mọi hướng, rồi gọi `compare`. Chạy riêng `compare` bất cứ lúc nào:

```
uv run python -m experiments.denoise.compare --split test
```

`compare` lấy lần chạy mới nhất của mỗi hướng trên tập đó (cả bản `_tuned`), so với E0 theo luật ở bước 6 của tài liệu (cải thiện ít nhất 10%, khoảng tin cậy 95% bootstrap theo lượt không chứa 0, không chỉ số phụ nào xấu đi quá 10%). Kết quả `artifacts/compare/<ngày-giờ>_<tập>/comparison.md`, chép vào mục 6 của tài liệu.

**8. Commit code trước khi lấy số cuối.** Lần chạy trên code chưa commit có đuôi `-dirty`, `compare` cảnh báo. Số dùng để báo cáo phải chạy trên code đã commit.

## Cấu trúc

| Đường dẫn | Mã | Nội dung |
|---|---|---|
| `common/data.py` | | Đọc CSV phyphox (tự dựng gia tốc tuyến tính và trọng lực nếu máy chỉ có Accelerometer), dò cú gõ, dựng đầu vào giống trình duyệt |
| `common/metrics.py` | | Bộ chỉ số chung |
| `common/run.py` | | Vòng chạy, đo thời gian, lưu kết quả, giao diện dòng lệnh chung |
| `common/replay.js` | | Chạy lại `src/web/pdr.js` trong Node, nối giống `src/web/app.js` |
| `baseline/` | E0 | Hệ hiện tại, giữ nguyên `pdr.js` |
| `hmm_turn/` | E1 | Phát hiện rẽ `--detector hmm` hoặc `thr`. Lúc đi thẳng giữ hướng ở trung bình chạy, lúc rẽ cho qua. Không nhìn trước dữ liệu |
| `particle_filter/` | E2 | Lọc hạt, hạt đi vào phòng bị loại (phòng lấy từ file tuyến) |
| `step_ema/` | E3 | Hệ số bước `k` cập nhật kiểu EMA (`learner_ema.js` thay `PDR.stepLearner`) |
| `kalman/` | E4 | `--algo ekf`: Kalman 2 trạng thái (hướng, sai lệch con quay), cổng chi bình phương. `--algo vqf`: thư viện VQF |
| `mag_detect/` | E5 | Luật phát hiện nhiễu từ (độ lớn, góc nghiêng so với lúc đứng yên đầu lượt), bỏ mẫu la bàn nhiễu rồi chạy EKF |
| `ronin/` | E6 | Mạng RoNIN ResNet pretrained (cài thêm, xem dưới) |
| `rl/` | E7 | Dò lưới và REINFORCE chỉnh 4 tham số của `pdr.js`, cùng số lần chạy |
| `routes/` | | File tuyến JSON, `make_route.js`, mẫu `example_L.json` |
| `check.py`, `tune.py`, `run_all.py`, `compare.py` | | Bước 4, 6, 7 ở trên |
| `splits.json` | | Tập `tune` và `test`. Đang trống |
| `test_smoke.py` | | `uv run pytest experiments/denoise`: mọi hướng, cả quy trình từ CSV tới bảng so sánh, và `make_route.js` |

Mỗi `run.py` có cùng hình dạng (`NAME`, `DEFAULTS`, `grid(p)`, `track(walk, out, **params)`), nên `tune.py` và `run_all.py` dùng chung. `--help` liệt kê tham số của từng hướng.

## Công bằng giữa các hướng và mức độ giống bài báo

Mọi hướng nhận **cùng thông tin**: cùng file cảm biến, cùng hướng la bàn trong 2 giây đầu để đặt hướng ban đầu (giống app), cùng tuyến, cùng bộ đếm bước (trừ RoNIN, vì RoNIN tự đoán vận tốc), cùng phép kéo hướng theo tuyến của app (`alignTo`: hệ số 0,1, chỉ khi lệch dưới 20°; `common/replay.js` áp cho cả hướng do phương pháp tự đưa vào). Lọc hạt cần tường: tuyến không có `rooms` thì bỏ qua, không chấm.

| Hướng | So với nguồn | Ghi chú |
|---|---|---|
| E0 baseline | Chính là `src/web/pdr.js` | Đầu vào trình duyệt dựng lại từ cảm biến thô (`web_inputs`) |
| E1 hmm_turn | **Biến thể của team**, không phải thuật toán của bài C4 | Bài gom bước thành khối bằng lọc thông dải, chia hướng 8 vùng 45°, dùng bảng xác suất học từ 159 lượt của họ. Quy tắc "P(ở lại) < 0,5" của bài không đủ rõ để tái tạo. Số 5,14% / 2,00% của bài không áp được cho bản này |
| E2 particle_filter | Ý tưởng giống C1 (hạt vào phòng bị loại) | Thông số nhiễu là của team. Chỉ chạy khi tuyến có tường |
| E3 step_ema | **Biến thể của team**, lấy ý từ B2 | B2 chỉnh hệ số Weinberg ở mỗi bước, có bộ phân loại trạng thái học từ 23 người. Team không có dữ liệu đó |
| E4 kalman_vqf | **Giống nguồn**: thư viện chính thức của tác giả A3, thiết lập mặc định | Bật sẵn loại nhiễu từ |
| E4 kalman_ekf | **Kalman tối giản của team**, không phải bộ lọc của A1 | A1 có thêm trạng thái sai lệch từ kế, team chưa tái tạo. EKF thua không nói gì về A1 |
| E5 mag_detect | **Luật của team**, không phải CNN + SVM của A2 | A2 cần dữ liệu có nhãn nhiễu từ |
| E6 ronin | **Giống nguồn** ở model và tiền xử lý: hướng máy không dùng từ kế (như game rotation vector), bỏ sai lệch con quay lúc đứng yên, 200 Hz, cửa sổ 200 mẫu | Khác nguồn: hướng ban đầu trong bài lấy từ đáp án (`init_rotor`), ở đây lấy từ la bàn 2 giây đầu như E0; không có bước hiệu chỉnh gia tốc kế riêng cho từng máy |
| E7 rl | REINFORCE và dò lưới của team, cùng số lần chạy | Không có bài báo tham chiếu cho PDR điện thoại (mục 3.D tài liệu) |

Thua hay thắng của một **biến thể của team** chỉ nói về biến thể đó, không dùng để kết luận về phương pháp trong bài báo.

## Chỉ số (giống nhau cho mọi hướng)

`metrics.csv` một dòng mỗi lượt, `errors.csv` từng sai số tại mốc, `summary.json` số gộp (sai vị trí p75 gộp mọi mốc, các cột khác trung bình theo lượt).

| Cột | Ý nghĩa |
|---|---|
| `pos_err_p75_m`, `pos_err_mean_m` | Sai vị trí tại mốc, mét. **Chỉ số chính** |
| `jump_p95_m`, `off_route_events` | Độ giật của chấm, số lần rời tuyến |
| `heading_err_mean_deg`, `heading_err_p95_deg` | Sai hướng mỗi đoạn giữa 2 mốc |
| `leg_dist_err_pct` | Sai quãng mỗi đoạn, % (bỏ đoạn dưới 2 m) |
| `step_count_err_pct` | Sai đếm bước so với đếm tay, % (cần `steps_counted`). Bỏ trống với RoNIN |
| `cost_us_per_sample` | Thời gian xử lý mỗi mẫu, micro giây (vòng JS cộng phần Python). Đo trên laptop, chỉ để so các hướng |
| cột riêng | `hmm_turn`: `turn_missed`, `turn_false`. `mag_detect`: `disturbed_pct` |

## Kết quả (artifacts, không commit)

```
artifacts/<hướng>/<ngày-giờ>_<git commit>[-dirty]/
  config.json    hướng, tham số, tập, danh sách lượt, commit: đủ để chạy lại
  metrics.csv, errors.csv, summary.json
  walks/<lượt>/  inputs.csv, route.json, heading.csv, steps.csv (nếu có), track.csv, fused.csv, timing.json
artifacts/tune_<hướng>/...   trials.csv, best.json
artifacts/rl/...             trials.csv, best.json
artifacts/compare/...        comparison.csv, comparison.md
artifacts/check/<lượt>.png
```

Ngoại lệ được commit: `artifacts/figures/`, hình tổng kết lượt thử nghiệm 2026-10-04 (quãng mỗi đoạn, sai hướng, sai quãng, chi phí, quãng theo thời gian, góc nghiêng từ trường). Vẽ từ lần chạy `cefb1db`.

Tái lập: checkout đúng commit trong `config.json`, chạy lại với cùng tham số. Lọc hạt, chỉnh tham số, RL, bootstrap đều có `seed` cố định.

## RoNIN (E6)

Mọi thứ nằm trong `ronin/`, không đọc file nào ngoài repo.

1. `torch` nằm trong nhóm tùy chọn `ronin` của `pyproject.toml`: chạy bằng `uv run --extra ronin ...`.
2. Code kiến trúc mạng: `ronin/vendor/model_resnet1d.py`, chép nguyên văn từ https://github.com/Sachini/ronin (commit `805b7f0`). Giấy phép GPL-3.0, bản đầy đủ ở `ronin/vendor/LICENSE`.
3. Checkpoint pretrained: `ronin/pretrained/checkpoint_gsn_latest.pt` (55,7 MB, SHA256 bắt đầu bằng `5ae5c9e5`), lấy từ https://doi.org/10.20383/102.0543. Giấy phép SFU ở `ronin/pretrained/LICENSE.txt`: chỉ dùng cho nghiên cứu, giáo dục phi thương mại, không đưa vào sản phẩm thương mại. Dùng file khác thì chỉ rõ bằng `--weights <file .pt>`.
4. Chạy: `uv run --extra ronin python -m experiments.denoise.ronin.run --split test`, hoặc `run_all --ronin true`.
5. Tách phần đóng góp (`ronin/ablation.py`): chạy RoNIN có và không bám tuyến, la bàn hay hướng đoạn đường đầu, có hay không trừ sai lệch gyro. Bảng ra `artifacts/ronin_ablation/`. Kết quả: `_context/05_research/giam_nhieu_dinh_vi.md`, mục 6.
6. Bản cho backend: `uv run --extra ronin python -m experiments.denoise.ronin.export_onnx` xuất `src/backend/models/ronin_resnet.onnx` và kiểm tra khớp với torch (lệch tối đa 7,6e-7). Backend chạy nó ở chế độ định vị RoNIN (`src/backend/ronin.js`).

## Giới hạn đã biết

- Định dạng CSV phyphox mới thử trên file giả lập cùng quy ước tên với `generate_map_pipeline/tools/pdr_phyphox.py`. File thật lệch tên cảm biến thì `check` báo rõ tên file tìm thấy.
- Đầu vào giả lập trình duyệt tính la bàn và góc quay từ cảm biến thô. Trình duyệt thật có thể lọc khác. Bước 10 của tài liệu kiểm tra điều này.
- Vị trí mốc ở Hoàn Mỹ lấy từ bản đồ với tỉ lệ mét sai khoảng 10% (`src/backend/scale.js`), nên sai số mốc cũng mang phần sai này. So sánh giữa các hướng vẫn công bằng vì dùng cùng mốc.
- `kalman` chưa có trạng thái sai lệch từ kế như bài A1.
- `particle_filter` không bám tuyến, chỉ nên so với E0 trên các lượt cố ý đi lệch tuyến.
- `hmm_turn` lấy hướng đã hợp nhất từ một lượt chạy E0 rồi làm sạch, chưa nằm trong `pdr.js`.
- `ronin` dự đoán vận tốc từ 1 giây dữ liệu phía sau, chạy thật sẽ trễ khoảng 1 giây. RoNIN huấn luyện ở 200 Hz, phyphox thường 100 Hz.
- `rl` chỉ chỉnh 4 tham số (`COMPASS_GAIN`, `GATE_DEG`, `ROUTE_GAIN`, `MIN_PEAK`), truyền qua đối số `knobs` tùy chọn của `pdr.js`. App không truyền nên vẫn dùng giá trị cũ.
