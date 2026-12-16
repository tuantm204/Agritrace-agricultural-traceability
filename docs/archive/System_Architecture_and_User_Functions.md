# Kiến trúc Hệ thống & Chức năng theo Từng Vai trò Người dùng
## Hệ thống Truy xuất Nguồn gốc Nông sản theo Chuỗi Cung ứng (AgriTrace)

Tài liệu này tổng hợp toàn diện **kiến trúc hệ thống** và **phân rã chức năng của từng đối tượng người dùng** trong hệ thống **AgriTrace**, được đối chiếu đồng bộ từ mã nguồn Backend hiện tại (`AgriTrace.API`, `AgriTrace.Application`, `AgriTrace.Domain`, `AgriTrace.Infrastructure.Sqlserver`) và bộ đặc tả nghiệp vụ/CSDL/API trong thư mục `docs/`.

---

## 1. Tổng quan Hệ thống

**AgriTrace (Agricultural Supply Chain Traceability System)** là nền tảng số hóa và minh bạch hóa toàn bộ vòng đời của lô nông sản (`Batch`) từ nông trại đến tay người tiêu dùng cuối:

* **Định danh duy nhất:** Mỗi lô hàng được cấp phát mã lô (`BatchCode`) và **Mã QR** trỏ tới trang tra cứu công khai `https://agritrace.vn/trace/{batchId}`.
* **Chuỗi sự kiện bất biến (Append-only & Hash Chain):** Mọi thao tác trên lô hàng (*Thu hoạch → Sơ chế → Đóng gói → Vận chuyển → Tiếp nhận → Kiểm định → Tách/Gộp lô*) đều được ghi nhận dạng chỉ-thêm (`SupplyChainEvents`) và liên kết bằng mã băm **SHA-256** (`PreviousHash` → `CurrentHash`) chống giả mạo.
* **Truy vết đa chiều & Cảnh báo thu hồi (Recall):** Hỗ trợ tách lô (`SPLIT`), gộp lô (`MERGE`), truy vết ngược (`Traceback`) về tận nông trại gốc và phát cảnh báo thu hồi lan truyền khi phát hiện sự cố chất lượng.
* **Minh bạch công khai:** Người tiêu dùng quét QR xem toàn bộ lịch sử, chứng nhận (VietGAP, GlobalGAP, Organic, ISO...), kết quả kiểm định và trạng thái thu hồi mà **không cần đăng nhập**.

> **Lưu ý hiện trạng mã nguồn:** Repository hiện tại đã hoàn thiện khung kiến trúc chuẩn **Clean Architecture + CQRS (.NET 10)** với bộ hạ tầng dùng chung (`ApiResponseWrapperFilter`, `GlobalExceptionHandler`, Mapster, MediatR, EF Core SQL Server) và module mẫu 1-N (`Farm` → `Crop`). Các module nghiệp vụ đầy đủ của AgriTrace được thiết kế chi tiết theo bộ đặc tả `Database.md`, `Business_Process.md` và `API_Specification.md`.

---

## 2. Kiến trúc Hệ thống (System Architecture)

### 2.1. Kiến trúc Tổng thể (High-Level Architecture)

```mermaid
flowchart TB
    subgraph Clients["Tầng Client (Frontend)"]
        WebAdmin["Web Portal (React + Redux/Context)<br/>Admin, OrgAdmin, Farmer, Operator, Inspector"]
        MobileQR["Public Traceability Portal (Mobile Web)<br/>Consumer - Quét & Tra cứu QR không cần đăng nhập"]
    end

    subgraph Backend["AgriTrace Backend (.NET 10 - ASP.NET Core Web API)"]
        API["AgriTrace.API (Presentation Layer)<br/>Controllers, Request/Response, Swagger,<br/>ApiResponseWrapperFilter, GlobalExceptionHandler, JWT Auth"]
        App["AgriTrace.Application (Application Layer)<br/>CQRS (MediatR Commands/Queries), Handlers,<br/>DTOs, Mapster, Hash Chain & Business Workflows"]
        Domain["AgriTrace.Domain (Core Layer)<br/>Entities, Aggregate Roots, Domain Services, Repository Interfaces"]
        Infra["AgriTrace.Infrastructure.Sqlserver (Infrastructure Layer)<br/>EF Core DbContext, Fluent API Configurations,<br/>DataModels, Repositories, Migrations"]
    end

    subgraph Storage["Tầng Lưu trữ & Bộ nhớ đệm"]
        SQL[("SQL Server 2022<br/>AgriTraceabilityDB")]
        Redis[("Redis Cache<br/>Public Trace TTL 5 phút")]
        CDN[("Object Storage / CDN<br/>Ảnh lô hàng & File chứng nhận PDF")]
    end

    WebAdmin -->|"REST API (JSON + Bearer JWT)"| API
    MobileQR -->|"Public REST API (No Auth)"| API
    API --> App
    API -.->|"Đăng ký DI tại Program.cs"| Infra
    App --> Domain
    Infra --> Domain
    Infra -->|"EF Core"| SQL
    API -.->|"Cache Read/Write"| Redis
    Infra -.->|"Upload / Lưu URL"| CDN
```

