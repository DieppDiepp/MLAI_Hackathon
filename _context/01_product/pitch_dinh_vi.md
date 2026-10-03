# Điểm nói khi pitch: định vị, dẫn đường và số hóa bản đồ

File gom các ý "hay" của phần định vị và phần số hóa bản đồ để đem đi pitch, không quên. Mỗi ý ghi rõ **trạng thái**:
- **Đã làm:** có code chạy, có test.
- **Mô phỏng:** có code, số liệu từ mô phỏng, chưa đo ngoài thực tế.
- **Lộ trình:** chưa làm, chỉ nói là hướng phát triển.

Không nói một ý "lộ trình" như thể đã làm. Giám khảo hỏi sâu là lộ. Câu hỏi phản biện xem thêm `cau_hoi_phan_bien.md`.

Code liên quan: `src/web/pdr.js` (toán định vị), `src/web/app.js` (camera, nối cảm biến), `src/backend/scale.js` (tỉ lệ mét), `generate_map_pipeline/tools/sync_backend.py` (ghép tầng), `src/backend/data/` (bản đồ 8 tầng).

## 1. Câu chuyện chính: "GPS tăng cường"

- **Ý:** GPS lo ngoài trời, dẫn tới đúng tòa, đúng cổng. Vào trong nhà, GPS sai tới hàng trăm mét. Lúc đó bước chân cộng bản đồ thay chỗ.
- **Số liệu thật:** GPS trong bệnh viện sai từ 13 đến 262 m (phyphox, 2026-09-26), không biết tầng.
- **Trạng thái:** ý tưởng đã làm (web định vị bằng bước chân). Phần chuyển từ GPS ngoài trời sang bước chân trong nhà là lộ trình.
- **Đừng nói:** "GPS trong nhà được cải thiện". GPS trong nhà gần như vô dụng. Cái mạnh là thứ thay thế nó.
- **Nên chiếu:** biểu đồ chấm GPS nhảy lung tung, cạnh chấm bước chân bám đúng hành lang.

## 2. Chấm bám tuyến, sai số không cộng dồn

- **Ý:** chấm xanh trượt dọc đường đã vẽ. Mỗi khúc cua, khi người dùng rẽ, chấm nhảy về đúng góc đó. Sai số chỉ nằm trong một đoạn thẳng, không cộng dồn cả quãng đường.
- **Trạng thái:** đã làm (`PDR.tracker`).
- **Câu nói:** "Mỗi khúc cua là một lần hệ thống tự hiệu chỉnh, giống người đi đường nhìn biển rồi biết mình đang ở đâu."
- **Đi lệch:** rẽ ở chỗ tuyến không có góc thì chấm đi tự do trong hành lang và tìm đường mới.

## 3. Tự học chiều dài bước của từng người

- **Ý:** mỗi người bước dài ngắn khác nhau. Mỗi khúc cua, app biết đoạn vừa đi dài bao nhiêu mét thật và đã đếm được bao nhiêu mét từ bước chân. App chỉnh dần hệ số bước của chính người đó, lưu trên máy.
- **Trạng thái:** đã làm (`PDR.stepLearner`), hiện số lần học trên dòng 📡.
- **Chặn nhiễu:** bỏ đoạn ngắn dưới 4 m. Mỗi lần chỉ chỉnh tối đa khoảng 20%, một đoạn sai không làm hỏng cả kết quả.
- **Lộ trình ML:** mỗi khúc cua sinh ra một cặp (tín hiệu gia tốc, chiều dài thật), tức là dữ liệu có nhãn miễn phí. Càng nhiều người dùng càng đủ dữ liệu để huấn luyện model đoán chiều dài bước từ dáng đi. Dữ liệu phyphox của team là bộ đầu tiên.
- **Đừng nói:** "đã có model deep learning". Câu đúng: "hệ thống tự học từng người, và đang tự sinh dữ liệu có nhãn cho model sau này".
- **Điểm tinh tế, nói nếu bị hỏi:** chỉ từ dữ liệu người dùng tự đi thì không tách được "người này bước dài" với "bản đồ vẽ nhỏ". Phải biết trước tỉ lệ mét của bản đồ (mục 5). Team đã tính trước điểm này.

