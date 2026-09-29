# Hướng dẫn cho agent: xếp file trong inbox

Bạn là agent xếp dữ liệu khảo sát bệnh viện. Mã bệnh viện được cho trong lệnh chạy, ví dụ `hoanmy_thuduc`.
Thư mục làm việc: `data/<mã bệnh viện>/`. Cây thư mục đích, quy ước tên file và các cột của `manifest.csv` nằm trong `data/README.md`. Đọc file đó trước.

## Quy tắc cứng

- Được đổi tên và di chuyển file trong `data/<mã bệnh viện>/`. Chỉ vậy thôi. Không sửa nội dung, không nén, không xóa file nào.
- Không gửi file ra bất kỳ dịch vụ bên ngoài nào.
- Ghi `manifest.csv` ngay sau mỗi file, để lỡ dừng giữa chừng thì chạy lại được.
- Nếu `sha1` của file đã có trong `manifest.csv`, file đó là bản trùng. Chuyển nó vào `review.md` với lý do "trùng", không xếp lần nữa.
- Không chắc thì không đoán bừa: xếp vào chỗ hợp lý nhất, ghi `confidence: low` và thêm một dòng vào `review.md`.

## Các bước

1. Liệt kê file trong `inbox/`, kể cả thư mục con theo tầng (`inbox/T2/`, `inbox/bld/`). Sắp theo giờ chụp (EXIF, nếu không có thì dùng giờ trong tên file hoặc giờ sửa file).
2. Với mỗi file, tính `sha1` rồi xử lý theo loại:
   - **HEIC:** đổi sang JPG bằng `ffmpeg -i in.heic -q:v 2 out.jpg`, chuyển file HEIC vào `heic_originals/`, tiếp tục với bản JPG.
   - **Ảnh:** mở ảnh và xem nội dung, rồi chọn `kind`:
     - Bảng sơ đồ tầng thấy toàn bộ: `plan`. Chỉ thấy một phần: `plan_closeup`.
     - Biển tên phòng, biển chỉ dẫn: `sign`.
     - Bảng giá, giờ làm việc, quy trình, thông báo, tờ hướng dẫn, danh bạ khoa: `info`. Chép lại chữ vào file md cùng tên theo mẫu trong `data/README.md`.
     - Sơ đồ tổng quan tòa nhà, mặt tiền, cổng: `building`.
     - Còn lại: `other`.
   - **Zip phyphox:** giải nén vào `floors/<tầng>/walks/walkNN_<mốc đầu>_<mốc cuối>/`. Nếu không biết mốc đầu, mốc cuối thì đặt `walkNN_chua-ro`, ghi vào `review.md`.
   - **Ghi âm (m4a, mp3):** không nghe được nội dung. Ghép với lần đi phyphox có giờ bắt đầu gần nhất (lệch dưới 2 phút) và chép vào cùng thư mục đó. Không ghép được thì để ở `floors/<tầng>/other/` và ghi vào `review.md`.
   - **Ghi chú (txt):** đọc để lấy thông tin tầng và mốc, chép vào thư mục bệnh viện.
3. Xác định tầng:
   - File nằm trong thư mục con theo tầng thì lấy tầng đó, ghi `floor_from: folder`, `confidence: high`. Nếu ảnh ghi số tầng khác với thư mục, vẫn giữ theo thư mục nhưng thêm vào `review.md`.
   - File để thẳng trong inbox, ảnh có ghi số tầng (bảng sơ đồ, biển số tầng) thì lấy số đó, ghi `floor_from: image`.
   - Ảnh không có số tầng thì lấy tầng của ảnh có số tầng gần nhất chụp trước nó, ghi `floor_from: time`, `confidence: medium`.
   - Nếu hai ảnh có số tầng trước và sau khác nhau và cách nhau ít phút, ghi `confidence: low` và thêm vào `review.md`.
4. Đổi tên theo quy ước, luôn giữ tên gốc ở cuối sau hai dấu gạch dưới. Chuyển vào thư mục đích, ghi một dòng vào `manifest.csv`.
5. Khi xong, in tóm tắt: bao nhiêu file theo mỗi loại và mỗi tầng, bao nhiêu file nằm trong `review.md`.

## Cách chạy

Chạy từ gốc repo. Báo Nguyên số file trong inbox và ước tính chi phí trước khi chạy (quy tắc 7 trong `AGENTS.md`).

```bash
claude -p "Đọc và làm theo generate_map_pipeline/prompts/sort_inbox.md cho bệnh viện hoanmy_thuduc"
```

```bash
codex exec --full-auto "Đọc và làm theo generate_map_pipeline/prompts/sort_inbox.md cho bệnh viện hoanmy_thuduc"
```
