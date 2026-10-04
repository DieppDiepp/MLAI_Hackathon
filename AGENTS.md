# AGENTS.md

File gốc cho mọi agent (Claude Code, Codex). `CLAUDE.md` chỉ import file này.

## Dự án

Bản đồ và dẫn đường trong nhà cho bệnh viện, dự thi hackathon Tasco "Xây dựng lớp ứng dụng cho bản đồ của người Việt".
Đọc `_context/README.md` trước khi làm bất cứ việc gì.

## Cấu trúc repo

| Thư mục | Chủ | Nội dung |
|---|---|---|
| `_context/` | Cả team | Đề thi, bài nộp, quyết định, spec tính năng, ghi chép khảo sát |
| `generate_map_pipeline/` | Nguyên (AIE) | Pipeline biến ảnh sơ đồ tầng và dữ liệu đi bộ thành JSON bản đồ và file HTML |
| `experiments/denoise/` | Cả team | Thử nghiệm giảm nhiễu định vị (Kalman, lọc hạt, HMM, RL...), mỗi hướng một thư mục, kết quả ra `artifacts/` |
| `data/` | Nguyên | Dữ liệu thô, không commit. Chỉ `data/README.md` được commit |

App Android nằm ở repo khác do SWE quản lý. Hai bên nối với nhau qua file JSON bản đồ (xem `_context/04_pipeline/io_spec.md`).

## Quy tắc làm việc

1. **Không over-engineer.** Làm cái nhỏ nhất chạy được. Code ưu tiên dễ đọc, dễ bảo trì. Comment trong code viết bằng tiếng Anh, rõ ràng.
2. **Nói chuyện rõ ràng.** Không tự đặt tên cho một thứ rồi gọi tên đó mà không giải thích. Lần đầu nhắc tới một khái niệm, tên file, tên bước hay thuật ngữ, phải kèm một câu nói nó là gì và nằm ở đâu.
3. **Tư duy phản biện.** Đánh giá mọi thứ từ nhiều phía. Luôn nghĩ trước các câu hỏi Ban tổ chức (BTC) và giám khảo có thể đặt ra, rồi thiết kế giải pháp để rào trước. Ví dụ: nói tới bước chân thì phải chủ động nói chuyện mỗi người bước dài ngắn khác nhau và cách xử lý. Ghi các câu hỏi đó vào `_context/01_product/cau_hoi_phan_bien.md`.
4. **Code đi kèm tài liệu.** Mỗi khi tạo file code, thêm hàm hay thay đổi hành vi, cập nhật file md liên quan: trong `_context/`, hoặc README cùng cấp hay ở thư mục cha. Sau đó báo lại cho Nguyên:
   - đã làm gì, mục tiêu là gì,
   - file nào, thư mục nào, dòng nào đã đổi (code và tài liệu),
   - tình trạng git (nhánh, đã commit hay chưa, đã push hay chưa).
5. **Commit và pull request không ghi Claude là đồng tác giả.** Không thêm dòng `Co-Authored-By` của Claude, không thêm Claude làm contributor, không thêm dòng "Generated with Claude Code".
6. **Git.** Chỉ commit khi Nguyên yêu cầu. Lời commit, tiêu đề và mô tả pull request viết tiếng Anh. Mỗi việc làm trên một nhánh phụ tạo từ `main` (`git checkout -b <tên nhánh>`), không commit thẳng lên `main`. Nguyên squash merge nhánh phụ vào `main`.
7. **Báo trước khi chạy tác vụ tốn credit.** Mọi bước gọi model trong pipeline chạy bằng Codex CLI (`codex exec`), dùng credit OpenAI có hạn: 100 USD. Claude chỉ dùng để code và thiết kế, không gọi Claude trong pipeline. Trước mỗi lần chạy Codex, báo Nguyên: chạy gì, trên bao nhiêu file, ước tính tốn bao nhiêu. Chờ đồng ý rồi mới chạy.
8. **Kiểm thử.** Dùng pytest, dữ liệu kiểm thử là fixture lấy từ bộ đáp án gán tay (ground truth) trong `generate_map_pipeline/tests/`. Làm ground truth trước, viết test sau.

## Quy tắc về dữ liệu và code

- Tài liệu viết tiếng Việt, câu ngắn, tường minh, không dùng gạch dài.
- Không commit dữ liệu thô (ảnh, ghi âm, video, file phyphox). Để ở `data/`, bản gốc trên Google Drive hoặc R2.
- Không commit khóa API hay file `.env`.
- Khi chốt một quyết định mới, ghi vào `_context/02_decisions/decisions.md` kèm ngày.
- Môi trường Python quản lý bằng uv (Python 3.13). Thư viện khai báo trong `pyproject.toml` ở gốc repo, thêm bằng `uv add <tên>`, thư viện chỉ dùng cho test thêm bằng `uv add --dev <tên>`. Commit cả `uv.lock`.
- Mọi lệnh Python đều chạy trong môi trường ảo `.venv` ở gốc repo, qua `uv run` (ví dụ `uv run python script.py`, `uv run pytest`). Không dùng `python`, `py` hay `pip install` của hệ thống, không tạo môi trường ảo khác.
- Agent được tự `uv add` khi cần thư viện mới. uv cài thư viện vào `.venv` này và ghi vào `pyproject.toml`. Báo lại thư viện đã thêm theo quy tắc 4.
