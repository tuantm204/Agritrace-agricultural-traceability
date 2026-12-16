# Hướng dẫn Kiến trúc & Xây dựng Frontend (AgriTrace FE)

Tài liệu này được xây dựng dựa trên việc phân tích toàn bộ mã nguồn Backend hiện tại (`AgriTrace.API`, `AgriTrace.Application`, `AgriTrace.Domain`, `AgriTrace.Infrastructure.Sqlserver`) kết hợp với bộ đặc tả nghiệp vụ & API (`API_Specification.md`, `Business_Process.md`, `Database.md`).

Mục tiêu: giúp đội ngũ Frontend thiết lập cấu trúc dự án bài bản, kết nối chính xác với Backend `.NET 10` và triển khai đầy đủ luồng nghiệp vụ cho tất cả các vai trò người dùng.

---

## 1. Công nghệ Đề xuất (Tech Stack)

Bám sát định hướng công nghệ của dự án (`De_tai_02_Traceability_System.md`):

| Hạng mục | Công nghệ khuyến nghị | Lý do lựa chọn |
| :--- | :--- | :--- |
| **Core Framework** | **React 18+ (Vite)** | Khởi tạo nhanh, HMR mượt, hỗ trợ Proxy dev xử lý CORS với .NET API. |
| **Ngôn ngữ** | **JavaScript (ES6+)** hoặc TypeScript | Phù hợp định hướng nhóm (khuyến khích dùng JSDoc hoặc TypeScript để đồng bộ DTO từ BE). |
| **State Management** | **Redux Toolkit (RTK)** + **TanStack Query (React Query)** | RTK quản lý Auth/User/UI/Notification state; React Query quản lý Server State (caching, phân trang, refetch). |
| **HTTP Client** | **Axios** | Hỗ trợ Interceptors cho JWT Bearer Token, Refresh Token Rotation và chuẩn hóa Response Envelope. |
| **Routing** | **React Router v6+** | Hỗ trợ Nested Layouts (Public Layout vs Dashboard Layout) và Route Guards (RBAC). |
| **UI & Styling** | **Tailwind CSS** + **Ant Design** (hoặc MUI / shadcn) | Xây dựng nhanh trang quản trị (Table, Form, Modal, Drawer, Timeline) và tối ưu giao diện Mobile cho trang quét QR. |
| **Form & Validation** | **React Hook Form** + **Yup / Zod** | Validate chặt dữ liệu đầu vào trước khi gọi API (ví dụ: tổng số lượng tách lô, mật khẩu $\ge$ 8 ký tự). |
| **QR Code** | `html5-qrcode` (Quét camera) & `qrcode.react` (Hiển thị QR) | Cho phép Consumer/Operator quét mã QR trực tiếp trên trình duyệt di động không cần app thứ 3. |
| **Biểu đồ & Phả hệ** | **Recharts** (Dashboard) + **React Flow** (Lineage) | Vẽ biểu đồ thống kê Analytics và sơ đồ cây tách/gộp lô (`nodes` & `edges`). |
| **Kiểm thử & Deploy** | **Vitest + React Testing Library**, **Docker + Nginx** | Unit test cho các luồng quan trọng; Nginx phục vụ static SPA + reverse proxy API. |

---

## 2. Lưu ý Đồng bộ Quan trọng với Mã nguồn Backend Hiện tại

Qua việc đọc trực tiếp source code Backend (`AgriTrace.API`), có **4 điểm kỹ thuật thực tế** nhóm FE cần lưu ý ngay từ đầu để tránh lỗi khi tích hợp:

### 2.1. Địa chỉ & Cổng chạy Local (`launchSettings.json`)
* **HTTP:** `http://localhost:5113`
* **HTTPS:** `https://localhost:7191`
* **Swagger UI:** `http://localhost:5113/swagger`