## 4. Lọc nhiễu từ cho la bàn

- **Vấn đề:** trong bệnh viện, thép và máy móc bẻ cong từ trường. Đo thật: 13 đến 96 µT, trong khi từ trường Trái Đất khoảng 40 µT. La bàn thuần chỉ sai hướng.
- **Cách làm** (`PDR.headingFusion`):
  1. Hướng chính lấy từ con quay: mượt, không bị từ trường ảnh hưởng.
  2. La bàn chỉ dùng để đặt hướng lúc đầu (trung bình 8 mẫu, khoảng 2 giây), sau đó chỉ được "nhích" rất nhẹ.
  3. Mẫu la bàn nào cãi con quay quá 25° thì coi là nhiễu từ, bỏ đi. Dấu hiệu: la bàn quay mà con quay đứng yên. Cãi liên tục 30 giây thì mới tin là con quay bị trôi, đặt lại từ la bàn.
  4. Đang đi theo tuyến thì hướng của đoạn đường cũng kéo hướng về đúng.
  5. Đi lệch tuyến thì làm tròn hướng theo trục hành lang (lệch dưới 20° thì đi thẳng theo trục).
- **Số liệu mô phỏng** (tuyến chữ L tầng 4, la bàn bị nhiễu 12 giây giữa hành lang):

| Nhiễu | Bộ cũ: sai hướng tối đa | Bộ mới: sai hướng tối đa | Bộ cũ rời tuyến oan |
|---|---|---|---|
| 30° | 15,7° | 0,4° | Không |
| 50° | 44,4° | 0,4° | Không |
| 90° | 82,1° | 0,4° | **Có** |

- **Trạng thái:** đã làm, số liệu là **mô phỏng**. Cần chạy lại trên file phyphox thật để có số thật trước khi pitch.
- **Bằng chứng thật đã có:** làm tròn hướng theo trục hành lang giảm sai số khép vòng từ 10,8 m còn 4,1 m (phyphox, 2026-09-26).
- **Hiện trên app:** dòng 📡 có "lọc nhiễu từ N", đếm số mẫu đã bỏ.

## 5. Tỉ lệ mét từ bản đồ "không đúng tỉ lệ"

- **Vấn đề:** bảng sơ đồ dán tường không vẽ đúng tỉ lệ, chiều ngang và chiều dọc còn bị giãn khác nhau.
- **Cách làm:** tỉ lệ riêng từng tầng và từng trục (`pxPerM = [sx, sy]`). Nguồn: kích thước tòa nhà đo trên Google Maps (80 x 50 m), sau này thay bằng số đo đi bộ.
- **Kiểm tra chéo:** với tỉ lệ này, phòng bệnh tầng 3 rộng khoảng 3,3 đến 3,6 m, đúng cỡ phòng bệnh thật.
- **Trạng thái:** đã làm, sai số khoảng 10%.

## 6. Hướng bắc của bảng sơ đồ, kiểm chéo bằng ảnh vệ tinh

- **Ý:** đứng ở bảng, quay mặt về phía trên của sơ đồ thì la bàn chỉ 300°. Suy ra trục ngang của sơ đồ là 30°. Trên ảnh vệ tinh Google Maps, cạnh dài tòa nhà chạy theo hướng khoảng 30 đến 45°. Hai nguồn độc lập khớp nhau.
- **Trạng thái:** đã đo tại chỗ (2026-10-03), đã đưa vào app (`PLAN_NORTH_DEG = 300`).
- **Mô phỏng:** để 0° như mặc định cũ thì chấm rời tuyến ngay đoạn đầu. Để 300° thì đi tới đích.

## 7. Bản đồ xoay theo hướng đi, như Google Maps

- **Ý:** bấm chỉ đường, bản đồ phóng to, nghiêng 3D, xoay để đường phía trước luôn chỉ lên trên.
- **Chi tiết đáng nói:** bản đồ xoay theo **tuyến đường**, không theo la bàn, nên không rung khi la bàn nhiễu. Và chỉ xoay khi người dùng **rẽ thật** ở góc, không xoay trước.
- **Kéo bản đồ để xem xung quanh** thì ngừng bám. Nút "Về giữa" bám lại.
- **Trạng thái:** đã làm, đã thử trên trình duyệt. Chưa thử điện thoại thật ngoài hành lang.