### 2.2. Kiến trúc Backend (Clean Architecture + CQRS + DDD)

Mã nguồn Backend được chia làm **4 project độc lập**, tuân thủ nghiêm ngặt quy tắc phụ thuộc hướng vào lõi (Dependency Rule):

| Tầng (Layer) | Project | Trách nhiệm chính | Quy tắc phụ thuộc |
| :--- | :--- | :--- | :--- |
| **1. Domain** | `AgriTrace.Domain` | Chứa `BaseEntity`, Entities, Aggregate Roots, Domain Services (`IFarmService`), và các Repository Interfaces (`IFarmRepository`). Đóng gói thuộc tính (`private set`) để bảo vệ tính toàn vẹn nghiệp vụ. | **Không phụ thuộc** bất kỳ tầng hay thư viện hạ tầng nào. |
| **2. Application** | `AgriTrace.Application` | Tổ chức theo **CQRS** (sử dụng **MediatR**): tách biệt `Commands` (ghi) và `Queries` (đọc) theo từng Feature; chứa DTOs (`Contracts/`), Exceptions (`NotFoundException`), và `ApplicationMappingRegister` (Mapster). | Chỉ phụ thuộc `AgriTrace.Domain`. |
| **3. Infrastructure** | `AgriTrace.Infrastructure.Sqlserver` | Hiện thực hóa các Repository Interfaces bằng **EF Core + SQL Server**. Tách riêng `DataModel` vật lý khỏi `Domain Entity` và ánh xạ thủ công 2 chiều để giữ Domain thuần khiết. | Chỉ phụ thuộc `AgriTrace.Domain`. |
| **4. Presentation (API)** | `AgriTrace.API` | Tiếp nhận HTTP Request qua Controllers, điều phối qua `ISender` (MediatR). Đóng gói phản hồi thống nhất bằng `ApiResponseWrapperFilter` và bắt lỗi tập trung bằng `GlobalExceptionHandler`. | Phụ thuộc `Application` và `Infrastructure` (chỉ để nạp DI tại `Program.cs`). |

#### Luồng luân chuyển dữ liệu (Data & Mapping Pipeline)

```mermaid
flowchart LR
    C["Client (JSON)"] --> Req["1. API Request<br/>(AgriTrace.API)"]
    Req -->|"Mapster"| Cmd["2. Command / Query<br/>(MediatR)"]
    Cmd -->|"Handler"| Ent["3. Domain Entity<br/>(Kiểm tra nghiệp vụ)"]
    Ent -->|"Manual Map"| DM["4. DataModel<br/>(EF Core → SQL Server)"]
    DM -->|"Manual Map"| EntOut["Domain Entity"]
    EntOut -->|"Mapster"| Dto["5. Application DTO"]
    Dto -->|"Mapster"| Res["6. API Response<br/>(ApiResponseWrapperFilter)"]
    Res --> C
```

#### Cơ chế Đóng gói Dependency Injection (`Program.cs`)
Mỗi tầng tự quản lý dịch vụ qua file `DependencyInjection.cs`:
* `builder.Services.AddPresentation()` — Controllers, `ApiResponseWrapperFilter`, `GlobalExceptionHandler`, Mapster tầng API.
* `builder.Services.AddApplication()` — MediatR Handlers, Mapster tầng Application.
* `builder.Services.AddInfrastructureSqlServer(builder.Configuration)` — `ApplicationDbContext` (SQL Server), Repositories.

