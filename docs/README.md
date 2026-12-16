# Tài liệu Hệ thống Truy xuất Nguồn gốc Nông sản — AgriTrace

> **Phiên bản tài liệu:** Cập nhật đồng bộ 100% với mã nguồn hiện hành (12/2026)  
> **Lưu trữ tài liệu cũ:** Các bản nháp và tài liệu tách lẻ trước đây được lưu dự phòng tại `docs/archive/`.  
> **Script SQL khởi tạo duy nhất:** `docs/AgriDB.sql`.

---

## Mục lục

1. [Tổng quan hệ thống](#1-tổng-quan-hệ-thống)
2. [Kiến trúc & Cấu trúc mã nguồn](#2-kiến-trúc--cấu-trúc-mã-nguồn)
3. [Phân quyền (RBAC) & Loại hình tổ chức](#3-phân-quyền-rbac--loại-hình-tổ-chức)
4. [Quy trình nghiệp vụ cốt lõi](#4-quy-trình-nghiệp-vụ-cốt-lõi)
5. [Thiết kế Cơ sở dữ liệu (14 bảng)](#5-thiết-kế-cơ-sở-dữ-liệu-14-bảng)
6. [Đặc tả REST API](#6-đặc-tả-rest-api)
7. [Kiến trúc & Màn hình Front-end](#7-kiến-trúc--màn-hình-front-end)
8. [Dịch vụ AI (AgriTrace.AI)](#8-dịch-vụ-ai-agritraceai)
9. [Hướng dẫn cài đặt, chạy & kiểm thử](#9-hướng-dẫn-cài-đặt-chạy--kiểm-thử)

---

## 1. Tổng quan hệ thống

**AgriTrace** là hệ thống quản lý và truy xuất nguồn gốc nông sản xuyên suốt chuỗi cung ứng từ **Nông trại (`FARM`) → Cơ sở sơ chế/chế biến (`PROCESSOR`) → Nhà phân phối (`DISTRIBUTOR`) → Cửa hàng bán lẻ (`RETAILER`) → Người tiêu dùng (quét QR công khai)**.

### Các đặc trưng kỹ thuật nổi bật
- **Toàn vẹn dữ liệu bằng chuỗi băm SHA-256 (Hash Chain):** Mỗi sự kiện chuỗi cung ứng (`SupplyChainEvents`) được băm nối tiếp (`PreviousHash → CurrentHash`) độc lập theo từng lô, cho phép phát hiện mọi hành vi sửa đổi trực tiếp trong CSDL.
- **Phả hệ lô (Batch Lineage) & kế thừa xuyên suốt:** Hỗ trợ tách lô (`SPLIT`), gộp lô (`MERGE`) nhiều tầng; tự động kế thừa kết quả kiểm định (`PASS`), cảnh báo thu hồi (`Recalls`) và hiển thị lịch sử sự kiện tổ tiên có gắn nhãn rõ nguồn (`Từ lô nguồn BTH-...`).
- **Chuyển giao 2 bước (Two-step Transfer):** Bên gửi khởi tạo yêu cầu chuyển giao, bên nhận kiểm tra và bấm **Nhận hàng** hoặc **Từ chối** (kèm lý do); lô bị từ chối được hoàn trả về bên gửi và lưu lịch sử tại tab **Đã từ chối**.
- **Thu hồi lan truyền & Truy vết ngược:** Kích hoạt thu hồi tự động lan truyền xuống toàn bộ lô con/lô gộp; trang Truy vết ngược (`Traceback`) cho phép truy tìm nguồn gốc và toàn bộ phạm vi ảnh hưởng.
- **Tích hợp AI thực chiến (`AgriTrace.AI`):**
  - Ghi nhật ký canh tác bằng giọng nói (Whisper STT) hoặc văn bản tự nhiên (LLM Extraction).
  - Kiểm định chất lượng quả bằng thị giác máy tính (YOLO11s) gợi ý `PASS`/`FAIL` theo ngưỡng 90%.
  - Kiểm tra thời gian cách ly thuốc BVTV (PHI) và trợ lý nông nghiệp.

---

## 2. Kiến trúc & Cấu trúc mã nguồn

Hệ thống gồm **3 thành phần chạy độc lập** giao tiếp qua HTTP/REST:

```
┌───────────────────────────┐        HTTP/JSON (JWT)        ┌─────────────────────────────────┐
│   agritrace-frontend      │ ────────────────────────────► │   AgriTrace.API (.NET 10)       │
│   React 19 + Vite + AntD  │ ◄──────────────────────────── │   Clean Architecture + CQRS     │
└───────────────────────────┘                               └───────────┬───────────────┬─────┘
                                                                        │               │
                                                              EF Core 10│      HTTP/JSON│
                                                                        ▼               ▼
                                                            ┌─────────────────┐ ┌────────────────────┐
                                                            │   SQL Server    │ │  AgriTrace.AI      │
                                                            │   (AgriDB)      │ │  FastAPI + YOLO11s │
                                                            └─────────────────┘ │  + Whisper + LLM   │
                                                                                └────────────────────┘
```

### Cấu trúc thư mục
```text
AgriTrace-Backend-feature-CleanArchitechture/
├── AgriTrace.slnx                        # Solution .NET 10
├── AgriTrace.Domain/                     # Thực thể nghiệp vụ, hằng số, interface repository, ngoại lệ miền
├── AgriTrace.Application/                # Use-case (MediatR CQRS), DTO, Validation, Abstractions
│   └── Features/
│       ├── Analytics/                    # Dashboard, phân bố lô, thời gian xử lý, truy vết ngược
│       ├── Auth/                         # Đăng nhập, Refresh Token Rotation, đổi mật khẩu
│       ├── Batches/                      # CRUD lô, tách/gộp, chuyển giao 2 bước, ảnh, phả hệ, hủy lô
│       ├── Events/                       # Ghi sự kiện, lịch sử kế thừa, xác minh Hash Chain
│       ├── Organizations/                # Quản lý tổ chức
│       ├── Products/                     # Danh mục sản phẩm & ảnh sản phẩm
│       ├── PublicTrace/                  # Tra cứu QR công khai (cache 10 phút)
│       ├── Quality/                      # Kiểm định chất lượng, kiểm định lại, chứng nhận
│       ├── Recalls/                      # Lệnh thu hồi lan truyền & thông báo
│       ├── Seasons/                      # Mùa vụ & nhật ký canh tác (PHI, thu hoạch)
│       └── Users/                        # Quản lý người dùng & ảnh đại diện
├── AgriTrace.Infrastructure.Sqlserver/   # EF Core DbContext, DataModels, Repositories, Auth/Cache/File services
├── AgriTrace.API/                        # Controllers, Middleware xử lý lỗi chuẩn, Swagger, wwwroot/uploads
├── AgriTrace.AI/                         # Dịch vụ AI Python (FastAPI, faster-whisper, YOLO11s, OpenAI-compatible LLM)
├── agritrace-frontend/                   # SPA React 19 + Vite + Ant Design 6 + Redux Toolkit + TanStack Query
├── tests/
│   ├── AgriTrace.Domain.Tests/           # Unit tests quy tắc miền (xUnit)
│   ├── AgriTrace.Application.Tests/      # Unit tests handlers (xUnit + NSubstitute)
│   └── AgriTrace.API.IntegrationTests/   # Integration tests API
└── docs/                                 # Tài liệu hợp nhất (README.md), SQL scripts & archive/
```

---

## 3. Phân quyền (RBAC) & Loại hình tổ chức

### 3.1. Vai trò người dùng (5 vai trò)
| Vai trò | Phạm vi tổ chức | Mô tả trách nhiệm |
|---|---|---|
| `ADMIN` | Toàn hệ thống (`OrganizationId = null`) | Quản trị tổ chức, tài khoản toàn hệ thống, xem tổng quan, quản lý thu hồi, truy vết ngược, xác minh Hash Chain. |
| `ORGADMIN` | Thuộc 1 tổ chức cụ thể | Quản lý tài khoản nội bộ tổ chức (không được tạo/gán `ADMIN` hoặc `INSPECTOR`), quản lý sản phẩm (nếu là `FARM`), mùa vụ, lô hàng, chuyển giao, tách/gộp lô, xem biểu đồ nội bộ. |
| `FARMER` | Thuộc tổ chức `FARM` | Quản lý mùa vụ, ghi nhật ký canh tác (thủ công hoặc AI giọng nói/văn bản), tạo lô hàng từ mùa vụ đã thu hoạch, yêu cầu kiểm định lại / hủy lô không đạt. |
| `OPERATOR` | Thuộc `FARM`, `PROCESSOR`, `DISTRIBUTOR`, `RETAILER` | Ghi sự kiện vận hành, chuyển giao 2 bước, xác nhận/từ chối nhận hàng, tách/gộp lô (tại `PROCESSOR`/`DISTRIBUTOR`). |
| `INSPECTOR` | **Độc lập** (`OrganizationId = null`) | Kiểm định chất lượng lô hàng (có hỗ trợ AI QC), cấp/thu hồi chứng nhận, xác minh Hash Chain, kích hoạt/giải quyết lệnh thu hồi, thực hiện truy vết ngược. |

> **Nguyên tắc độc lập của Kiểm định viên:** Tài khoản `INSPECTOR` luôn có `OrganizationId = null` ở cả tầng Domain, Application, Repository và UI nhằm đảm bảo tính khách quan khi kiểm định lô hàng của mọi tổ chức.

### 3.2. Loại hình tổ chức (4 loại)
| Loại (`Organizations.Type`) | Ý nghĩa | Quyền nghiệp vụ đặc thù |
|---|---|---|
| `FARM` | Nông trại / Hợp tác xã | Tạo sản phẩm, tạo mùa vụ, ghi nhật ký canh tác, tạo lô sau thu hoạch, chuyển giao lô đã kiểm định `PASS` sang `PROCESSOR`/`DISTRIBUTOR`. |
| `PROCESSOR` | Cơ sở sơ chế / Chế biến | Nhận chuyển giao 2 bước, ghi sự kiện `PROCESS`/`PACKAGE`/`TRANSPORT`/`RECEIVE`, tách lô (`SPLIT`), gộp lô (`MERGE`), chuyển giao sang `DISTRIBUTOR`/`RETAILER`. |
| `DISTRIBUTOR` | Nhà phân phối | Nhận chuyển giao 2 bước, tách/gộp lô, ghi sự kiện `TRANSPORT`/`RECEIVE`, chuyển giao sang `RETAILER`. |
| `RETAILER` | Cửa hàng bán lẻ / Siêu thị | Nhận chuyển giao 2 bước, ghi sự kiện `RECEIVE`, bán ra cho người tiêu dùng cuối (không chuyển giao tiếp). |

### 3.3. Ma trận quyền chức năng
| Chức năng | `ADMIN` | `ORGADMIN` | `FARMER` | `OPERATOR` | `INSPECTOR` | Công khai |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| Quản lý tổ chức | ✓ | — | — | — | — | — |
| Quản lý người dùng | ✓ | ✓ (nội bộ) | — | — | — | — |
| Quản lý sản phẩm | ✓ | ✓ (`FARM`) | Xem | Xem | Xem | — |
| Quản lý mùa vụ & nhật ký + AI Diary | ✓ | ✓ (`FARM`) | ✓ (`FARM`) | — | Xem | — |
| Tạo lô hàng từ mùa vụ | ✓ | ✓ (`FARM`) | ✓ (`FARM`) | — | — | — |
| Chuyển giao 2 bước (Gửi/Nhận/Từ chối) | ✓ | ✓ | — | ✓ | — | — |
| Tách lô / Gộp lô | ✓ | ✓ (`PROC`/`DIST`) | — | ✓ (`PROC`/`DIST`) | — | — |
| Ghi sự kiện chuỗi cung ứng | ✓ | ✓ | ✓ | ✓ | ✓ (`INSPECT`) | — |
| Xác minh toàn vẹn Hash Chain | ✓ | — | — | — | ✓ | — |
| Kiểm định & AI QC / Cấp chứng nhận | Xem / AI QC | Xem / AI QC | AI QC | AI QC | ✓ (Toàn quyền) | — |
| Yêu cầu kiểm định lại / Hủy lô lỗi | ✓ | ✓ | ✓ | ✓ | — | — |
| Thu hồi & Truy vết ngược | ✓ | — | — | — | ✓ | — |
| Tra cứu QR & Phả hệ công khai | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |

---

## 4. Quy trình nghiệp vụ cốt lõi

### 4.1. Mùa vụ & Nhật ký canh tác (`CropSeasons` & `SeasonLogs`)
1. **Tạo mùa vụ:** Trạng thái khởi đầu là `PLANNED` (Lên kế hoạch), **Ngày bắt đầu mặc định bằng ngày tạo** (không cho sửa lùi/tiến khi tạo).
2. **Vòng đời mùa vụ:** `PLANNED` → `GROWING` (Đang canh tác) → `HARVESTED` (Đã thu hoạch) → `CLOSED` (Đã đóng) hoặc `CANCELLED` (Đã hủy).
3. **Ghi nhật ký canh tác:**
   - **Không được ghi nhật ký khi mùa vụ đang ở trạng thái `PLANNED`**; chỉ cho phép khi `GROWING` hoặc `HARVESTED`.
   - Hỗ trợ nhập thủ công hoặc dùng **AI Trích xuất Nhật ký** (ghi âm trực tiếp bằng micro hoặc nhập câu mô tả tự nhiên).
   - Người dùng được phép điều chỉnh **Ngày thực hiện (`ActivityDate`)** linh hoạt.
   - **Ràng buộc cách ly thuốc BVTV (PHI):** Khi ghi hoạt động `SPRAYING` có `PreHarvestIntervalDays`, hệ thống tự tính ngày thu hoạch an toàn (`SafeHarvestDate = ActivityDate + PHI`) và chặn chuyển sang `HARVESTED` trước ngày an toàn.
   - **Ràng buộc sự kiện Thu hoạch (`HARVESTING`):** Ngày ghi nhật ký `HARVESTING` phải **sau hoặc bằng toàn bộ các nhật ký khác**; và **sau khi đã có nhật ký `HARVESTING` thì không cho phép thêm bất kỳ nhật ký nào khác**.
4. **Chuyển sang `HARVESTED`:** Cho phép chọn **Ngày thu hoạch thực tế** từ sau ngày ghi nhật ký `HARVESTING` trở đi và nhập **Sản lượng thực tế (kg)**.

### 4.2. Tạo lô hàng & Quản lý sản lượng (`Batches`)
- Chỉ tạo lô từ mùa vụ ở trạng thái `HARVESTED` (hoặc `GROWING` hợp lệ) và tổng khối lượng các lô không được vượt quá sản lượng mùa vụ (khóa giao dịch `UPDLOCK, HOLDLOCK` chống tranh chấp đồng thời).
- Hệ thống tự sinh mã lô (`BTH-yyyyMMdd-NNN`), mã QR (`https://agritrace.vn/trace/{batchId}`) và tự động ghi sự kiện `HARVEST` đầu tiên vào chuỗi băm.

### 4.3. Kiểm định chất lượng, AI QC, Kiểm định lại & Hủy lô
- Kiểm định viên (`INSPECTOR`) xem danh sách lô chờ kiểm định, có thể tải ảnh mẫu quả lên **AI QC (YOLO11s)** để nhận thống kê số quả Đạt/Hỏng, tỷ lệ đạt (%) và gợi ý `PASS` (≥ 90%) hoặc `FAIL` (< 90%).
- Khi tạo phiếu kiểm định:
  - Kết quả `PASS`: Cho phép cấp chứng nhận (`Certificates` — tệp PDF/ảnh kiểm tra chữ ký magic bytes) và cho phép nông trại chuyển giao lô đi.
  - Kết quả `FAIL`: Chủ lô (`FARMER`/`OPERATOR`/`ORGADMIN`) có tối đa **3 lần yêu cầu kiểm định lại** (`REINSPECTION_REQUESTED`, hiển thị nhãn riêng `Nông trại · Yêu cầu kiểm định lại` trên timeline) hoặc chủ động **Hủy lô** (`BATCH_CANCELLED`, đưa số lượng về `0`). Sau 3 lần `FAIL` sẽ khóa không cho yêu cầu kiểm định lại nữa.

### 4.4. Chuyển giao 2 bước (Two-step Transfer)
1. **Bước 1 — Khởi tạo chuyển giao:** Đơn vị đang giữ lô (không phải `RETAILER`, lô không bị thu hồi, số lượng > 0, không bị `FAIL`; nếu là `FARM` bắt buộc đã `PASS`) chọn tổ chức đích hợp lệ và gửi yêu cầu (`TRANSFER_REQUEST`).
2. **Bước 2 — Phản hồi tại tab `Chờ nhận hàng`:**
   - **Xác nhận nhận hàng (`TRANSFER_ACCEPTED`):** Chuyển `CurrentOrganizationId` sang bên nhận, ghi sự kiện vào Hash Chain và gửi thông báo.
   - **Từ chối nhận hàng (`TRANSFER_REJECTED`):** Giữ nguyên quyền sở hữu cho bên gửi, lưu lý do từ chối, gửi thông báo cho bên gửi và hiển thị lô đó trong tab **`Đã từ chối`** của bên nhận để đối chiếu lịch sử.

### 4.5. Tách lô (`SPLIT`), Gộp lô (`MERGE`) & Kế thừa lịch sử
- Thực hiện bởi `PROCESSOR` hoặc `DISTRIBUTOR`.
- **Tách lô:** Tổng khối lượng các lô con không vượt quá khối lượng lô cha; tạo quan hệ `BatchRelations(SPLIT)` và ghi sự kiện `SPLIT`.
- **Gộp lô:** Chọn ≥ 2 lô nguồn cùng sản phẩm, cùng tổ chức đang giữ; tạo quan hệ `BatchRelations(MERGE)`, tự động tính hạng chất lượng thấp nhất (`QualityGrades.ResolveMerged`), hạn sử dụng sớm nhất và kế thừa `SeasonId` nếu cùng mùa vụ.
- **Kế thừa tự động:**
  - Kế thừa kết quả kiểm định `PASS` (nếu các lô nguồn đạt và không có lô nào `FAIL`).
  - Kế thừa trạng thái thu hồi nếu bất kỳ lô nguồn nào bị thu hồi.
  - **Hiển thị lịch sử sự kiện kế thừa:** Khi xem chi tiết lô nội bộ (`EventTimeline`) hoặc quét QR công khai (`PublicTracePage`), hệ thống tự động duyệt ngược phả hệ để hiển thị đầy đủ các sự kiện tổ tiên tính đến thời điểm tách/gộp, gắn nhãn rõ **`Từ lô nguồn BTH-...`** (có thể bấm nhảy sang lô nguồn), trong khi vẫn giữ nguyên Hash Chain độc lập của từng lô.

### 4.6. Thu hồi lan truyền & Truy vết ngược (`Recalls` & `Traceback`)
- `ADMIN` / `INSPECTOR` kích hoạt lệnh thu hồi trên một lô với mức độ (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`) và lý do.
- Hệ thống tự động **lan truyền thu hồi** xuống toàn bộ các lô con/lô gộp dẫn xuất trong phả hệ, cập nhật `IsRecalled = true`, ghi sự kiện `RECALL` và gửi thông báo tới các tổ chức liên quan.
- Khi bấm **Giải quyết (`Resolve`)**: Chuyển trạng thái lệnh thu hồi sang `RESOLVED`, đồng thời vẫn giữ dấu vết lịch sử sự kiện thu hồi và trạng thái đã từng thu hồi rõ ràng trên phả hệ.
- Trang **Truy vết ngược (`/analytics/traceback`)**: Nhập mã lô để xem toàn bộ chuỗi tổ tiên, phạm vi ảnh hưởng và xuất thông tin phục vụ xử lý sự cố.

---

## 5. Thiết kế Cơ sở dữ liệu (14 bảng)

Hệ quản trị CSDL: **Microsoft SQL Server** (`AgriDB`).

| STT | Tên bảng | Chức năng chính |
|---:|---|---|
| 1 | `Organizations` | Lưu thông tin các tổ chức tham gia chuỗi cung ứng (`FARM`, `PROCESSOR`, `DISTRIBUTOR`, `RETAILER`). |
| 2 | `Users` | Quản lý tài khoản, vai trò RBAC (`ADMIN`, `ORGADMIN`, `FARMER`, `OPERATOR`, `INSPECTOR`), hồ sơ cá nhân. |
| 3 | `RefreshTokens` | Lưu hash của Refresh Token hỗ trợ cơ chế quay vòng (Rotation) và thu hồi phiên đăng nhập. |
| 4 | `Notifications` | Lưu thông báo thời gian thực cho người dùng (chuyển giao, từ chối, kiểm định, thu hồi). |
| 5 | `Products` | Danh mục sản phẩm nông sản thuộc nông trại (mã sản phẩm, giống, đơn vị, hạn sử dụng, bảo quản). |
| 6 | `CropSeasons` | Quản lý mùa vụ canh tác (mã mùa vụ, lô đất, diện tích, sản lượng dự kiến/thực tế, trạng thái). |
| 7 | `SeasonLogs` | Nhật ký canh tác chi tiết theo mùa vụ (làm đất, gieo trồng, bón phân, phun thuốc BVTV + PHI, thu hoạch). |
| 8 | `Batches` | Thực thể trung tâm quản lý lô hàng (mã lô, khối lượng, QR, hạng chất lượng, HSD, trạng thái thu hồi, liên kết cha/gốc). |
| 9 | `BatchRelations` | Lưu đồ thị quan hệ tách lô (`SPLIT`) và gộp lô (`MERGE`) giữa `SourceBatchId` và `TargetBatchId`. |
| 10 | `BatchImages` | Lưu bộ sưu tập hình ảnh đính kèm của lô hàng / sự kiện. |
| 11 | `SupplyChainEvents` | Chuỗi sự kiện bất biến theo lô với `PreviousHash` và `CurrentHash` (SHA-256). |
| 12 | `Inspections` | Phiếu kiểm định chất lượng lô hàng (`PASS`, `FAIL`, `PENDING`) kèm ghi chú và kiểm định viên. |
| 13 | `Certificates` | Chứng nhận chất lượng (VietGAP, GlobalGAP, Hữu cơ…) gắn với lô và phiếu kiểm định, quản lý hiệu lực/thu hồi. |
| 14 | `Recalls` | Quản lý lệnh thu hồi lô hàng, mức độ nghiêm trọng, lý do và thời điểm giải quyết. |

> Chi tiết DDL tạo đầy đủ 16 bảng, index và dữ liệu mẫu nằm tại [AgriDB.sql](file:///Users/truongmanhtuan/Downloads/Duan/AgriTrace-Backend-feature-CleanArchitechture/docs/AgriDB.sql).

---

## 6. Đặc tả REST API

**Base URL (Back-end):** `http://localhost:5000/api` (hoặc cổng cấu hình trong `launchSettings.json`)  
**Xác thực:** `Authorization: Bearer <accessToken>` (trừ các endpoint `[AllowAnonymous]`).

### 6.1. Xác thực (`/api/auth`)
| Method | Endpoint | Quyền | Mô tả |
|---|---|---|---|
| `POST` | `/api/auth/login` | Công khai | Đăng nhập, trả về Access Token + Refresh Token + thông tin user. |
| `POST` | `/api/auth/refresh-token` | Công khai | Cấp lại cặp token mới (Refresh Token Rotation). |
| `POST` | `/api/auth/logout` | Đã đăng nhập | Thu hồi Refresh Token hiện tại. |
| `GET` | `/api/auth/me` | Đã đăng nhập | Lấy thông tin người dùng đang đăng nhập. |
| `PUT` | `/api/auth/change-password` | Đã đăng nhập | Đổi mật khẩu cá nhân. |

### 6.2. Tổ chức & Người dùng (`/api/organizations`, `/api/users`)
| Method | Endpoint | Quyền | Mô tả |
|---|---|---|---|
| `GET` | `/api/organizations` | `ADMIN` | Danh sách tổ chức (mới tạo lên đầu, có lọc/phân trang). |
| `GET` | `/api/organizations/{id}` | Đã đăng nhập | Xem chi tiết tổ chức. |
| `POST` | `/api/organizations` | `ADMIN` | Tạo tổ chức mới. |
| `PUT` | `/api/organizations/{id}` | `ADMIN` | Cập nhật thông tin tổ chức. |
| `PATCH` | `/api/organizations/{id}/status` | `ADMIN` | Kích hoạt / vô hiệu hóa tổ chức. |
| `GET` | `/api/users` | `ADMIN, ORGADMIN` | Danh sách người dùng (có lọc theo vai trò, tổ chức, từ khóa). |
| `GET` | `/api/users/{id}` | Đã đăng nhập | Chi tiết người dùng. |
| `POST` | `/api/users` | `ADMIN, ORGADMIN` | Tạo người dùng mới (`INSPECTOR` luôn có `OrganizationId = null`). |
| `PUT` | `/api/users/{id}` | Đã đăng nhập | Cập nhật thông tin người dùng / hồ sơ cá nhân. |
| `PATCH` | `/api/users/{id}/status` | `ADMIN, ORGADMIN` | Khóa / mở khóa tài khoản. |
| `POST` / `DELETE` | `/api/users/{id}/avatar` | Đã đăng nhập | Tải lên / xóa ảnh đại diện. |

### 6.3. Sản phẩm & Mùa vụ (`/api/products`, `/api/seasons`)
| Method | Endpoint | Quyền | Mô tả |
|---|---|---|---|
| `GET` / `GET /{id}` | `/api/products` | Đã đăng nhập | Danh sách / chi tiết sản phẩm. |
| `POST` / `PUT /{id}` | `/api/products` | `ADMIN, ORGADMIN` | Tạo / sửa sản phẩm. |
| `POST` / `DELETE` | `/api/products/{id}/image` | `ADMIN, ORGADMIN` | Tải lên / xóa ảnh sản phẩm. |
| `GET` / `GET /{id}` | `/api/seasons` | Đã đăng nhập | Danh sách / chi tiết mùa vụ. |
| `GET` | `/api/seasons/{id}/allocation` | Đã đăng nhập | Xem sản lượng đã phân bổ vào các lô và sản lượng còn lại. |
| `POST` / `PUT /{id}` | `/api/seasons` | `ADMIN, ORGADMIN, FARMER` | Tạo / cập nhật mùa vụ. |
| `PATCH` | `/api/seasons/{id}/status` | `ADMIN, ORGADMIN, FARMER` | Chuyển trạng thái mùa vụ (kiểm tra PHI khi chuyển `HARVESTED`). |
| `GET` / `POST` | `/api/seasons/{id}/logs` | Đã đăng nhập / `FARMER`+ | Xem / ghi nhật ký canh tác mùa vụ. |
| `POST` | `/api/seasons/ai-diary/text` | `ADMIN, ORGADMIN, FARMER` | Gọi AI trích xuất nhật ký từ văn bản tự nhiên. |
| `POST` | `/api/seasons/ai-diary/voice` | `ADMIN, ORGADMIN, FARMER` | Gọi AI chuyển giọng nói thành văn bản và trích xuất nhật ký. |

### 6.4. Lô hàng, Chuyển giao, Tách/Gộp & Sự kiện (`/api/batches`)
| Method | Endpoint | Quyền | Mô tả |
|---|---|---|---|
| `GET` / `GET /{id}` | `/api/batches` | Đã đăng nhập | Danh sách / chi tiết lô hàng. |
| `POST` | `/api/batches` | `ADMIN, ORGADMIN, FARMER` | Tạo lô hàng mới từ mùa vụ (kiểm tra vượt sản lượng). |
| `POST` | `/api/batches/{batchId}/split` | `ADMIN, ORGADMIN, OPERATOR` | Tách lô thành nhiều lô con (`PROCESSOR`/`DISTRIBUTOR`). |
| `POST` | `/api/batches/merge` | `ADMIN, ORGADMIN, OPERATOR` | Gộp nhiều lô nguồn cùng sản phẩm, cùng tổ chức. |
| `GET` | `/api/batches/incoming-transfers` | `ADMIN, ORGADMIN, OPERATOR` | Danh sách lô đang chờ tổ chức hiện tại xác nhận nhận hàng. |
| `GET` | `/api/batches/rejected-transfers` | `ADMIN, ORGADMIN, OPERATOR` | Danh sách lô mà tổ chức hiện tại đã từ chối nhận hàng. |
| `GET` | `/api/batches/{batchId}/transfer-targets` | `ADMIN, ORGADMIN, OPERATOR` | Danh sách tổ chức đích hợp lệ để chuyển giao. |
| `POST` | `/api/batches/{batchId}/transfer` | `ADMIN, ORGADMIN, OPERATOR` | Bước 1: Gửi yêu cầu chuyển giao lô. |
| `POST` | `/api/batches/{batchId}/transfer/accept` | `ADMIN, ORGADMIN, OPERATOR` | Bước 2: Xác nhận nhận lô hàng. |
| `POST` | `/api/batches/{batchId}/transfer/reject` | `ADMIN, ORGADMIN, OPERATOR` | Bước 2: Từ chối nhận lô hàng (kèm lý do). |
| `GET` | `/api/batches/{batchId}/events` | Đã đăng nhập | Lấy chuỗi sự kiện của lô + `inheritedItems` (lịch sử tổ tiên). |
| `POST` | `/api/batches/{batchId}/events` | `ADMIN, ORGADMIN, FARMER, OPERATOR, INSPECTOR` | Ghi sự kiện mới vào Hash Chain của lô. |
| `GET` | `/api/batches/{batchId}/events/verify-integrity` | `ADMIN, INSPECTOR` | Xác minh toàn vẹn chuỗi băm SHA-256. |
| `POST` | `/api/batches/{batchId}/cancel` | `ADMIN, ORGADMIN, FARMER, OPERATOR` | Hủy / tiêu hủy lô không đạt kiểm định. |
| `GET` | `/api/batches/{batchId}/qr-code` | Đã đăng nhập | Sinh ảnh PNG mã QR của lô hàng. |
| `POST` | `/api/batches/{batchId}/images` | `ADMIN, ORGADMIN, FARMER, OPERATOR` | Tải ảnh minh chứng cho lô hàng. |

### 6.5. Kiểm định & Chứng nhận (`/api/inspections`, `/api/certificates`)
| Method | Endpoint | Quyền | Mô tả |
|---|---|---|---|
| `GET` | `/api/inspections` | `ADMIN, INSPECTOR, ORGADMIN` | Danh sách phiếu kiểm định. |
| `GET` | `/api/inspections/pending` | `ADMIN, INSPECTOR, ORGADMIN` | Danh sách lô đang chờ kiểm định. |
| `GET` | `/api/inspections/{inspectionId}` | `ADMIN, INSPECTOR, ORGADMIN` | Chi tiết phiếu kiểm định. |
| `GET` | `/api/batches/{batchId}/inspections` | `ADMIN, ORGADMIN, INSPECTOR` | Lịch sử kiểm định của một lô. |
| `POST` | `/api/batches/{batchId}/inspections` | `INSPECTOR` | Tạo phiếu kiểm định (`PASS`/`FAIL`/`PENDING`). |
| `POST` | `/api/batches/{batchId}/inspections/request-reinspection` | `ADMIN, ORGADMIN, FARMER, OPERATOR` | Yêu cầu kiểm định lại sau khắc phục (tối đa 3 lần `FAIL`). |
| `POST` | `/api/inspections/ai-qc` | Đã đăng nhập | Gửi ảnh mẫu quả sang dịch vụ AI YOLO11s để phân tích đạt/hỏng. |
| `GET` | `/api/certificates` / `/api/batches/{batchId}/certificates` | `ADMIN, ORGADMIN, INSPECTOR` | Danh sách chứng nhận. |
| `POST` | `/api/batches/{batchId}/certificates` | `INSPECTOR` | Cấp chứng nhận cho lô đã kiểm định đạt. |
| `POST` | `/api/certificates/files` | `INSPECTOR` | Tải tệp chứng nhận PDF/ảnh (kiểm tra magic bytes). |
| `PATCH` | `/api/certificates/{certificateId}` / `/revoke` | `ADMIN, ORGADMIN, INSPECTOR` | Gia hạn / thu hồi chứng nhận. |

### 6.6. Thu hồi, Thông báo, Thống kê & Tra cứu công khai
| Method | Endpoint | Quyền | Mô tả |
|---|---|---|---|
| `GET` / `GET /{id}` | `/api/recalls` | `ADMIN, INSPECTOR` | Danh sách / chi tiết lệnh thu hồi. |
| `POST` | `/api/recalls` | `ADMIN, INSPECTOR` | Kích hoạt lệnh thu hồi và lan truyền xuống toàn bộ lô con/gộp. |
| `PATCH` | `/api/recalls/{id}/resolve` | `ADMIN, INSPECTOR` | Đánh dấu đã giải quyết lệnh thu hồi. |
| `GET` | `/api/notifications` / `/unread-count` | Đã đăng nhập | Danh sách thông báo & số thông báo chưa đọc. |
| `PATCH` | `/api/notifications/{id}/read` / `/read-all` | Đã đăng nhập | Đánh dấu đã đọc 1 hoặc tất cả thông báo. |
| `GET` | `/api/analytics/overview` | `ADMIN` | Thống kê tổng quan toàn hệ thống. |
| `GET` | `/api/analytics/batch-distribution` | `ADMIN, ORGADMIN` | Phân bố lô hàng theo sản phẩm/tổ chức. |
| `GET` | `/api/analytics/processing-time` | `ADMIN, ORGADMIN` | Thời gian xử lý trung bình giữa các công đoạn. |
| `GET` | `/api/analytics/traceback/{batchId}` | `ADMIN, INSPECTOR` | Truy vết ngược phả hệ và phạm vi ảnh hưởng. |
| `GET` | `/api/public/trace/{batchId}` | **Công khai** | Tra cứu nguồn gốc QR (lô, sự kiện + kế thừa tổ tiên, mùa vụ, kiểm định, chứng nhận, thu hồi). |
| `GET` | `/api/public/trace/{batchId}/lineage` | **Công khai** | Lấy đồ thị phả hệ tách/gộp lô. |

---

## 7. Kiến trúc & Màn hình Front-end

**Công nghệ:** React 19, Vite 6, Ant Design 6, Tailwind CSS, Redux Toolkit (Auth state), TanStack Query v5 (Server state & cache), React Router v7, Recharts, React Flow (đồ thị phả hệ), html5-qrcode.

### Danh sách tuyến đường (`AppRouter.jsx`)
| Đường dẫn | Phạm vi | Màn hình | Chức năng chính |
|---|---|---|---|
| `/` | Công khai | `HomePage` | Trang giới thiệu & tìm kiếm nhanh mã lô. |
| `/scan` | Công khai | `ScanPage` | Quét mã QR bằng camera hoặc tải ảnh QR / nhập mã lô. |
| `/trace/:batchId` | Công khai | `PublicTracePage` | Trang truy xuất nguồn gốc nông sản (cảnh báo thu hồi, hành trình đầy đủ gồm sự kiện kế thừa, kiểm định, chứng nhận). |
| `/trace/:batchId/lineage` | Công khai | `LineagePage` | Đồ thị phả hệ tách/gộp lô (React Flow, đường vuông góc rõ ràng, nổi bật lô thu hồi). |
| `/login` | Công khai | `LoginPage` | Đăng nhập hệ thống. |
| `/dashboard` | Nội bộ | `DashboardPage` | Bảng điều khiển tổng quan / biểu đồ phân bố & thời gian xử lý theo vai trò. |
| `/organizations` | `ADMIN` | `OrganizationsPage` | Quản lý tổ chức (mới tạo lên đầu). |
| `/users` | `ADMIN, ORGADMIN` | `UsersPage` | Quản lý tài khoản (có lọc theo tổ chức & vai trò). |
| `/products` | Nội bộ | `ProductsPage` | Quản lý danh mục sản phẩm nông sản & ảnh. |
| `/seasons` & `/seasons/:seasonId` | Nội bộ | `SeasonsPage`, `SeasonDetailPage` | Quản lý mùa vụ, ghi nhật ký canh tác (thủ công + AI giọng nói/văn bản), kiểm tra PHI. |
| `/batches` & `/batches/:batchId` | Nội bộ | `BatchesPage`, `BatchDetailPage` | Quản lý lô hàng (3 tab: `Lô hàng đang quản lý`, `Chờ nhận hàng`, `Đã từ chối`), tách/gộp lô, chuyển giao 2 bước, chuỗi sự kiện + kế thừa + nhật ký mùa vụ, QR. |
| `/batches/:batchId/lineage` | Nội bộ | `LineagePage` | Xem phả hệ lô trong giao diện quản trị. |
| `/inspections` | `ADMIN, ORGADMIN, INSPECTOR` | `InspectionsPage` | Hàng chờ kiểm định, AI QC phân tích ảnh quả, cấp/thu hồi chứng nhận. |
| `/recalls` | `ADMIN, INSPECTOR` | `RecallsPage` | Quản lý lệnh thu hồi lan truyền. |
| `/analytics/traceback/:batchId?` | `ADMIN, INSPECTOR` | `TracebackPage` | Truy vết ngược nguồn gốc và phạm vi ảnh hưởng khi xảy ra sự cố. |
| `/notifications` | Nội bộ | `NotificationsPage` | Trung tâm thông báo. |
| `/profile` | Nội bộ | `ProfilePage` | Hồ sơ cá nhân, ảnh đại diện, đổi mật khẩu. |

---

## 8. Dịch vụ AI (`AgriTrace.AI`)

Chạy trên FastAPI (`http://localhost:8000`, Swagger tại `http://localhost:8000/docs`).

### Các endpoint của `AgriTrace.AI`
| Method | Endpoint | Chức năng |
|---|---|---|
| `GET` | `/health` | Kiểm tra trạng thái dịch vụ và mô hình. |
| `POST` | `/ai/diary/text` | Trích xuất cấu trúc nhật ký canh tác (`activityType`, `activityDate`, `materialName`, `materialQuantity`, `materialUnit`, `preHarvestIntervalDays`, `description`) từ câu tiếng Việt tự nhiên. |
| `POST` | `/ai/diary/voice` | Nhận file âm thanh (ghi âm từ trình duyệt) → `faster-whisper` (model `small`) → trích xuất nhật ký canh tác. |
| `POST` | `/ai/stt` | Chỉ chuyển giọng nói sang văn bản tiếng Việt. |
| `POST` | `/ai/qc` | Phát hiện và phân loại quả Đạt / Hỏng bằng mô hình **YOLO11s** (`models/fruit_qc.pt`), trả về tỷ lệ đạt (%), ảnh chú thích bounding box và gợi ý `PASS` (≥ 90%) / `FAIL` (< 90%). |
| `POST` | `/ai/phi-check` | Kiểm tra an toàn thời gian cách ly thuốc BVTV (PHI). |
| `POST` | `/ai/assistant` | Trợ lý hỏi đáp nghiệp vụ nông nghiệp & truy xuất. |
| `POST` | `/ai/process` | Bộ điều phối tự động chọn chế độ xử lý. |

### Kết quả đánh giá mô hình YOLO11s (`models/fruit_qc.pt`)
- **Precision:** `99.36%`
- **Recall:** `99.38%`
- **mAP@0.5:** `99.69%`
- **mAP@0.5:0.95:** `98.21%`

---

## 9. Hướng dẫn cài đặt, chạy & kiểm thử

### 9.1. Khởi tạo CSDL SQL Server
Chạy duy nhất file tổng hợp `docs/AgriDB.sql` trên SQL Server (hoặc dùng `dotnet ef database update`).

Cập nhật chuỗi kết nối `ConnectionStrings:DefaultConnection` và `AiService:BaseUrl` (`http://localhost:8000`) trong `AgriTrace.API/appsettings.Development.json`.

### 9.2. Chạy Back-end (.NET 10)
```bash
cd AgriTrace-Backend-feature-CleanArchitechture
dotnet run --project AgriTrace.API
```

### 9.3. Chạy Dịch vụ AI (`AgriTrace.AI`)
```bash
cd AgriTrace-Backend-feature-CleanArchitechture/AgriTrace.AI
.venv/bin/python -m uvicorn app.main:app --host 0.0.0.0 --port 8000
```

### 9.4. Chạy Front-end (`agritrace-frontend`)
```bash
cd AgriTrace-Backend-feature-CleanArchitechture/agritrace-frontend
npm install
npm run dev
```

### 9.5. Chạy kiểm thử tự động
```bash
# Kiểm thử đơn vị Back-end (Domain + Application)
dotnet test AgriTrace.slnx

# Kiểm thử dịch vụ AI
cd AgriTrace.AI && .venv/bin/python -m pytest

# Kiểm tra lint và build production Front-end
cd agritrace-frontend && npm run lint && npm run build
```