## 8. Không cần lắp gì, không lộ dữ liệu

- **Ý:** không beacon, không thu dấu vân tay Wi-Fi. Chỉ cần ảnh bảng sơ đồ có sẵn và điện thoại của người bệnh.
- **Riêng tư:** cảm biến xử lý trên máy, không gửi dữ liệu thô lên server, không bật GPS trong nhà.
- **Trạng thái:** đã làm như vậy.

## 9. Đổi tầng bằng áp suất

- **Ý:** mỗi tầng chênh khoảng 0,4 hPa. Áp suất đổi quá 0,3 hPa thì biết vừa lên hay xuống tầng, chấm chuyển sang thang cùng mã ở tầng mới.
- **Số liệu thật:** đi cùng một tầng, áp suất chỉ dao động 0,1 hPa (phyphox).
- **Trạng thái:** lộ trình cho app Android. Web không đọc được áp suất, đổi tầng bằng nút "Bước tiếp theo".

## 10. Số hóa cả bệnh viện trong một buổi chiều

- **Ý:** chỉ cần chụp tấm bảng sơ đồ dán ở mỗi tầng. Mỗi tầng một lượt AI đọc ảnh, ra file bản đồ có phòng, tên, thang bộ, thang máy, vị trí "Bạn ở đây".
- **Số liệu thật (2026-10-03):** Hoàn Mỹ Thủ Đức, 8 tầng (B1, 1 đến 5, 7, 8; bỏ tầng 6 là văn phòng nội bộ), **506 phòng**.
  - Mỗi tầng 3 đến 7 phút. Chạy song song 5 tầng hết khoảng 7 phút.
  - Mỗi tầng 1,2 đến 2,7 USD, cả 8 tầng khoảng 14 USD. Lúc lên kế hoạch team ước 100 USD cho một bệnh viện (D11).
  - Số tiền là giá API tương đương do công cụ báo, chưa tính công người chụp ảnh và duyệt kết quả.
- **Trạng thái:** đã làm, đã lên backend, xem được trên web.
- **Câu nói:** "Bệnh viện nào có bảng sơ đồ dán tường là có bản đồ dẫn đường trong một buổi chiều, không cần bản vẽ CAD, không cần đi đo."
- **Đừng nói:** "AI làm hết, không cần người". Người vẫn chụp ảnh, chọn vùng cắt và duyệt ảnh xem trước. Câu đúng: "AI làm phần nặng, người duyệt 5 phút mỗi tầng".

## 11. Ảnh toàn cảnh lấy hình, ảnh cận lấy chữ

- **Ý:** chữ trên bảng rất nhỏ. Mỗi tầng chụp 1 ảnh toàn bảng và 2 ảnh cận (trái, phải). Tọa độ phòng chỉ lấy từ ảnh toàn bảng, ảnh cận chỉ dùng để đọc tên. Nhờ vậy hình không méo mà chữ vẫn rõ.
- **Bằng chứng thật:** tầng 4 chạy lần đầu bằng ảnh đã nén qua chat: không chắc thang góc dưới là "Thang bộ 3" hay "5", 3 tên tiếng Anh để trống. Chạy lại bằng ảnh gốc kèm ảnh cận: đọc đủ tên, xác nhận "Thang bộ 3".
- **Trạng thái:** đã làm. Tầng nào chỉ có ảnh toàn bảng thì cắt 2 nửa từ ảnh gốc độ phân giải cao làm ảnh cận.
- **Kiểm tra độc lập:** tầng 2, 3 số hóa từ ảnh cũ (2026-10-01). Đối chiếu tay với bộ 3 ảnh chụp lại (2026-10-03): 140 trên 140 tên phòng đúng, cả tiếng Anh, cùng 8 nhãn khu vực.

## 12. Bản đồ tự kiểm tra chéo bằng thang bộ, thang máy