### 2.2. Chưa cấu hình CORS ở Backend (`Program.cs`)
Hiện tại `AgriTrace.API/Program.cs` chưa gọi `AddCors` / `UseCors`.
* **Cách xử lý phía FE (Dev):** Cấu hình `server.proxy` trong `vite.config.js` để chuyển tiếp `/api` sang `http://localhost:5113` — tránh hoàn toàn lỗi CORS khi dev.
* **Cách xử lý phía BE:** Cần bổ sung CORS Policy cho phép origin của FE khi deploy thực tế.

### 2.3. Sự khác biệt về Response Envelope
Hiện tại `AgriTrace.API/Models/ApiResponse.cs` (được tự động bọc bởi `ApiResponseWrapperFilter` và `GlobalExceptionHandler`) trả về cấu trúc:
```json
{
  "statusCode": 200,
  "isSuccess": true,
  "errorMessages": [],
  "result": { "...": "..." }
}
```
Trong khi `docs/API_Specification.md` (v2.0) định nghĩa cấu trúc:
```json
{
  "success": true,
  "data": { "...": "..." },
  "message": "string",
  "errors": null,
  "timestamp": "2026-07-06T06:00:00Z"
}
```
> **Khuyến nghị cho FE:** Viết một hàm chuẩn hóa (`normalizeResponse`) ngay trong **Axios Response Interceptor** để tự động đọc được cả hai định dạng (`res.result ?? res.data`, `res.isSuccess ?? res.success`, `res.errorMessages ?? res.errors`). Nhờ đó code UI/Components không bị ảnh hưởng dù BE giữ nguyên `ApiResponse.cs` hay chuyển sang spec v2.0.

### 2.4. Sự khác biệt về Tham số Phân trang (`PaginationRequest` / `PaginationResponse`)
* **BE hiện tại (`PaginationRequest.cs`):** Nhận query `?pageNumber=1&pageSize=10` (max `100`, vượt quá sẽ trả `400 Bad Request`). Trả về:
  `{ items, pageNumber, pageSize, totalCount, totalPages, hasPrevious, hasNext }`.
* **Spec v2.0 (`API_Specification.md`):** Dùng `?page=1&pageSize=20`.
> **Khuyến nghị cho FE:** Tạo một helper chung `buildPaginationParams(page, pageSize)` trong `utils/pagination.js` để dễ dàng thống nhất với BE tại một chỗ duy nhất.

### 2.5. Endpoint đang có sẵn trong BE để FE test kết nối ngay
Hiện tại BE đã chạy sẵn 4 endpoint mẫu (chưa gắn JWT Auth) theo kiến trúc Clean Architecture:
* `POST /api/farms` — Tạo nông trại (`{ name, location }`)
* `GET /api/farms?pageNumber=1&pageSize=10` — Lấy danh sách nông trại phân trang
* `GET /api/farms/{id}` — Xem chi tiết nông trại kèm danh sách mùa vụ `crops`
* `POST /api/crops` — Tạo mùa vụ mới (`{ farmId, name, areaHectares }`)

---

## 3. Cấu trúc Thư mục Frontend (Feature-Based Architecture)

Tổ chức theo mô hình **Feature-based** tương đồng với cách chia `Features/` theo CQRS ở tầng `AgriTrace.Application`:

```text
agritrace-frontend/
├── public/
├── src/
│   ├── app/                          # Cấu hình lõi ứng dụng
│   │   ├── store.js                  # Redux Toolkit Store
│   │   └── queryClient.js            # TanStack Query Client config
│   │
│   ├── config/                       # Hằng số & cấu hình môi trường
│   │   ├── env.js                    # VITE_API_BASE_URL, VITE_PUBLIC_URL
│   │   ├── roles.js                  # ROLES, ORG_TYPES, EVENT_TYPES
│   │   └── permissions.js            # Ma trận phân quyền FE (RBAC + OrgType)
│   │
│   ├── services/                     # Tầng giao tiếp HTTP
│   │   ├── axiosClient.js            # Axios instance + JWT/Refresh Interceptor
│   │   └── tokenStorage.js           # Lưu trữ/xóa Access & Refresh Token
│   │
│   ├── components/                   # UI Components tái sử dụng toàn app
│   │   ├── common/                   # Button, DataTable, Pagination, StatusBadge, ConfirmModal
│   │   ├── guards/                   # ProtectedRoute.jsx, PermissionGate.jsx
│   │   ├── qr/                       # QrScannerModal.jsx, QrCodeDownload.jsx
│   │   └── feedback/                 # LoadingSpinner, EmptyState, ErrorBoundary
│   │
│   ├── layouts/                      # Khung bố cục trang
│   │   ├── AdminLayout.jsx           # Sidebar (menu động theo Role) + Topbar (Notification Bell + Profile)
│   │   ├── AuthLayout.jsx            # Khung trang đăng nhập
│   │   └── PublicLayout.jsx          # Khung tối giản tối ưu Mobile cho Consumer quét QR
│   │
│   ├── features/                     # Phân rã theo từng nghiệp vụ (Domain Modules)
│   │   ├── auth/                     # api, authSlice, LoginPage, ChangePasswordModal, ProfilePage
│   │   ├── organizations/            # api, OrganizationListPage, OrganizationFormModal (ADMIN)
│   │   ├── users/                    # api, UserListPage, UserFormModal (ADMIN / ORGADMIN)
│   │   ├── products/                 # api, ProductListPage, ProductFormModal
│   │   ├── batches/                  # api, BatchListPage, BatchDetailPage, CreateBatchModal,
│   │   │                             # BatchSplitModal, BatchMergeModal, BatchImageUploader
│   │   ├── events/                   # api, EventTimeline, AddEventModal, VerifyIntegrityBadge
│   │   ├── inspections/              # api, InspectionList, CreateInspectionModal (INSPECTOR)
│   │   ├── certificates/             # api, CertificateList, UploadCertificateModal (INSPECTOR)
│   │   ├── recalls/                  # api, RecallListPage, CreateRecallModal (ADMIN / INSPECTOR)
│   │   ├── notifications/            # api, notificationSlice, NotificationDropdown, NotificationPage
│   │   ├── analytics/                # api, DashboardPage, TracebackPage
│   │   ├── publicTrace/              # api, PublicTracePage (/trace/:batchId), LineageGraph
│   │   └── farms/                    # (Module test kết nối với BE mẫu hiện tại: Farms & Crops)
│   │
│   ├── routes/                       # Khai báo toàn bộ Router
│   │   └── AppRouter.jsx
│   │
│   ├── utils/                        # Hàm tiện ích
│   │   ├── formatDate.js             # ISO 8601 UTC → giờ địa phương (dd/MM/yyyy HH:mm)
│   │   ├── normalizeResponse.js      # Chuẩn hóa ApiResponse từ BE
│   │   └── errorHandler.js           # Map mã lỗi BE sang thông báo tiếng Việt thân thiện
│   │
│   ├── App.jsx
│   └── main.jsx
├── .env.development
├── .env.production
├── vite.config.js
├── Dockerfile
└── nginx.conf
```

---

## 4. Tầng Giao tiếp API & Xử lý Bảo mật (Axios + JWT)

### 4.1. Cấu hình Vite Proxy (`vite.config.js`)
Tránh lỗi CORS khi gọi BE ở `http://localhost:5113`:

```javascript
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:5113',
        changeOrigin: true,
        secure: false,
      },
    },
  },
});
```

### 4.2. Chuẩn hóa Response & Cơ chế Refresh Token Rotation (`axiosClient.js`)

Luồng xử lý trong `axiosClient`:
1. **Request Interceptor:** Tự động đính kèm `Authorization: Bearer <accessToken>` (trừ các route public `/public/*`, `/auth/login`, `/auth/refresh-token`).
2. **Response Success Interceptor:** Unwrap dữ liệu qua `normalizeResponse`:
   * Nếu `responseType === 'blob'` (ví dụ tải ảnh PNG QR từ `GET /batches/{id}/qr-code`), trả thẳng `response.data`.
   * Với JSON, trích xuất `data = body.result ?? body.data`, kiểm tra cờ `isSuccess ?? success`.
