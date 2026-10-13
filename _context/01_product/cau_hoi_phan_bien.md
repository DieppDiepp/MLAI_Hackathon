# Câu hỏi phản biện và cách rào trước

Các câu Ban tổ chức (BTC) và giám khảo dễ hỏi, kèm cách trả lời hoặc giải pháp đã thiết kế. Thêm câu mới mỗi khi thiết kế một phần mới.

## Số hóa sơ đồ tầng

| Câu hỏi | Trả lời |
|---|---|
| Sơ đồ dán tường có vẽ đúng tỉ lệ không? | Không chắc. Vì vậy tọa độ lưu theo pixel của ảnh, tỉ lệ mét lưu riêng và đo bằng dữ liệu đi bộ thực tế, kèm sai số. Chỉ dẫn đường luôn dựa vào mốc nhìn thấy ("đi qua quầy điều dưỡng, rẽ trái"), nên sai vài mét vẫn dùng được |
| AI đọc sai tên phòng thì sao? | AI phóng to từng vùng ảnh để đọc, kèm 2 ảnh chụp cận (trái, phải) cho chữ nhỏ. Chữ không chắc thì để trống, không đoán. Người duyệt ảnh xem trước có vẽ khung và tên đè lên bảng gốc. Hoàn Mỹ 8 tầng: không còn tên nào đọc không ra. Đối chiếu tay tầng 2, 3 với bộ ảnh chụp lại: 140 trên 140 tên phòng đúng, cả tiếng Anh |
| AI vẽ khung phòng có chính xác không? | Khung không do AI vẽ. Code xử lý ảnh tách khung theo màu, chính xác tới pixel. AI chỉ đọc chữ và gán nhãn |
| Sơ đồ không vẽ cửa phòng, làm sao dẫn đường tới cửa? | Cửa được suy ra từ cạnh khung giáp hành lang, đánh dấu là suy đoán. Ảnh biển phòng và dữ liệu đi bộ xác nhận lại |
| Mỗi tầng một bảng, ghép các tầng kiểu gì? | Thang máy và thang bộ nằm cùng vị trí ở mọi tầng. Dùng chúng làm điểm căn để ghép |
| Bệnh viện đổi phòng thì sao? | Chụp lại bảng của tầng đó, chạy lại pipeline cho riêng tầng đó. Mỗi thực thể có ngày và nguồn ảnh, biết dữ liệu cũ tới đâu |
| Chi phí và thời gian cho một bệnh viện? | Đo thật ở Hoàn Mỹ Thủ Đức (2026-10-03): 8 tầng, 506 phòng, khoảng 14 USD chi phí AI (giá API tương đương). Mỗi tầng 3 đến 7 phút, chạy song song nhiều tầng một lúc. Chụp ảnh cả tòa mất khoảng một buổi. Ước tính ban đầu là 100 USD (D11) |
| AI vừa sinh vừa tự chấm thì có khách quan không? | Có 3 lớp độc lập với bước sinh. Lớp 1 là code kiểm tra theo luật (tên trùng, khung chồng nhau, tầng thiếu thang nối), không dùng AI. Lớp 2 dùng model khác, nhìn ảnh vẽ đè khung lên sơ đồ gốc chứ không đọc lại câu trả lời cũ. Cuối cùng so với đáp án gán tay của tầng 2 |
| Làm tay có nhanh hơn không? | Một tầng có khoảng 70 thực thể. Làm tay được cho 1 bệnh viện, không mở rộng được ra nhiều bệnh viện. Pipeline có đo độ chính xác so với bản làm tay |
| "Bạn ở đây" trên bảng có cả chấm tròn lẫn biểu tượng người, lấy điểm nào? | Lấy đầu nhọn biểu tượng ghim hình người, vì đường nối từ chữ dẫn tới nó và nó nằm ở hành lang cạnh thang. Người đi khảo sát xác nhận lại tại chỗ: bảng thật sự treo ở đâu |
| Thang ghi "Thang khách" ở tầng này nhưng tầng khác không ghi, ghép tầng kiểu gì? | Mã thang máy luôn theo chữ cái cửa in trên sơ đồ (A, B). Code kiểm tra: mã thang chỉ có ở một tầng thì báo lỗi. Lỗi này đã bắt được trong bản mẫu đầu tiên |
| Bản đồ tính bằng pixel, "đi 680 px" nghĩa là gì với người dùng? | Hiện app mới hiện pixel. Tỉ lệ mét sẽ đo từ dữ liệu đi bộ phyphox và thêm vào file tầng, kèm sai số. Chỉ dẫn vẫn dựa trên mốc nhìn thấy |
| Bảng in "THANG BỘ" không có số thì nối tầng kiểu gì? | Tầng 7, 8 Hoàn Mỹ bị vậy. Đặt mã theo vị trí so với thang máy và ghim "Bạn ở đây", rồi kiểm chứng: ghép vào tầng chuẩn thì các thang lệch dưới 17 px trên khung khoảng 2100 px. Đặt sai mã thì độ lệch sẽ vọt lên hàng trăm px |
| Mỗi tầng vẽ một kiểu, ghép chung có lệch không? | Có. Tầng 1 Hoàn Mỹ lệch 45 px vì bảng tầng 1 vẽ khác hẳn, các tầng còn lại lệch 4 đến 10 px. Độ lệch chỉ làm hình 3D xếp chồng hơi lệch. Đường đi không sai, vì đổi tầng nối theo mã thang, không theo tọa độ |
| Làm sao biết bản đồ đủ dùng để dẫn đường? | Sau mỗi lần cập nhật, chạy thử tìm đường từ Quầy đăng ký khám tới từng phòng của mọi tầng. Hoàn Mỹ: 506 trên 506 phòng có đường đi |
| Tầng hầm, bãi xe thì sao? | Có tầng B1. Bãi xe ghi là vùng đi qua được, không phải phòng, nên tìm đường xuyên bãi xe tới kho, thang máy được |
| AI "sửa bằng mắt" có ổn định không, chạy lại có ra khác không? | Có thể khác. Vì vậy luôn có lớp kiểm tra bằng code, lớp kiểm tra bằng model khác, và chấm điểm tự động so với bản gán tay tầng 2 (`score.py`) sau mỗi lần đổi prompt hay model |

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
| Bản đồ không đúng tỉ lệ, đổi pixel sang mét thế nào? | Tỉ lệ tính riêng cho trục ngang và trục dọc (`scale.px_per_m = [sx, sy]`), từ Google Maps và các đoạn đi bộ giữa 2 mốc có trên bản đồ, kèm sai số. Bảng giãn không đều thì cũng không sao, vì chấm vị trí được đặt lại ở mỗi góc rẽ |
| Sai số đếm bước cộng dồn, đi xa có lạc không? | Chấm vị trí chạy dọc tuyến đã vẽ. Mỗi lần rẽ ở góc của tuyến hoặc qua mốc, chấm được đặt lại đúng góc đó. Sai số chỉ còn trong một đoạn thẳng, không cộng dồn cả quãng đường |
| Người dùng không đi theo tuyến thì sao? | Rẽ ở chỗ tuyến không có góc, hoặc đi quá góc rẽ quá xa, thì app báo "có thể bạn đi lệch" và hỏi lại vị trí (chọn tay hoặc chụp biển phòng), rồi tìm đường lại |
| Sai số bao nhiêu mét, đo thế nào cho khách quan? | Đi mỗi lộ trình demo 2 lượt. Lượt 1 dùng chỉnh tham số, lượt 2 chỉ dùng chấm. Tại mỗi mốc người đi đứng yên 3 giây, so vị trí app ước lượng với vị trí mốc trên bản đồ, tính ra mét |
| Sao không dùng Kalman filter hay AI để lọc nhiễu? | Bộ lọc hướng hiện tại đã là bộ lọc hợp nhất con quay và la bàn, có cổng chặn nhiễu từ. Team đã tra các bài 2020 đến 2026 và đang đo trên dữ liệu thật: EKF, VQF, lọc hạt theo tường, phát hiện rẽ bằng HMM, mạng nơ-ron quán tính. Chỉ giữ cách nào thắng trên số đo. Xem `_context/05_research/giam_nhieu_dinh_vi.md` |
| Sao không dùng Wi-Fi hay beacon Bluetooth? | Wi-Fi cần đi thu dấu vân tay sóng ở từng điểm và thu lại khi bệnh viện đổi router. Beacon cần lắp phần cứng. Bước chân cộng mốc không cần lắp gì, triển khai ngay. Wi-Fi hay beacon có thể thêm sau để đặt lại vị trí |
| Bảng sơ đồ không vẽ theo hướng bắc? | Tại mỗi bảng đo hướng la bàn ứng với trục ngang của bản đồ. App chỉ cần hướng rẽ trái, phải so với trục hành lang, không cần hướng bắc tuyệt đối |
| Áp suất đổi vì điều hòa hay cửa mở, app tưởng đổi tầng? | Chỉ chuyển tầng khi áp suất lệch quá 0,3 hPa và người dùng đang ở gần thang bộ hoặc thang máy trên tuyến. Khi chuyển, chấm đặt ở đúng thang cùng mã `link` ở tầng mới |
| Người dùng không bắt đầu ở tấm bảng "Bạn ở đây"? | Dùng 2 cách sẵn có: chọn vị trí trên bản đồ hoặc chụp biển phòng gần nhất. Tấm bảng chỉ là điểm xuất phát mặc định |
| Chạy cảm biến liên tục có tốn pin, có lộ dữ liệu? | Chỉ dùng gia tốc, hướng và áp suất, không bật GPS. Dữ liệu xử lý trên máy, không gửi đi |