- **Ý:** thang bộ, thang máy nằm cùng một chỗ ở mọi tầng. Ghép các tầng vào một hệ tọa độ chung bằng tâm các thang. Thang nào lệch nhiều là dấu hiệu đọc sai, không cần người dò từng phòng.
- **Số liệu thật:** tầng B1, 3, 4, 5 lệch 4 đến 6 px, tầng 7, 8 lệch 9 đến 10 px (trên khung rộng khoảng 2100 px). Tầng 1 lệch 45 px, kiểm tra lại thì do bảng tầng 1 vẽ khác hẳn các tầng khác, không phải đọc sai.
- **Suy luận từ vị trí:** bảng tầng 7, 8 in "THANG BỘ" không có số. Hệ thống đặt mã theo vị trí (cạnh thang máy EF, cạnh ghim "Bạn ở đây", góc dưới phải), rồi phép ghép xác nhận đúng (lệch dưới 17 px).
- **Tìm được lỗi của chính công cụ:** công cụ ghép có sẵn nối tầng này qua tầng kia nên sai số cộng dồn (tầng 3 từ 6 px thành 33 px). Team viết lại để mọi tầng ghép thẳng vào một tầng chuẩn.
- **Trạng thái:** đã làm.
- **Nói nếu bị hỏi "bản đồ AI làm có đúng không":** "Có 3 lớp kiểm tra: ảnh xem trước để người duyệt, độ lệch thang giữa các tầng, và thử tìm đường tới từng phòng" (mục 13).

## 13. Đi tới được mọi phòng, đã thử hết

- **Ý:** sau mỗi lần cập nhật bản đồ, chạy thử tìm đường từ Quầy đăng ký khám tầng 1 tới **từng phòng** của cả 8 tầng.
- **Số liệu thật:** 506 trên 506 phòng có đường đi. Có test tự động cho tầng 1 (`src/backend/routing.test.js`).
- **Trạng thái:** đã làm.

## 14. Thêm tầng không cần sửa code, có cả tầng hầm

- **Ý:** thêm một tầng chỉ là thả file bản đồ vào thư mục dữ liệu. Backend tự nạp, web và app Android tự vẽ thêm tầng. Tầng hầm B1 tự nằm dưới tầng 1, hiện tên "B1".
- **Ý cho bệnh viện khác:** quy trình giống hệt. Chụp bảng, chạy AI, duyệt, thả file.
- **Trạng thái:** đã làm.

## 15. Người nhà vào thăm: gõ số phòng là ra

- **Ý:** người nhà bệnh nhân thường chỉ biết "phòng 401". Gõ "401" hay "phòng 401" là ra đúng phòng ở tầng 4, kèm đường đi.
- **Trạng thái:** đã làm trên web.

## 16. Chọn thang theo số tầng (lộ trình)

- **Vấn đề đã thấy khi test:** từ tầng 8 xuống tầng 1, chế độ "Nhanh nhất" chọn thang bộ vì quãng đi bộ ngắn hơn, nhưng như vậy phải leo 7 tầng. Lý do: thời gian đổi tầng đang tính như nhau, không phụ thuộc số tầng.
- **Hướng sửa:** cộng thời gian theo số tầng cho thang bộ, thời gian chờ cố định cho thang máy. Đi 1 tầng thì gợi ý thang bộ, nhiều tầng thì thang máy.
- **Hiện tại:** người dùng chọn được "Chỉ thang máy" (người già, xe lăn, xe đẩy).
- **Trạng thái:** lộ trình. Đừng nói là đã làm.

## 17. Việc cần làm để biến "mô phỏng" thành "đo thật"

- [ ] Chạy file phyphox đi ở Hoàn Mỹ (2026-10-03) qua bộ lọc la bàn cũ và mới, ra số sai hướng thật (mục 4).
- [ ] Đi thử app trên điện thoại thật theo lộ trình A→D tầng 4, đo sai số tại các góc bằng mét.
- [ ] Đo lại kích thước tòa nhà bằng công cụ "Đo khoảng cách" của Google Maps (mục 5).
- [ ] Biểu đồ GPS so với bước chân cho slide (mục 1).
- [ ] Sửa cách chọn thang theo số tầng (mục 16).
- [ ] Đo thời gian người duyệt mỗi tầng để có số thật cho câu "5 phút mỗi tầng" (mục 10).