---

### 2.3. Kiến trúc Dữ liệu & Cơ chế Bảo toàn Toàn vẹn

Cơ sở dữ liệu **`AgriTraceabilityDB`** (SQL Server 2022) gồm **11 bảng cốt lõi**:

```mermaid
erDiagram
    Organizations ||--o{ Users : "có"
    Organizations ||--o{ Products : "sở hữu"
    Organizations ||--o{ Batches : "đang nắm giữ"
    Products ||--o{ Batches : "tạo thành"
    Batches ||--o{ Batches : "ParentBatch / RootBatch"
    Batches ||--o{ BatchImages : "có ảnh"
    Batches ||--o{ SupplyChainEvents : "lịch sử sự kiện"
    SupplyChainEvents ||--o{ BatchImages : "ảnh sự kiện"
    Organizations ||--o{ SupplyChainEvents : "thực hiện"
    Users ||--o{ SupplyChainEvents : "ghi nhận"
    Batches ||--o{ BatchRelations : "Source / Target (SPLIT, MERGE)"
    Batches ||--o{ Inspections : "được kiểm định"
    Users ||--o{ Inspections : "Inspector kiểm định"
    Batches ||--o{ Certificates : "có chứng nhận"
    Inspections ||--o{ Certificates : "cấp từ (optional)"
    Batches ||--o{ Recalls : "bị thu hồi"
    Users ||--o{ Recalls : "tạo lệnh thu hồi"
    Users ||--o{ Notifications : "nhận thông báo"
```

#### Các cơ chế kiến trúc cốt lõi:
1. **Hash Chain (SHA-256) & Append-only:**
   * Bảng `SupplyChainEvents` không có API `UPDATE` hay `DELETE`.
   * Mỗi sự kiện mới tính toán: `CurrentHash = SHA256(PreviousHash + EventData + Metadata)`.
   * Nếu dữ liệu lịch sử bị can thiệp trái phép, chuỗi băm sẽ bị gãy và bị phát hiện ngay qua endpoint `GET /batches/{batchId}/events/verify-integrity`.
2. **Quản lý Phả hệ Lô hàng (Lineage — Split & Merge):**
   * `Batches` lưu trạng thái hiện hành (`Quantity`, `CurrentOrganizationId`, `ParentBatchId`, `RootBatchId`, `QRCode`).
   * `BatchRelations` lưu quan hệ `SPLIT` và `MERGE` giữa `SourceBatchId` và `TargetBatchId` kèm số lượng, giúp truy vết xuôi/ngược đầy đủ mà không làm phình bảng `Batches`.
3. **Bảo mật & Phân quyền 2 lớp (JWT + RBAC + Organization Type):**
   * Xác thực bằng **JWT Access Token** (ngắn hạn, chứa claims: `sub`, `email`, `role`, `organizationId`, `organizationType`) kết hợp **Refresh Token Rotation** (thu hồi token cũ mỗi lần làm mới).
   * Quyền thao tác được kiểm soát đồng thời theo **Vai trò người dùng (`Users.Role`)** và **Loại tổ chức (`Organizations.Type`)**.

---

## 3. Phân quyền Tổng quan theo Vai trò & Tổ chức

Hệ thống có **6 nhóm đối tượng người dùng** (5 vai trò có tài khoản đăng nhập + 1 đối tượng công khai không cần đăng nhập):

### 3.1. Ma trận Phân quyền Chức năng (RBAC Matrix)

