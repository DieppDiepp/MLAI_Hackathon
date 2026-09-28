# Tính năng dẫn đường (Case 1: Hoàn Mỹ Thủ Đức)

Trạng thái: đã chốt ý tưởng ngày 2026-09-26, chưa implement.
Bối cảnh: Hoàn Mỹ Thủ Đức có 1 tòa, tầng nào cũng có sơ đồ tầng dán trên tường.

## 1. Xác định vị trí hiện tại

Người dùng có 2 cách để đặt điểm ghim (pin) vị trí:

1. **Nhập hoặc chọn thủ công.** Người dùng gõ tên nơi đang đứng (ví dụ "thang máy tầng 2", "phòng xét nghiệm"), hoặc chạm lên bản đồ để thả ghim.
2. **Chụp ảnh biển có chữ.** Người dùng chụp một biển phòng hoặc bảng chỉ dẫn gần đó. Hệ thống đọc chữ trong ảnh, so với cơ sở dữ liệu biển và tên phòng, rồi đề xuất vị trí khớp nhất. Nếu có nhiều kết quả gần nhau, hệ thống hỏi người dùng chọn.

Sau khi có ghim, vị trí được cập nhật tiếp bằng bước chân và hướng đi (dữ liệu phyphox dùng để kiểm thử phần này).

## 2. Tìm đường ngắn nhất

- Vẽ đường đi ngắn nhất trên bản đồ, giống Google Maps.
- Đường đi có thể qua nhiều tầng, đi bằng thang máy hoặc thang bộ.
- Chi phí mỗi đoạn tính theo thời gian: đi bộ theo mét, thang máy có thời gian chờ, thang bộ tính theo số tầng.
- Tùy chọn: tránh thang bộ, dành cho người già, xe lăn, người bế trẻ.

## 3. Giao diện chỉ đường nhiều tầng

Ví dụ: người dùng đang ở tầng 1, cần đến một phòng ở tầng 8.

- **Phần dưới màn hình là chuỗi bước**, giống sơ đồ các trạm của một tuyến xe buýt:
  `Đi đến thang máy A` > `Thang máy A lên tầng 8` > `Rẽ trái, đi 20 m` > `Phòng xét nghiệm`
- Mỗi bước là một câu ngắn, kèm quãng đường hoặc thời gian ước tính.
- **Phần trên là bản đồ của tầng ứng với bước hiện tại**, có vẽ đoạn đường của bước đó.
- Khi người dùng bấm xác nhận "Đã vào thang máy", bản đồ chuyển từ tầng 1 sang tầng 8 và tô sáng bước tiếp theo.

## 4. Yêu cầu với schema bản đồ

Từ các tính năng trên, schema JSON của mỗi tầng cần có:

| Thành phần | Nội dung cần lưu | Phục vụ tính năng |
|---|---|---|
| Phòng, khu vực | Tên tiếng Việt, tên tiếng Anh, mã phòng, loại phòng, vị trí và kích thước | Hiển thị, tìm kiếm, điểm đến |
| Điểm tiện ích | Thang máy, thang bộ, WC, quầy, lối thoát hiểm | Mốc dẫn đường |
| Chữ trên biển | Nội dung chữ in trên biển, tên gọi khác | So khớp ảnh chụp biển |
| Đồ thị đường đi | Nút (cửa phòng, ngã rẽ, cửa thang), cạnh có độ dài mét | Tìm đường ngắn nhất |
| Cạnh nối tầng | Thang máy hoặc thang bộ nào nối các tầng nào, thời gian ước tính | Đường đi nhiều tầng |
| Mốc tọa độ | Vị trí điểm "Bạn ở đây" trên sơ đồ, tỉ lệ mét | Gắn dữ liệu phyphox vào bản đồ |
| Nguồn gốc | Lấy từ ảnh nào, độ tin cậy, người xác nhận chưa | Kiểm tra và cập nhật |

## 5. Còn mở

- Thời gian chờ thang máy mặc định bao nhiêu giây.
- Thang máy nào dành cho khách, thang nào chỉ dành cho nhân viên hoặc bệnh nhân nằm cáng.
- Các tầng có khu vực hạn chế người ngoài vào không (ví dụ khu phòng mổ).
