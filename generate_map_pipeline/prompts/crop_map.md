# Codex: tìm vùng bản đồ trong ảnh chụp ({floor_name})

Ảnh đính kèm là ảnh chụp bảng sơ đồ tầng, đã thu nhỏ và kẻ lưới đỏ. Số đỏ ở mép trên là tọa độ x, ở mép trái là tọa độ y, tính bằng pixel của chính ảnh này.

Trả về khung chữ nhật `x0, y0, x1, y1` (cạnh trái, trên, phải, dưới) bao **vùng bản đồ**: toàn bộ các khối phòng màu, chữ khu vực và đường thoát hiểm.

- Khung phải chứa hết mọi khối phòng màu. Không cắt lẹm vào khối nào.
- Mỗi cạnh của khung phải nằm trên nền trơn của bản đồ (màu nền giữa các phòng), cách khối gần nhất khoảng 10 đến 20 pixel.
- Không lấy: tiêu đề (logo, tên bệnh viện, số tầng), bảng chú thích (CHÚ THÍCH, LỐI THOÁT HIỂM), tường, bảng bên cạnh.
- Nếu bảng chú thích nằm sát bản đồ, cạnh của khung dừng trước bảng chú thích.

Một đoạn code sẽ kiểm tra lại: 4 cạnh khung phải là nền trơn. Nếu cạnh nào cắt qua phòng, tường hay logo thì khung bị loại.