| Nhóm Chức năng | `ADMIN` | `ORGADMIN` | `FARMER` | `OPERATOR` | `INSPECTOR` | `CONSUMER` (Public) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| Quản lý Tổ chức (CRUD, Trạng thái) | ✅ | Xem tổ chức mình | ❌ | ❌ | ❌ | ❌ |
| Quản lý Người dùng (Toàn hệ thống) | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| Quản lý Người dùng (Trong tổ chức) | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| Quản lý Sản phẩm (Tạo / Sửa) | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| Tạo Lô hàng (`Batch`) & Cấp mã QR | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| Upload Ảnh lô hàng (`BatchImages`) | ❌ | ✅ (tổ chức mình) | ✅ (tổ chức mình) | ✅ (tổ chức mình) | ❌ | ❌ |
| Ghi Sự kiện Chuỗi cung ứng (`Events`) | ✅ | ✅ | ✅ | ✅ | Tự động khi Inspect | ❌ |
| Tách lô (`SPLIT`) / Gộp lô (`MERGE`) | ✅ | ✅ | ❌ | ✅ | ❌ | ❌ |
| Kiểm tra toàn vẹn Hash Chain | ✅ | ❌ | ❌ | ❌ | ✅ | ❌ |
| Kiểm định Chất lượng (`Inspections`) | Xem | Xem | ❌ | ❌ | ✅ (Tạo & Xem) | Xem (Public) |
| Cấp Chứng nhận (`Certificates`) | Xem | Xem | ❌ | ❌ | ✅ (Tạo & Xem) | Xem (Public) |
| Kích hoạt & Xử lý Thu hồi (`Recalls`) | ✅ | ❌ | ❌ | ❌ | ✅ | Xem cảnh báo |
| Truy vết ngược (`Traceback Analysis`) | ✅ | ❌ | ❌ | ❌ | ✅ | Xem Lineage |
| Dashboard & Thống kê | Toàn hệ thống | Theo tổ chức | Cơ bản | Cơ bản | Cơ bản | ❌ |
| Tra cứu Công khai (Quét QR) | Public | Public | Public | Public | Public | ✅ |

### 3.2. Ma trận Quyền ghi Sự kiện theo Loại Tổ chức (`Organizations.Type`)

| Loại Tổ chức (`Organization.Type`) | Mắt xích chuỗi cung ứng | Loại Sự kiện (`EventType`) được phép ghi |
| :--- | :--- | :--- |
| **`FARM`** | Nông trại / Cơ sở sản xuất | `HARVEST` (Thu hoạch) |
| **`PROCESSOR`** | Cơ sở Sơ chế / Đóng gói | `PROCESS`, `PACKAGE`, `TRANSPORT`, `SPLIT`, `MERGE` |
| **`DISTRIBUTOR`** | Nhà phân phối / Vận chuyển | `TRANSPORT`, `RECEIVE`, `SPLIT`, `MERGE` |
| **`RETAILER`** | Đại lý bán lẻ / Siêu thị | `RECEIVE` (Tiếp nhận mở bán) |
| *(Theo Role `INSPECTOR`)* | Cơ quan / Bộ phận Kiểm định | `INSPECT` (không phụ thuộc loại tổ chức) |

---

## 4. Chi tiết Chức năng của Từng Đối tượng Người dùng

### 4.1. Quản trị viên Hệ thống (`ADMIN`)
**Vai trò:** Quản trị toàn cục, kiểm soát danh mục tổ chức, người dùng, giám sát tính toàn vẹn dữ liệu và điều phối xử lý sự cố toàn hệ thống.

* **Quản lý Tổ chức (`Organizations`):**
  * Xem danh sách (lọc theo `type`, `status`, tìm kiếm, phân trang) và chi tiết mọi tổ chức (`GET /organizations`, `GET /organizations/{id}`).
  * Tạo mới tổ chức với phân loại `FARM`, `PROCESSOR`, `DISTRIBUTOR`, `RETAILER` (`POST /organizations`).
  * Cập nhật thông tin và thay đổi trạng thái hoạt động `ACTIVE` / `INACTIVE` / `SUSPENDED` (`PUT /organizations/{id}`, `PATCH /organizations/{id}/status`).
* **Quản lý Người dùng toàn hệ thống (`Users`):**
  * Xem, lọc, tạo mới, cập nhật vai trò/thông tin và kích hoạt/vô hiệu hóa mọi tài khoản trong hệ thống (`GET/POST/PUT /users`, `PATCH /users/{id}/status`).
  * Gán tài khoản `ORGADMIN` quản lý cho từng tổ chức mới thành lập.