3. **Response Error Interceptor (Xử lý 401 & Token Rotation):**
   * Khi gặp `401 Unauthorized` (do `TOKEN_EXPIRED`), đặt cờ `isRefreshing = true` và đẩy các request lỗi đồng thời vào `failedQueue`.
   * Gọi `POST /auth/refresh-token` với `refreshToken` hiện tại.
   * Thành công: lưu cặp `accessToken` + `refreshToken` mới (vì BE dùng **Token Rotation**, token cũ bị revoke ngay), thực thi lại toàn bộ `failedQueue`.
   * Thất bại (`INVALID_REFRESH_TOKEN` / `REFRESH_TOKEN_EXPIRED`): xóa token, dispatch `logout()`, điều hướng về `/login`.
4. **Xử lý lỗi nghiệp vụ đặc thù từ BE:**
   * `403 EVENT_TYPE_NOT_ALLOWED` / `SPLIT_NOT_ALLOWED`: thông báo rõ tổ chức không có quyền thực hiện loại sự kiện này.
   * `409 BATCH_RECALLED`: cảnh báo lô hàng đang bị thu hồi, khóa thao tác.
   * `422 QUANTITY_EXCEEDS_REMAINING` / `PRODUCT_ID_MISMATCH` / `HASH_CHAIN_BROKEN`: hiển thị chi tiết lỗi nghiệp vụ ngay trên Form/Alert.

---

## 5. Thiết kế Quản lý State & Phân quyền 2 lớp

### 5.1. Phân chia State
* **Redux Toolkit (Client / Session State):**
  * `authSlice`: `{ user, accessToken, isAuthenticated, loading }` — lưu thông tin từ `/auth/login` và `/auth/me` (`userId`, `fullName`, `email`, `role`, `organizationId`, `organizationName`, `organizationType`).
  * `notificationSlice`: `{ unreadCount, items }` — polling hoặc cập nhật khi user mở chuông thông báo (`GET /notifications/unread-count`).
  * `lookupSlice`: lưu danh mục tĩnh từ `GET /roles`, `GET /organization-types`, `GET /event-types` (tải 1 lần sau khi đăng nhập).
* **TanStack Query (Server State):**
  * Quản lý danh sách phân trang (`organizations`, `users`, `products`, `batches`, `events`, `recalls`, `analytics`) với `queryKey` chứa filter & pagination; tự động `invalidateQueries` sau khi `Mutation` thành công (ví dụ sau khi `POST /batches/{id}/events` sẽ tự refresh Timeline).

### 5.2. Phân quyền 2 lớp (`config/permissions.js`)

Vì hệ thống phân quyền theo **cả `user.role` lẫn `user.organizationType`**, FE cần định nghĩa tập trung 1 nguồn chân lý duy nhất:

```javascript
export const ROLES = {
  ADMIN: 'ADMIN',
  ORGADMIN: 'ORGADMIN',
  FARMER: 'FARMER',
  OPERATOR: 'OPERATOR',
  INSPECTOR: 'INSPECTOR',
};

export const ORG_TYPES = {
  FARM: 'FARM',
  PROCESSOR: 'PROCESSOR',
  DISTRIBUTOR: 'DISTRIBUTOR',
  RETAILER: 'RETAILER',
};

// Sự kiện chuỗi cung ứng được phép ghi theo loại tổ chức
export const ALLOWED_EVENTS_BY_ORG_TYPE = {
  FARM: ['HARVEST'],
  PROCESSOR: ['PROCESS', 'PACKAGE', 'TRANSPORT'],
  DISTRIBUTOR: ['TRANSPORT', 'RECEIVE'],
  RETAILER: ['RECEIVE'],
};

export const canSplitOrMerge = (user) => {
  if (!user) return false;
  if (user.role === ROLES.ADMIN) return true;
  const validRole = [ROLES.ORGADMIN, ROLES.OPERATOR].includes(user.role);
  const validOrg = [ORG_TYPES.PROCESSOR, ORG_TYPES.DISTRIBUTOR].includes(user.organizationType);
  return validRole && validOrg;
};
```