## Nút "Tôi bị lạc" và CRM bác sĩ

| Câu hỏi | Trả lời |
|---|---|
| Bác sĩ thấy bệnh nhân ở đâu? | Đúng chỗ chấm xanh trên máy bệnh nhân (`pos`): đang chỉ đường thì là vị trí tính từ bước chân, chưa chỉ đường thì là điểm xuất phát. Ghi rõ là ước lượng. Máy không có cảm biến thì chấm đứng ở điểm đầu tuyến |
| Theo dõi vị trí có xâm phạm riêng tư không? | Không thu tên, số điện thoại. Mỗi phiên là một mã ngẫu nhiên, mất khi đóng tab. Server không lưu xuống đĩa. Bản thật cần hỏi đồng ý trước khi gửi vị trí và cần đăng nhập cho trang CRM |
| Mất mạng đúng lúc bấm "Tôi bị lạc"? | App tự kết nối lại sau 2 giây và gửi lại yêu cầu. Yêu cầu đang mở được server giữ lại kể cả khi bệnh nhân mất kết nối |
| Bệnh viện đổi tên hay đổi chức năng phòng thì sao? | Nhân viên bấm vào phòng trên trang CRM, sửa tên, lưu. Không cần số hóa lại sơ đồ. Bản đồ cập nhật cho bệnh nhân ở lần mở app sau. Tên gốc vẫn giữ, khôi phục được bằng một nút |
| Ai cũng sửa được tên phòng à? | Bản demo chưa có đăng nhập. Bản thật cần tài khoản nhân viên và lưu lịch sử ai sửa gì |
| Nhiều bác sĩ cùng nhận một yêu cầu? | Người bấm "Tôi đang tới" đầu tiên chuyển yêu cầu sang trạng thái đang xử lý. Mọi bác sĩ thấy ngay trạng thái mới |
| Bản đồ 3D có làm điện thoại cũ chậm hay tốn pin? | Mỗi tầng vẽ bằng 1 lệnh WebGL, hình dựng một lần lúc tải. Chọn phòng hay đổi tuyến chỉ đổi vài số trong shader. Không có tuyến thì chỉ vẽ khi bản đồ di chuyển. Máy không hỗ trợ WebGL thì tự dùng bản vẽ 2D cũ |
| Khối phòng 3D có che mất đường đi không? | Khối phòng thấp (khoảng 1 m theo tỉ lệ). Đoạn bị che vẫn hiện mờ xuyên qua khối. Mặt bằng 2D không nghiêng thì không che gì |

