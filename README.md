# AgriTrace — Hệ thống Truy xuất Nguồn gốc Nông sản

Nền tảng quản lý và truy xuất nguồn gốc nông sản xuyên suốt chuỗi cung ứng (`Nông trại → Sơ chế → Phân phối → Bán lẻ → Người tiêu dùng`), tích hợp **SHA-256 Hash Chain**, **Phả hệ tách/gộp lô (Batch Lineage)**, **Chuyển giao 2 bước**, **Thu hồi lan truyền & Truy vết ngược**, cùng **Dịch vụ AI** (Kiểm định quả YOLO11s & Nhật ký giọng nói Whisper + LLM).

## Thành phần chính
- **Back-end:** `AgriTrace.API` + `AgriTrace.Application` + `AgriTrace.Domain` + `AgriTrace.Infrastructure.Sqlserver` (.NET 10, Clean Architecture, MediatR CQRS, EF Core 10, SQL Server)
- **Front-end:** `Agritrace.Frontend` (React 19, Vite 6, Ant Design 6, Tailwind CSS, Redux Toolkit, TanStack Query, React Flow)
- **AI Service:** `AgriTrace.AI` (FastAPI, YOLO11s Fruit QC, faster-whisper STT, LLM Diary Extraction)
- **Tài liệu & CSDL:** Xem đầy đủ tại [docs/README.md](docs/README.md) và script khởi tạo [docs/AgriDB.sql](docs/AgriDB.sql).
