# data: dữ liệu thô

Thư mục này không được commit, trừ file README này. Bản gốc lưu trên Google Drive hoặc R2 với cùng cấu trúc. Khi làm việc, tải về đây.

## Cách dùng: đổ hết vào `inbox/`, agent tự xếp

1. Sau buổi khảo sát, đổ file vào `data/<mã bệnh viện>/inbox/`, không cần đặt tên: ảnh sơ đồ, ảnh biển phòng, ảnh bảng thông tin, ảnh tài liệu, file ghi âm, file zip phyphox, ghi chú.
   - File đã biết tầng thì có thể để trong thư mục con mang tên tầng: `inbox/T2/`, `inbox/T3/`. Agent tin thư mục này, không đoán tầng nữa.
   - File lộn xộn, chưa biết tầng thì để thẳng trong `inbox/`. Agent tự đoán tầng.
   - Chỉ dùng thư mục con theo tầng (`T1`, `T2`, ...) hoặc `bld` (không thuộc tầng nào). Không cần chia theo loại ảnh.
2. Chạy agent (Claude Code hoặc Codex) với hướng dẫn trong `generate_map_pipeline/prompts/sort_inbox.md`.
3. Agent xem từng file, xếp vào cây thư mục bên dưới, đổi tên theo quy ước, ghi một dòng vào `manifest.csv`. Với ảnh bảng thông tin và tài liệu, agent chép lại chữ thành file md để sau này làm dữ liệu cho chatbot.
4. File agent không chắc được ghi vào `review.md` để người kiểm tra.

Agent chỉ di chuyển và đổi tên file, không sửa nội dung, không xóa. Có 2 cách truy ngược về file gốc:
- Tên mới luôn giữ tên gốc ở cuối (xem quy ước tên file bên dưới). Nhìn tên là biết file gốc trên điện thoại.
- `manifest.csv` lưu tên gốc, thư mục con trong inbox, mã băm (hash) của file.

Mẹo khi chụp để agent xếp đúng tầng: mỗi lần sang tầng mới, chụp bảng sơ đồ tầng hoặc biển số tầng trước tiên. Agent dùng giờ chụp để gán các ảnh sau vào tầng đó.

## Cây thư mục (agent xuất ra)

```
data/
  hoanmy_thuduc/                      mỗi bệnh viện một thư mục, tên viết thường không dấu
    inbox/                            chỗ đổ file, sau khi xử lý thì trống
    manifest.csv                      mỗi dòng một file (các cột ở cuối file này)
    review.md                         danh sách file agent không chắc, kèm lý do
    building/                         sơ đồ tổng quan tòa nhà, bảng danh bạ khoa, ảnh mặt tiền, cổng vào
    floors/
      T2/
        plan/                         ảnh chụp toàn bảng sơ đồ tầng
        plan_closeups/                ảnh cận một phần bảng sơ đồ
        signs/                        ảnh biển phòng, biển chỉ dẫn trên hành lang
        walks/
          walk01_bandday_thangbo1/    một lần đi phyphox (giải nén từ zip), kèm route.txt và file ghi âm nếu có
        other/                        ảnh khác chụp ở tầng này
    info/                             ảnh bảng thông tin và tài liệu (xem mục dưới)
    calib/                            đoạn đi đã đo sẵn chiều dài, để tính chiều dài bước
    web/                              kết quả tra cứu web, mỗi file md có URL và ngày tra cứu
    heic_originals/                   file HEIC gốc. Agent đổi sang JPG để đọc được, bản JPG nằm trong cây ở trên
```

## Thư mục `info/`: dữ liệu cho chatbot và app

Gồm bảng giá, giờ làm việc, quy trình khám, thông báo, tờ hướng dẫn, danh bạ khoa. Mỗi ảnh đi kèm một file md cùng tên:

```
info/
  T1_bang-gia-kham_0915.jpg
  T1_bang-gia-kham_0915.md
```

File md có phần đầu ghi thông tin và phần thân chép lại chữ:

```markdown
---
source: T1_bang-gia-kham_0915.jpg
type: bang_gia            # bang_gia, gio_lam_viec, quy_trinh, thong_bao, huong_dan, danh_ba, khac
floor: T1
location: cạnh quầy đăng ký
taken_at: 2026-10-01 09:15
confidence: high          # high, medium, low
---
Chép lại nguyên văn chữ trên ảnh. Chỗ không đọc được ghi [không rõ].
```

## Quy ước tên file

`<tầng>_<nội dung ngắn>_<giờ phút chụp>__<tên gốc>.<đuôi>`, viết thường không dấu, nối bằng gạch ngang. Hai dấu gạch dưới ngăn cách phần tên gốc. Ví dụ: `T2_phong-xet-nghiem_1015__IMG_2582.jpg`. Ảnh không thuộc tầng nào dùng `bld` thay cho tầng.

## Các cột của `manifest.csv`

| Cột | Nội dung |
|---|---|
| `original_name` | Tên file lúc đổ vào inbox |
| `inbox_subdir` | Thư mục con trong inbox (`T2`, `bld`), để trống nếu để thẳng trong inbox |
| `sha1` | Mã băm của file gốc |
| `taken_at` | Giờ chụp, lấy từ EXIF, nếu không có thì lấy giờ trong tên file |
| `kind` | `plan`, `plan_closeup`, `sign`, `walk`, `audio`, `info`, `building`, `calib`, `other` |
| `floor` | `T1`, `T2`, ... hoặc `bld` |
| `floor_from` | `folder` là lấy từ thư mục con, `image` là đọc trên ảnh, `time` là suy theo giờ chụp |
| `path` | Đường dẫn mới, tính từ thư mục bệnh viện |
| `text_md` | File md chép chữ, nếu có |
| `confidence` | `high`, `medium`, `low` |
| `note` | Mô tả ngắn nội dung ảnh |

Chi tiết input, output của pipeline: `_context/04_pipeline/io_spec.md`.
