# Lối Khám: bản đồ trong bệnh viện

Dẫn đường trong nhà cho người đi khám bệnh: tìm phòng, đường đi ngắn nhất qua nhiều tầng, chỉ đường theo mốc nhìn thấy được.
Dự thi hackathon Tasco "Xây dựng lớp ứng dụng cho bản đồ của người Việt".

## Thư mục

- `_context/`: bối cảnh dự án, quyết định, spec. Bắt đầu đọc từ `_context/README.md`.
- `generate_map_pipeline/`: pipeline sinh JSON bản đồ từ ảnh sơ đồ tầng và dữ liệu đi bộ.
- `data/`: dữ liệu thô, không commit. Cách tổ chức xem `data/README.md`.
- `src/`: web app bản đồ và dẫn đường (HTML, CSS, JS thuần, server Node.js Express).

App Android nằm ở repo khác do SWE quản lý.

## Chạy thử

Cần cài [uv](https://docs.astral.sh/uv/). uv tự tải Python 3.13 và cài thư viện theo `pyproject.toml`.

```bash
uv sync
```

```bash
uv run generate_map_pipeline/tools/pdr_phyphox.py data/<thư mục export phyphox>
```

```bash
uv run pytest
```

## Chạy thử web

Web app nằm trong `src/`. Cần Node.js 18 trở lên.

```bash
cd src
npm install
npm start
```

Mở http://localhost:3000. Đổi cổng bằng biến môi trường `PORT`. Khi sửa code server, chạy `npm run dev` để server tự khởi động lại.

Cấu trúc:

- `src/server.js`: server Express. Phục vụ giao diện trong `public/` và 2 API:
  - `GET /api/floors`: danh sách tầng kèm toàn bộ dữ liệu bản đồ.
  - `GET /api/route?from=tang-2:48&to=tang-3:4&pref=any`: tìm đường. `from`, `to` có dạng `<mã tầng>:<số thứ tự phòng>`. `pref` là `any` (nhanh nhất), `elevator` (chỉ thang máy) hoặc `stair` (chỉ thang bộ).
- `src/routing.js`: thuật toán tìm đường, chép từ bản HTML mẫu. Vẽ phòng lên lưới ô 4 px, bỏ các khe hẹp hơn 20 px, chạy A* giữa mép hai phòng. Đi khác tầng thì thử mọi thang nối hai tầng, giữ đường ngắn nhất.
- `src/data/`: JSON bản đồ tầng 2, tầng 3, chép từ `floorplan-to-json/examples/building/`. Tầng 1 chưa có dữ liệu.
- `src/public/`: giao diện. Màn hình rộng: panel bên trái, bản đồ bên phải. Màn hình hẹp (từ 760 px trở xuống): bản đồ toàn màn hình, panel thành bảng kéo ở đáy.

Giao diện có 2 chế độ xem. "Tất cả" là các tầng xếp chồng nhìn nghiêng (3D). Chạm một tầng thì camera hạ xuống thành mặt bằng 2D của tầng đó trong 0,9 giây. Màn hình đứng thì mặt bằng xoay 90 độ cho vừa.

Giả định tạm, nằm ở đầu `src/server.js`: 1 px trên sơ đồ bằng 0,08 m, đi bộ 1,1 m/s, mỗi lần đổi tầng mất 40 giây. Thay bằng `px_per_m` thật khi pipeline có dữ liệu đi bộ (xem `_context/04_pipeline/io_spec.md`).