* **Quản lý Danh mục Sản phẩm & Giám sát Lô hàng:**
  * Tạo và cập nhật danh mục sản phẩm (`POST /products`, `PUT /products/{id}`).
  * Tra cứu toàn bộ lô hàng, lịch sử sự kiện, kiểm định và chứng nhận trên toàn hệ thống.
* **Kiểm toán Toàn vẹn Dữ liệu & Quản trị Rủi ro (Audit & Recall):**
  * Kiểm tra tính toàn vẹn chuỗi băm SHA-256 của bất kỳ lô hàng nào (`GET /batches/{id}/events/verify-integrity`).
  * Xem danh sách thu hồi, kích hoạt lệnh thu hồi sản phẩm (`LOW`/`MEDIUM`/`HIGH`/`CRITICAL`) và đánh dấu đã xử lý (`GET/POST /recalls`, `PATCH /recalls/{id}/resolve`).
  * Thực hiện **Truy vết ngược (Traceback Analysis)** để khoanh vùng nông trại gốc và các lô liên quan (`GET /analytics/traceback/{batchId}`).
* **Báo cáo & Phân tích Toàn hệ thống (Analytics Dashboard):**
  * Xem thống kê tổng quan hệ thống (`GET /analytics/overview`).
  * Xem phân bổ lô hàng theo tổ chức (`GET /analytics/batch-distribution`) và thời gian xử lý trung bình từng công đoạn (`GET /analytics/processing-time`).

---

### 4.2. Quản trị viên Tổ chức (`ORGADMIN`)
**Vai trò:** Quản trị vận hành trong phạm vi tổ chức của chính mình (nông trại, nhà máy sơ chế, đơn vị phân phối hoặc siêu thị).

* **Quản lý Thông tin & Nhân sự Tổ chức:**
  * Xem thông tin chi tiết tổ chức của mình (`GET /organizations/{organizationId}`).
  * Xem danh sách, tạo tài khoản nhân viên (`FARMER`, `OPERATOR`...), cập nhật thông tin và kích hoạt/vô hiệu hóa tài khoản **trong phạm vi tổ chức mình** (`GET/POST/PUT /users`, `PATCH /users/{id}/status`).
* **Quản lý Sản phẩm của Tổ chức:**
  * Tạo mới và cập nhật danh mục sản phẩm (tên, phân loại, đơn vị đo) thuộc tổ chức mình (`POST /products`, `PUT /products/{id}`).
* **Điều phối Lô hàng & Chuỗi sự kiện (theo `Organization.Type`):**
  * Tạo lô hàng mới và sinh mã QR (nếu là tổ chức sản xuất) (`POST /batches`).
  * Upload ảnh minh họa cho lô hàng đang nắm giữ (`POST /batches/{id}/images`).
  * Ghi nhận các sự kiện chuỗi cung ứng, tách lô (`SPLIT`), gộp lô (`MERGE`) phù hợp với loại hình tổ chức của mình.
* **Theo dõi Kiểm định & Báo cáo nội bộ:**
  * Xem kết quả kiểm định (`GET /batches/{id}/inspections`, `GET /inspections/{id}`) và chứng nhận (`GET /batches/{id}/certificates`) của các lô hàng.
  * Xem biểu đồ phân bổ lô hàng và thời gian xử lý trung bình của tổ chức (`GET /analytics/batch-distribution`, `GET /analytics/processing-time`).

---

### 4.3. Nông dân / Cơ sở Sản xuất (`FARMER` — Tổ chức loại `FARM`)
**Vai trò:** Mắt xích khởi đầu của chuỗi cung ứng, chịu trách nhiệm khởi tạo nguồn gốc lô nông sản tại nông trại.

* **Khởi tạo Lô hàng mới (`Batch`):**
  * Chọn sản phẩm thuộc nông trại, nhập số lượng thu hoạch ban đầu để tạo lô hàng (`POST /batches`).
  * Hệ thống tự động cấp `BatchCode`, sinh mã QR (`https://agritrace.vn/trace/{batchId}`) và **tự động ghi nhận sự kiện `HARVEST` đầu tiên** (Genesis Event với `PreviousHash = null`) vào `SupplyChainEvents`.
