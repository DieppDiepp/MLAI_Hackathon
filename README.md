# Lối Khám: bản đồ trong bệnh viện

Dẫn đường trong nhà cho người đi khám bệnh: tìm phòng, đường đi ngắn nhất qua nhiều tầng, chỉ đường theo mốc nhìn thấy được.
Dự thi hackathon Tasco "Xây dựng lớp ứng dụng cho bản đồ của người Việt".

## Thư mục

- `_context/`: bối cảnh dự án, quyết định, spec. Bắt đầu đọc từ `_context/README.md`.
- `generate_map_pipeline/`: pipeline sinh JSON bản đồ từ ảnh sơ đồ tầng và dữ liệu đi bộ.
- `data/`: dữ liệu thô, không commit. Cách tổ chức xem `data/README.md`.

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
