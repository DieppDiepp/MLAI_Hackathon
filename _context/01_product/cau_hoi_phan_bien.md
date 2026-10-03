# Câu hỏi phản biện và cách rào trước

Các câu Ban tổ chức (BTC) và giám khảo dễ hỏi, kèm cách trả lời hoặc giải pháp đã thiết kế. Thêm câu mới mỗi khi thiết kế một phần mới.

## Số hóa sơ đồ tầng

| Câu hỏi | Trả lời |
|---|---|
| Sơ đồ dán tường có vẽ đúng tỉ lệ không? | Không chắc. Vì vậy tọa độ lưu theo pixel của ảnh, tỉ lệ mét lưu riêng và đo bằng dữ liệu đi bộ thực tế, kèm sai số. Chỉ dẫn đường luôn dựa vào mốc nhìn thấy ("đi qua quầy điều dưỡng, rẽ trái"), nên sai vài mét vẫn dùng được |
| AI đọc sai tên phòng thì sao? | Chạy AI 3 lần rồi bỏ phiếu. Một model khác (Codex) kiểm tra lại. Mỗi phòng lưu số phiếu và nguồn ảnh. Phòng có độ tin cậy thấp được người kiểm tra |
| AI vẽ khung phòng có chính xác không? | Khung không do AI vẽ. Code xử lý ảnh tách khung theo màu, chính xác tới pixel. AI chỉ đọc chữ và gán nhãn |
| Sơ đồ không vẽ cửa phòng, làm sao dẫn đường tới cửa? | Cửa được suy ra từ cạnh khung giáp hành lang, đánh dấu là suy đoán. Ảnh biển phòng và dữ liệu đi bộ xác nhận lại |
| Mỗi tầng một bảng, ghép các tầng kiểu gì? | Thang máy và thang bộ nằm cùng vị trí ở mọi tầng. Dùng chúng làm điểm căn để ghép |
| Bệnh viện đổi phòng thì sao? | Chụp lại bảng của tầng đó, chạy lại pipeline cho riêng tầng đó. Mỗi thực thể có ngày và nguồn ảnh, biết dữ liệu cũ tới đâu |
| Chi phí và thời gian cho một bệnh viện? | Ước tính 100 USD chi phí AI (D11). Thời gian khảo sát và chạy pipeline sẽ đo thật ở Hoàn Mỹ Thủ Đức |
| AI vừa sinh vừa tự chấm thì có khách quan không? | Có 3 lớp độc lập với bước sinh. Lớp 1 là code kiểm tra theo luật (tên trùng, khung chồng nhau, tầng thiếu thang nối), không dùng AI. Lớp 2 dùng model khác, nhìn ảnh vẽ đè khung lên sơ đồ gốc chứ không đọc lại câu trả lời cũ. Cuối cùng so với đáp án gán tay của tầng 2 |
| Làm tay có nhanh hơn không? | Một tầng có khoảng 70 thực thể. Làm tay được cho 1 bệnh viện, không mở rộng được ra nhiều bệnh viện. Pipeline có đo độ chính xác so với bản làm tay |

## Định vị bằng bước chân

| Câu hỏi | Trả lời |
|---|---|
| Mỗi người bước dài ngắn khác nhau? | Khi khảo sát: người đi khảo sát đo chiều dài bước của mình trên đoạn 10 m đã đo. Khi người dùng dùng app: mỗi lần người dùng xác nhận đã tới một mốc, app biết quãng đường thật và số bước, từ đó tự chỉnh chiều dài bước của người đó |
| Người già đi chậm, bước ngắn, dừng nhiều? | Cùng cách trên. Ngoài ra đếm bước chỉ để ước lượng. Vị trí được chốt lại mỗi khi gặp mốc |
| La bàn điện thoại bị nhiễu trong nhà? | Hành lang bệnh viện phần lớn vuông góc. Hướng đi được làm tròn về 4 trục của hành lang. Thử thực tế: sai số khép vòng giảm từ 10,8 m còn 4,1 m |
| Cầm điện thoại khác nhau (trong túi, cầm tay)? | Bản demo giả định cầm tay nhìn màn hình, vì người dùng đang xem chỉ đường. Ghi rõ là giới hạn |
| La bàn chỉ hướng bắc, sơ đồ mỗi tầng xoay khác nhau, đổi thế nào? | Mỗi tầng cần số `north_deg`. Chưa đo được thì app tự hiệu chỉnh: so độ la bàn vài bước đầu với hướng đoạn đường đầu tiên trên sơ đồ |
| Gửi vị trí liên tục có tốn pin, tốn mạng? | Tính vị trí trên điện thoại, chỉ gửi kết quả (vài chục byte) mỗi bước chân, tối đa 2 lần mỗi giây. Không gửi dữ liệu cảm biến thô |
| Server lưu vết di chuyển của bệnh nhân? | Không. Server chỉ giữ vị trí mới nhất trong bộ nhớ để CRM xem, rời đi là xóa |
| Sao không dùng GPS? | GPS trong nhà sai từ 13 đến 262 m trong lần thử, và không biết tầng |
| Bản web có định vị được không, hay chỉ app? | Có. Mở web trên điện thoại, bấm "Bắt đầu chỉ đường": web đọc cảm biến qua API `devicemotion`, `deviceorientation` của trình duyệt, cùng cách tính và cùng hằng số với app (`src/web/pdr.js`). iPhone hỏi quyền một lần. Không có khí áp kế nên web không gợi ý đổi tầng, người dùng bấm "Bước tiếp theo" |
| Người dùng rẽ nhầm hay đi gặp người thân thì sao? | Chấm rời đường xanh, đi tự do trong hành lang (không xuyên vào phòng). App tự tìm đường mới từ chỗ chấm và vẫn chỉ đường tiếp. Chấm lệch thì người dùng chạm vào chỗ mình đứng để chỉnh |

## Nút "Tôi bị lạc" và CRM bác sĩ

| Câu hỏi | Trả lời |
|---|---|
| Bác sĩ thấy bệnh nhân ở đâu? | Đúng chỗ chấm xanh trên máy bệnh nhân (`pos`): đang chỉ đường thì là vị trí tính từ bước chân, chưa chỉ đường thì là điểm xuất phát. Ghi rõ là ước lượng. Máy không có cảm biến thì chấm đứng ở điểm đầu tuyến |
| Theo dõi vị trí có xâm phạm riêng tư không? | Không thu tên, số điện thoại. Mỗi phiên là một mã ngẫu nhiên, mất khi đóng tab. Server không lưu xuống đĩa. Bản thật cần hỏi đồng ý trước khi gửi vị trí và cần đăng nhập cho trang CRM |
| Mất mạng đúng lúc bấm "Tôi bị lạc"? | App tự kết nối lại sau 2 giây và gửi lại yêu cầu. Yêu cầu đang mở được server giữ lại kể cả khi bệnh nhân mất kết nối |
| Nhiều bác sĩ cùng nhận một yêu cầu? | Người bấm "Tôi đang tới" đầu tiên chuyển yêu cầu sang trạng thái đang xử lý. Mọi bác sĩ thấy ngay trạng thái mới |