Áp dụng ở 2 cấp độ:
1. **Cấp Route (`<ProtectedRoute allowedRoles={[...]} />`):** Chặn truy cập URL trái phép, chuyển hướng về trang `403 Forbidden` hoặc `/dashboard`.
2. **Cấp UI (`<PermissionGate>`):** Ẩn/hiện menu trên Sidebar, ẩn nút "Tạo lô", "Tách lô", "Kiểm định", "Kích hoạt Recall" và **tự động lọc dropdown `EventType`** chỉ hiển thị các sự kiện hợp lệ với `user.organizationType`.

---

## 6. Sơ đồ Đường dẫn (Route Map) & Màn hình Chi tiết

### 6.1. Bảng Định tuyến (Routing Table)

| Đường dẫn (Route) | Layout | Quyền truy cập | Chức năng chính |
| :--- | :--- | :--- | :--- |
| `/trace/:batchId` | `PublicLayout` | **Public (No Auth)** | Trang tra cứu nguồn gốc cho Consumer khi quét QR (Mobile-first) |
| `/trace/:batchId/lineage` | `PublicLayout` | **Public (No Auth)** | Sơ đồ phả hệ tách/gộp lô công khai |
| `/scan` | `PublicLayout` | **Public (No Auth)** | Mở camera trình duyệt quét mã QR và điều hướng tới `/trace/:batchId` |
| `/login` | `AuthLayout` | Guest | Đăng nhập hệ thống |
| `/dashboard` | `AdminLayout` | Authenticated | Tổng quan & biểu đồ phân tích theo phạm vi quyền |
| `/organizations` | `AdminLayout` | `ADMIN` | CRUD Tổ chức & cập nhật trạng thái `ACTIVE/INACTIVE/SUSPENDED` |
| `/users` | `AdminLayout` | `ADMIN`, `ORGADMIN` | Quản lý người dùng (toàn hệ thống hoặc trong tổ chức) |
| `/products` | `AdminLayout` | Authenticated (CRUD: `ADMIN`, `ORGADMIN`) | Danh mục sản phẩm nông sản |
| `/batches` | `AdminLayout` | Authenticated | Danh sách lô hàng, bộ lọc, tạo lô (`FARMER`/`ORGADMIN`/`ADMIN`), gộp lô (`MERGE`) |
| `/batches/:batchId` | `AdminLayout` | Authenticated | Chi tiết lô hàng (Tabs: Tổng quan & QR, Hình ảnh, Timeline Sự kiện, Kiểm định, Chứng nhận, Phả hệ) |
| `/recalls` | `AdminLayout` | `ADMIN`, `INSPECTOR` | Quản lý lệnh thu hồi sản phẩm, kích hoạt & đánh dấu giải quyết |
| `/analytics/traceback/:batchId` | `AdminLayout` | `ADMIN`, `INSPECTOR` | Giao diện truy vết ngược khoanh vùng rủi ro |
| `/notifications` | `AdminLayout` | Authenticated | Trung tâm thông báo, đánh dấu đã đọc |
| `/profile` | `AdminLayout` | Authenticated | Hồ sơ cá nhân & Đổi mật khẩu |

### 6.2. Thiết kế UI/UX cho các Màn hình Trọng điểm

#### 1. Trang Tra cứu Công khai (`/trace/:batchId`) — Ưu tiên Mobile-First
* **Banner Cảnh báo Thu hồi (Recall Alert):** Nếu `recalls.length > 0`, hiển thị banner đỏ nổi bật ngay đầu trang với mức độ (`CRITICAL`/`HIGH`...) và lý do thu hồi.
* **Thẻ Thông tin Lô hàng:** Tên sản phẩm, phân loại, mã lô (`batchCode`), số lượng, đơn vị hiện đang nắm giữ, bộ sưu tập ảnh (`images` sắp xếp theo `displayOrder`).
* **Dòng thời gian Hành trình (Vertical Timeline):** Hiển thị tuần tự các sự kiện (`HARVEST` → `PROCESS` → `PACKAGE` → `TRANSPORT` → `RECEIVE` → `INSPECT`) với icon riêng từng bước, địa điểm, thời gian và dữ liệu mở rộng (`eventData` JSON parse đẹp thành cặp key-value như Nhiệt độ, Độ ẩm).
* **Khối Kiểm định & Chứng nhận:** Hiển thị badge kết quả (`PASS`/`FAIL`/`PENDING`) và nút xem/tải file PDF chứng nhận (`VietGAP`, `GlobalGAP`, `Organic`, `ISO`).
* **Nút Xem Phả hệ (Lineage):** Chuyển sang biểu đồ trực quan nếu lô có lịch sử tách/gộp.