* **Quản lý Mã QR & Hình ảnh Thu hoạch:**
  * Tải ảnh mã QR định dạng PNG để in dán lên thùng/bao bì lô hàng (`GET /batches/{id}/qr-code`).
  * Upload ảnh thực tế tại nông trại / quá trình thu hoạch gắn với lô hàng hoặc sự kiện (`POST /batches/{id}/images`).
* **Ghi nhận Sự kiện Thu hoạch (`HARVEST`):**
  * Ghi nhận bổ sung thông tin thu hoạch, địa điểm nông trại, dữ liệu canh tác (`EventData` JSON như nhật ký bón phân/thuốc bảo vệ thực vật nếu có) (`POST /batches/{id}/events`).
* **Theo dõi Lô hàng & Thông báo:**
  * Xem danh sách, chi tiết và dòng thời gian của các lô hàng mình tạo (`GET /batches`, `GET /batches/{id}`, `GET /batches/{id}/events`).
  * Nhận thông báo khi lô hàng được kiểm định, cấp chứng nhận hoặc có cảnh báo thu hồi (`GET /notifications`).

---

### 4.4. Đơn vị Vận hành Chuỗi cung ứng (`OPERATOR`)
**Vai trò:** Thực hiện các nghiệp vụ trung gian và cuối chuỗi nhằm luân chuyển, biến đổi, phân phối và đưa nông sản lên kệ bán lẻ. Quyền ghi nhận sự kiện của `OPERATOR` được phân tách chặt chẽ theo loại tổ chức (`Organization.Type`):

#### a) Tại Đơn vị Sơ chế / Đóng gói (`Organization.Type = PROCESSOR`)
* **Ghi nhận Sơ chế, Đóng gói & Xuất vận chuyển:**
  * Quét mã QR tìm lô hàng và ghi nhận các sự kiện `PROCESS` (sơ chế, phân loại), `PACKAGE` (đóng gói), `TRANSPORT` (bàn giao vận chuyển) kèm thông số `EventData` (nhiệt độ, độ ẩm, quy cách...) và địa điểm (`POST /batches/{id}/events`).
* **Tách lô (`Batch Split`) & Gộp lô (`Batch Merge`):**
  * **Tách lô (`POST /batches/{id}/split`):** Chia một lô cha thành nhiều lô con (tổng số lượng lô con $\le$ số lượng lô cha), tự động sinh mã QR mới cho từng lô con, lưu `ParentBatchId`/`RootBatchId` và ghi quan hệ `SPLIT` vào `BatchRelations`.
  * **Gộp lô (`POST /batches/merge`):** Gộp nhiều lô nguồn cùng `ProductId` thành một lô mới, sinh mã QR mới và ghi quan hệ `MERGE` vào `BatchRelations`.
* **Minh chứng hình ảnh:** Upload ảnh quá trình sơ chế/đóng gói gắn vào lô hàng hoặc sự kiện (`POST /batches/{id}/images`).

#### b) Tại Nhà phân phối / Đơn vị Vận chuyển (`Organization.Type = DISTRIBUTOR`)
* **Ghi nhận Tiếp nhận & Vận chuyển:**
  * Ghi nhận sự kiện `RECEIVE` khi tiếp nhận lô hàng vào kho phân phối và cập nhật quyền nắm giữ (`CurrentOrganizationId`).
  * Ghi nhận sự kiện `TRANSPORT` kèm dữ liệu chuyến xe, tuyến đường, nhiệt độ bảo quản, tọa độ/địa điểm (`POST /batches/{id}/events`).
* **Tách lô / Gộp lô phân phối:** Thực hiện `SPLIT` để chia hàng cho nhiều đại lý hoặc `MERGE` để gom lô vận chuyển (`POST /batches/{id}/split`, `POST /batches/merge`).
* **Tải mã QR & Ảnh vận chuyển:** In lại mã QR cho các lô mới tách/gộp (`GET /batches/{id}/qr-code`) và upload ảnh bàn giao (`POST /batches/{id}/images`).

#### c) Tại Đại lý Bán lẻ / Siêu thị (`Organization.Type = RETAILER`)
* **Tiếp nhận & Mở bán:**
  * Quét mã QR và ghi nhận sự kiện `RECEIVE` khi hàng đến siêu thị/cửa hàng, ghi nhận thông tin kệ hàng/kho bảo quản (`POST /batches/{id}/events`).
  * Upload hình ảnh trưng bày/nhập kho nếu cần (`POST /batches/{id}/images`).
