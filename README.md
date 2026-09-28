# Lối Khám: bản đồ trong bệnh viện

Dẫn đường trong nhà cho người đi khám bệnh: tìm phòng, đường đi ngắn nhất qua nhiều tầng, chỉ đường theo mốc nhìn thấy được.
Dự thi hackathon Tasco "Xây dựng lớp ứng dụng cho bản đồ của người Việt".

## Thư mục

- `_context/`: bối cảnh dự án, quyết định, spec. Bắt đầu đọc từ `_context/README.md`.
- `generate_map_pipeline/`: pipeline sinh JSON bản đồ từ ảnh sơ đồ tầng và dữ liệu đi bộ.

App Android nằm ở repo hoặc thư mục riêng do SWE khởi tạo.

## Chạy thử

```bash
py -3.13 -m pip install -r generate_map_pipeline/requirements.txt
py -3.13 generate_map_pipeline/tools/pdr_phyphox.py data/<thư mục export phyphox>
```