#### 2. Trang Chi tiết Lô hàng (`/batches/:batchId`) — Trung tâm Nghiệp vụ
Tổ chức theo cấu trúc **Header + 5 Tabs**:
* **Header:** Mã lô, trạng thái, nút **Tải mã QR PNG** (`GET /batches/{id}/qr-code` dạng `blob`), nút **Ghi sự kiện mới**, nút **Tách lô** (chỉ hiện cho `PROCESSOR`/`DISTRIBUTOR`), nút **Kiểm tra toàn vẹn Hash Chain** (chỉ hiện cho `ADMIN`/`INSPECTOR` → hiển thị badge xanh `Hash Chain Valid` hoặc cảnh báo đỏ `HASH_CHAIN_BROKEN`).
* **Tab 1 — Chuỗi sự kiện (`SupplyChainEvents`):**
  * **Bắt buộc tuân thủ Append-only:** Chỉ có nút **Thêm sự kiện**, **tuyệt đối không có nút Sửa hoặc Xóa**.
  * Hiển thị rút gọn `PreviousHash` & `CurrentHash` (có nút copy) để minh chứng tính bất biến.
  * Form thêm sự kiện tự động lọc `eventType` theo `user.organizationType` và cung cấp các input động cho `eventData` (ví dụ: chọn `TRANSPORT` sẽ hiện ô nhập Biển số xe, Nhiệt độ bảo quản; chọn `PROCESS` hiện ô Nhiệt độ, Độ ẩm) rồi `JSON.stringify` trước khi gửi BE.
* **Tab 2 — Hình ảnh (`BatchImages`):** Grid ảnh + form upload `multipart/form-data` (giới hạn định dạng `jpg/png`, dung lượng $\le$ 5MB, tùy chọn gắn `eventId`).
* **Tab 3 — Kiểm định (`Inspections`):** Danh sách lịch sử kiểm định; `INSPECTOR` có nút tạo phiếu kiểm định mới (`PASS`/`FAIL`/`PENDING`).
* **Tab 4 — Chứng nhận (`Certificates`):** Danh sách chứng nhận; `INSPECTOR` có nút thêm chứng nhận gắn `inspectionId` (tùy chọn) và `fileUrl`.
* **Tab 5 — Phả hệ (`Lineage`):** Render đồ thị `nodes` & `edges` bằng React Flow, click vào từng node để mở nhanh lô cha/lô con.

#### 3. Modal Tách lô (`BatchSplitModal`) & Gộp lô (`BatchMergeModal`)
* **Tách lô (`POST /batches/{id}/split`):**
  * Cho phép thêm/xóa động các dòng `childBatches[].quantity`.
  * Hiển thị thanh tiến độ: `Tổng số lượng tách / Số lượng lô cha hiện tại`. Khóa nút Submit nếu tổng vượt quá số lượng lô cha hoặc có dòng $\le 0$.
  * Sau khi tạo thành công, hiển thị danh sách lô con kèm mã QR mới để in ngay.
* **Gộp lô (`POST /batches/merge`):**
  * Cho phép chọn nhiều lô nguồn (`sources[].batchId`, `sources[].quantity`).
  * Tự động khóa/lọc chỉ cho chọn các lô có **cùng `productId`** với lô đầu tiên để tránh lỗi `422 PRODUCT_ID_MISMATCH`.