* **Phản ứng Thu hồi:** Nhận thông báo khẩn cấp (`Notifications`) khi lô hàng đang bày bán bị kích hoạt `RECALL` để lập tức dừng tiêu thụ.

---

### 4.5. Kiểm định viên Chất lượng (`INSPECTOR`)
**Vai trò:** Đảm bảo chất lượng, chứng thực tiêu chuẩn an toàn thực phẩm, kiểm toán tính toàn vẹn lịch sử và kích hoạt thu hồi khi phát hiện rủi ro.

* **Thực hiện Kiểm định Chất lượng (`Inspections`):**
  * Xem danh sách và chi tiết lịch sử kiểm định của lô hàng (`GET /batches/{id}/inspections`, `GET /inspections/{id}`).
  * Ghi nhận kết quả kiểm định mới với trạng thái `PASS`, `FAIL`, hoặc `PENDING` kèm ghi chú chi tiết (`POST /batches/{id}/inspections`).
  * Hệ thống **tự động ghi nhận sự kiện `INSPECT`** vào chuỗi bất biến `SupplyChainEvents` (không phụ thuộc loại tổ chức) và phát thông báo tới các bên liên quan.
* **Quản lý & Cấp Chứng nhận (`Certificates`):**
  * Xem và cấp/đính kèm chứng nhận chất lượng (`VietGAP`, `GlobalGAP`, `Organic`, `ISO`...) kèm link file PDF vào lô hàng, có thể liên kết hoặc không liên kết với một phiếu kiểm định (`GET/POST /batches/{id}/certificates`).
* **Kiểm tra Toàn vẹn Dữ liệu (Hash Chain Verification):**
  * Chạy xác minh chuỗi băm SHA-256 của lô hàng để đảm bảo lịch sử không bị sửa đổi trái phép (`GET /batches/{id}/events/verify-integrity`).
* **Quản lý Thu hồi & Truy vết ngược (`Recalls` & `Traceback`):**
  * Kích hoạt lệnh thu hồi sản phẩm (`POST /recalls`) kèm lý do và mức độ nghiêm trọng (`LOW`, `MEDIUM`, `HIGH`, `CRITICAL`), tự động lan truyền thông báo đến tất cả tổ chức liên quan và hiển thị cảnh báo công khai trên trang tra cứu QR.
  * Xem danh sách và đóng/giải quyết sự cố thu hồi (`GET /recalls`, `PATCH /recalls/{id}/resolve`).
  * Thực hiện phân tích truy vết ngược (`GET /analytics/traceback/{batchId}`) để xác định nguồn gốc và phạm vi ảnh hưởng.

---

### 4.6. Người tiêu dùng (`CONSUMER` — Không cần đăng nhập)
**Vai trò:** Người dùng cuối sử dụng điện thoại thông minh quét mã QR trên sản phẩm để kiểm chứng nguồn gốc và độ an toàn trước khi mua/sử dụng.

* **Quét QR & Tra cứu Toàn bộ Hành trình (`GET /public/trace/{batchId}`):**
  * Truy cập trực tiếp URL công khai `https://agritrace.vn/trace/{batchId}` (tối ưu mobile, tốc độ tải < 1.5s nhờ Redis Cache TTL 5 phút).
  * Xem thông tin sản phẩm, mã lô, số lượng, tổ chức đang nắm giữ, hình ảnh minh họa.
  * Xem **Dòng thời gian (Timeline View)** đầy đủ các sự kiện từ nông trại đến siêu thị.
  * Xem **Kết quả Kiểm định chất lượng** (`Inspections`) và **Chứng nhận đính kèm** (`Certificates` — VietGAP, GlobalGAP, Organic...).
  * Xem **Cảnh báo Thu hồi (`Recalls`)** nổi bật nếu lô hàng nằm trong diện thu hồi mất an toàn.