## Trợ lý hỏi đường (chatbot)

| Câu hỏi | Trả lời |
|---|---|
| Chatbot bịa ra phòng không có thật thì sao? | Model chỉ được chọn mã phòng trong danh mục lấy từ bản đồ. Server kiểm tra lại: mã không có thật hay phòng không tên thì bỏ, không vẽ đường. Số phút, số mét do server tính từ bản đồ, model không được nói |
| Người bệnh hỏi về thuốc, triệu chứng? | Trợ lý không tư vấn y tế, hướng dẫn tới quầy đăng ký hoặc bác sĩ. Đã thử câu "đau bụng uống thuốc gì": trợ lý từ chối và chỉ quầy |
| "Nhà vệ sinh gần nhất" có đúng là gần nhất không? | Có. Server tính đường đi tới mọi phòng cùng tên và chọn đường ngắn nhất, không để model đoán |
| Người già không biết gõ? | Bấm micro rồi nói, chữ hiện ngay khi nói. Câu trả lời được đọc to. Vẫn còn ô tìm phòng và nút "Tôi bị lạc" như cũ |
| Tốn tiền gọi model không, ai cũng spam được? | Dùng model nhỏ và nhanh nhất của OpenAI (`gpt-6-luna`, suy luận tắt). Thời gian mỗi câu chưa đo lại sau khi đổi từ Gemini (Gemini flash-lite khoảng 1 đến 2 giây). Mỗi IP tối đa 12 câu một phút. Key chỉ nằm ở server |
| Gửi câu hỏi của bệnh nhân cho OpenAI có lộ thông tin không? | Chỉ gửi câu chữ trong khung chat và phòng đang đứng, không có tên hay số điện thoại. Gọi API với `store: false` nên OpenAI không lưu lại cuộc trò chuyện. Bản thật cần ghi rõ trong điều khoản, hoặc chạy model trong nước |
| Trợ lý trả lời giờ khám, nội quy lấy từ đâu? Có bịa không? | Từ chữ chép nguyên văn 2 bảng dán tường của Hoàn Mỹ (nội quy bệnh viện, quyền và nghĩa vụ người bệnh). Câu trả lời ghi nguồn là bảng nào. Server chỉ nhận tên bảng có thật |
| Hỏi cái bảng không có (bảo hiểm, tổng đài) thì sao? | Trợ lý tìm web, ưu tiên trang chính thức hoanmy.com, và hiện các trang đã tìm kèm logo để người dùng tự bấm kiểm tra. Rủi ro thật: thông tin trên web có thể cũ hoặc khác nhau. Khi thử, 2 lần hỏi số tổng đài ra 2 số khác nhau (028 7306 2062 và 1900 0119). Cách rào: bảng luôn thắng web; bản thật cần bệnh viện nhập thêm thông tin chính thức vào `data/info/` để không phải tìm web |
| Dòng "đang hiểu câu hỏi, đang tìm web" có phải AI đang suy nghĩ thật không? | Là các bước thật server đang làm (phân loại, đọc bảng, từng lượt tìm web và trang đã xem), gửi về ngay khi bắt đầu và xong. Không phải chữ trang trí, không phải đoạn suy nghĩ của model |
| Giọng đọc tiếng Việt có tự nhiên không, có chậm không? | Dùng giọng nữ của OpenAI, đọc như lễ tân, chậm vừa cho người lớn tuổi. Thường khoảng 1,5 giây sau khi có câu trả lời, chậm nhất khoảng 7 giây khi phải đổi sang giọng dự phòng. OpenAI ghi các giọng tối ưu cho tiếng Anh, nên tiếng Việt cần người Việt nghe thử. Server lỗi thì máy dùng giọng có sẵn của trình duyệt |
| Chụp phiếu chỉ định gửi lên AI thì lộ họ tên, chẩn đoán? | Hiện tại: ảnh không lưu ở server, gọi OpenAI với `store: false`, model bị cấm trả về họ tên, ngày sinh, địa chỉ, điện thoại, chẩn đoán; màn hình chụp nhắc che họ tên. Ảnh demo đã che bằng tay. Chưa làm: tự động che trên điện thoại bằng model chạy tại máy (nhận dạng chữ, tìm các ô "Họ tên", "Ngày sinh", "Địa chỉ", "Điện thoại", "Chẩn đoán" rồi làm mờ trước khi gửi). Khi pitch phải nói đây là bước tiếp theo, không nói là đã có |
| Số người chờ lấy ở đâu? | Giả lập, giao diện ghi rõ "Hàng chờ giả lập". Số liệu và giả định nằm trong `queue_sim.json`. Bản thật nối hệ thống lấy số của bệnh viện (số đang gọi ở từng phòng), phần tính thứ tự giữ nguyên |
| Vì sao gợi ý đi lấy máu trước? | Thử mọi thứ tự (phiếu có 2 đến 4 nơi, tối đa 24 cách), mỗi cách cộng đi bộ, chờ, khám, thời gian có kết quả; chọn cách mà mọi kết quả có sớm nhất. Xét nghiệm máu lâu có kết quả (giả định 60 phút) nên làm trước, trong lúc chờ đi siêu âm |
| Model đọc sai phiếu thì sao? | Server chỉ nhận mã phòng có thật trên bản đồ; nơi nào không khớp thì trợ lý nói "chưa thấy trên bản đồ, hỏi quầy đăng ký". Thẻ lộ trình in lại tên dịch vụ đọc được để người bệnh tự đối chiếu với phiếu |
| Mất mạng hoặc model lỗi? | Trợ lý báo "chưa kết nối được, thử lại". Tìm phòng, chỉ đường, nút "Tôi bị lạc" không phụ thuộc chatbot |