#### 4. Bảng điều khiển Analytics & Truy vết ngược
* **Dashboard (`/dashboard`):** KPI Cards (Tổng lô hàng, Lô đang lưu thông, Lô bị thu hồi, Số tổ chức), Biểu đồ tròn/cột phân bổ lô theo tổ chức (`GET /analytics/batch-distribution`), Biểu đồ thời gian xử lý trung bình từng công đoạn (`GET /analytics/processing-time`).
* **Truy vết ngược (`/analytics/traceback/:batchId`):** Nhập hoặc quét mã lô lỗi tại siêu thị → hiển thị đường dẫn ngược về nông trại gốc và danh sách các lô hàng liên đới (dùng chung sơ chế/vận chuyển) kèm nút kích hoạt `Recall` nhanh.

---

## 7. Lộ trình Xây dựng Frontend Từng Bước

### Giai đoạn 1: Khởi tạo Nền tảng & Kiểm thử Kết nối BE (Sprint 1)
1. Khởi tạo dự án bằng Vite + React (`npm create vite@latest agritrace-frontend -- --template react`).
2. Cài đặt dependencies cốt lõi: `axios`, `react-router-dom`, `@reduxjs/toolkit`, `react-redux`, `@tanstack/react-query`, `react-hook-form`, `yup`, `tailwindcss`, `antd` (hoặc UI kit nhóm chọn).
3. Thiết lập `vite.config.js` (proxy `/api` → `http://localhost:5113`), `axiosClient.js` (kèm `normalizeResponse`), `AdminLayout`, `PublicLayout`, `AuthLayout`.
4. **Kiểm chứng kết nối thực tế ngay với BE hiện tại:** Dựng nhanh trang test cho module mẫu `Farms` & `Crops` (`GET/POST /api/farms`, `GET /api/farms/{id}`, `POST /api/crops`) để xác nhận toàn bộ pipeline FE ↔ BE (phân trang `pageNumber/pageSize`, bọc `ApiResponse`, bắt lỗi `400/404`).
5. Triển khai hoàn chỉnh module `auth` (Login, Refresh Token Rotation, `/auth/me`, Change Password) và `ProtectedRoute` / `PermissionGate`.

### Giai đoạn 2: Phát triển Nghiệp vụ Cốt lõi Chuỗi Cung ứng (Sprint 2)
1. **Quản trị danh mục:** `Organizations` (`ADMIN`), `Users` (`ADMIN`/`ORGADMIN`), `Products` (`ADMIN`/`ORGADMIN`).
2. **Quản lý Lô hàng (`Batches`):** Danh sách + bộ lọc, Tạo lô mới (`FARMER`), Tải ảnh QR PNG, Upload `BatchImages`.
3. **Chuỗi sự kiện (`SupplyChainEvents`):** Timeline bất biến, Form ghi sự kiện động theo `Organization.Type`, nút Verify Hash Chain (`ADMIN`/`INSPECTOR`).
4. **Tách/Gộp lô (`Split` / `Merge`):** Modal tách lô, Modal gộp lô có validate số lượng và `productId`.
5. **Kiểm định & Chứng nhận:** Module `Inspections` và `Certificates` cho `INSPECTOR`.

### Giai đoạn 3: Public Portal, Cảnh báo Thu hồi, Analytics & Deploy (Sprint 3)
1. **Public Traceability Portal (`/trace/:batchId` & `/scan`):** Tối ưu giao diện Mobile, tích hợp camera quét QR (`html5-qrcode`), vẽ phả hệ `Lineage` (`React Flow`).
2. **Recall & Notifications:** Giao diện quản lý Thu hồi (`ADMIN`/`INSPECTOR`), chuông thông báo real-time/polling trên Topbar.
3. **Dashboard & Traceback:** Biểu đồ thống kê (`Recharts`) và màn hình truy vết ngược.
4. **Kiểm thử & Đóng gói Docker:**
   * Viết Unit Test (Vitest) cho `normalizeResponse`, `permissions.js`, logic validate Split/Merge và Auth Interceptor.
   * Tạo `Dockerfile` (multi-stage: `node:20-alpine` build → `nginx:alpine` serve) và `nginx.conf` có `try_files $uri /index.html;` để React Router không bị lỗi 404 khi F5 trên `/trace/:batchId`.