* **Xem Phả hệ Lô hàng (`GET /public/trace/{batchId}/lineage`):**
  * Xem biểu đồ quan hệ nguồn gốc (Nodes & Edges) nếu sản phẩm được tách từ lô cha (`SPLIT`) hoặc gộp từ nhiều lô nguồn (`MERGE`).

---

### 4.7. Chức năng Dùng chung cho Mọi Người dùng đã Đăng nhập
Tất cả các vai trò có tài khoản (`ADMIN`, `ORGADMIN`, `FARMER`, `OPERATOR`, `INSPECTOR`) đều có chung các nhóm chức năng sau:

* **Xác thực & Quản lý Tài khoản Cá nhân (`Auth`):**
  * Đăng nhập nhận JWT Access Token & Refresh Token (`POST /auth/login`).
  * Tự động làm mới Access Token theo cơ chế Token Rotation (`POST /auth/refresh-token`).
  * Đăng xuất và thu hồi Refresh Token (`POST /auth/logout`).
  * Xem thông tin hồ sơ hiện tại (`GET /auth/me`), cập nhật hồ sơ cá nhân (`PUT /users/{userId}`) và đổi mật khẩu (`PUT /auth/change-password`).
* **Hệ thống Thông báo (`Notifications`):**
  * Xem danh sách thông báo cá nhân (`GET /notifications`) khi có lệnh thu hồi, hoàn tất kiểm định, cấp chứng nhận hoặc bàn giao lô hàng.
  * Xem số lượng thông báo chưa đọc (`GET /notifications/unread-count`).
  * Đánh dấu đã đọc từng thông báo hoặc toàn bộ (`PATCH /notifications/{id}/read`, `PATCH /notifications/read-all`).
* **Tra cứu Danh mục Hệ thống (`Lookups`) & Xem Sản phẩm/Lô hàng:**
  * Lấy danh mục tĩnh: Vai trò (`GET /roles`), Loại tổ chức (`GET /organization-types`), Loại sự kiện (`GET /event-types`).
  * Xem danh sách và chi tiết sản phẩm (`GET /products`, `GET /products/{id}`), lô hàng (`GET /batches`, `GET /batches/{id}`), lịch sử sự kiện (`GET /batches/{id}/events`) và tải mã QR (`GET /batches/{id}/qr-code`).

---

## 5. Sơ đồ Luồng Nghiệp vụ End-to-End theo Vai trò

```mermaid
flowchart LR
    subgraph Governance["Quản trị & Kiểm định"]
        Admin["ADMIN / ORGADMIN<br/>Tạo Tổ chức, User, Sản phẩm"]
        Inspector["INSPECTOR<br/>Kiểm định (INSPECT), Cấp chứng nhận,<br/>Verify Hash Chain, Kích hoạt RECALL"]
    end

    subgraph SupplyChain["Chuỗi Cung ứng (Append-only + SHA-256 Hash Chain)"]
        Farmer["1. FARMER (FARM)<br/>Tạo Batch + QR<br/>Ghi sự kiện HARVEST<br/>Upload ảnh"]
        Processor["2. OPERATOR (PROCESSOR)<br/>Ghi PROCESS / PACKAGE / TRANSPORT<br/>Tách (SPLIT) / Gộp (MERGE) lô"]
        Distributor["3. OPERATOR (DISTRIBUTOR)<br/>Ghi RECEIVE / TRANSPORT<br/>Tách (SPLIT) / Gộp (MERGE) lô"]
        Retailer["4. OPERATOR (RETAILER)<br/>Ghi RECEIVE (Mở bán)"]
    end

    subgraph Public["Công khai (No Auth)"]
        Consumer["5. CONSUMER<br/>Quét QR → Xem Timeline,<br/>Lineage, Chứng nhận, Cảnh báo Recall"]
    end

    Admin -.->|"Cấp quyền & Danh mục"| Farmer
    Farmer -->|"Chuyển lô + QR"| Processor
    Processor -->|"Vận chuyển"| Distributor
    Distributor -->|"Phân phối"| Retailer
    Retailer -->|"Bán lẻ"| Consumer

    Inspector -.->|"Kiểm định & Chứng nhận"| Processor
    Inspector -.->|"Kiểm định / Thu hồi (RECALL)"| Distributor
    Inspector -.->|"Cảnh báo công khai"| Consumer
```
