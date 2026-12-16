# AgriTrace – Chức năng theo từng vai trò

> Cập nhật: 2026-12-09  
> Nguồn: `agritrace-frontend/src/config/permissions.js`, các `[Authorize]` trong `AgriTrace.API/Controllers` và kiểm tra quyền trong `AgriTrace.Application/Features`.

## Tài khoản test

Cả 5 tài khoản dùng chung mật khẩu lưu trong `.qa-accounts.local` (biến `QA_SECRET`).

| Role | Email | Tổ chức |
|---|---|---|
| ADMIN | `qa.admin@agritrace.test` | — |
| ORGADMIN | `qa.orgadmin@agritrace.test` | org 1 |
| FARMER | `qa.farmer@agritrace.test` | org 1 |
| OPERATOR | `qa.operator@agritrace.test` | org 2 |
| INSPECTOR | `qa.inspector@agritrace.test` | — |

---

## Ai cũng dùng được (không cần đăng nhập)

- Tra cứu công khai một lô hàng (`/trace/:batchId`): thông tin lô, hành trình, kiểm định, chứng nhận còn hiệu lực, thu hồi
- Xem sơ đồ tách/gộp lô (`/trace/:batchId/lineage`)
- Quét mã QR (`/scan`)
- Đăng nhập, làm mới token

## Mọi người đã đăng nhập (cả 5 role)

- Xem thông tin của mình, đổi mật khẩu, đăng xuất
- Xem danh sách và chi tiết lô hàng, lịch sử sự kiện của lô, tải mã QR
- Xem danh sách và chi tiết sản phẩm
- Xem chi tiết một tổ chức
- Thông báo: xem, đếm số chưa đọc, đánh dấu đã đọc

---

## ADMIN

Toàn quyền, không bị giới hạn theo tổ chức.

- **Tổ chức:** xem danh sách, tạo, sửa, khóa/mở
- **Người dùng:** xem, tạo, sửa, khóa/mở, gán mọi role (kể cả ADMIN)
- **Sản phẩm:** tạo, sửa
- **Lô hàng:**
  - tạo lô cho sản phẩm của bất kỳ tổ chức nào
  - tách/gộp lô
  - tải ảnh lên
  - ghi sự kiện
- **Kiểm định và chứng nhận:**
  - xem trên mọi lô
  - thu hồi hoặc sửa hạn chứng nhận
  - kiểm tra tính toàn vẹn hash chain
  - không được tạo kiểm định hay chứng nhận (chỉ INSPECTOR)
- **Thu hồi lô:** xem, tạo, đánh dấu đã xử lý
- **Thống kê:** tổng quan toàn hệ thống, biểu đồ phân bố lô và thời gian xử lý, truy vết ngược

## ORGADMIN

Quản lý trong phạm vi tổ chức của mình.

- **Người dùng:** xem, tạo, khóa/mở người dùng trong tổ chức mình; không được tạo hay nâng ai lên ADMIN
- **Sản phẩm:** tạo, sửa
- **Lô hàng** (chỉ với sản phẩm hoặc lô của tổ chức mình):
  - tạo lô
  - tách/gộp lô
  - tải ảnh lên
  - ghi sự kiện theo loại tổ chức
- **Kiểm định và chứng nhận:** xem, thu hồi và sửa hạn chứng nhận, chỉ với lô của tổ chức mình (lô tổ chức khác trả 403)
- **Thống kê:** biểu đồ phân bố lô và thời gian xử lý, chỉ số liệu của tổ chức mình
- Nhận thông báo khi một lô của tổ chức mình bị thu hồi

## FARMER

- Tạo lô hàng cho sản phẩm của tổ chức mình
- Tải ảnh lên lô
- Ghi sự kiện theo loại tổ chức (nông trại: `HARVEST`)
- Không được tách/gộp lô, không xem được kiểm định, chứng nhận hay thu hồi

## OPERATOR

- Tách và gộp lô của tổ chức mình
- Tải ảnh lên lô
- Ghi sự kiện theo loại tổ chức (vận chuyển, nhận hàng, chế biến…)
- Không được tạo lô mới, không xem được kiểm định hay chứng nhận

## INSPECTOR

Không bị giới hạn theo tổ chức.

- **Kiểm định:** tạo trên mọi lô (hệ thống tự ghi sự kiện `INSPECT` vào hash chain), xem danh sách và chi tiết
- **Chứng nhận:** tạo (số chứng nhận không được trùng), xem, thu hồi, sửa hạn
- **Thu hồi lô:** xem, tạo, đánh dấu đã xử lý
- Kiểm tra tính toàn vẹn hash chain của lô
- Truy vết ngược (`/analytics/traceback`)
- Chỉ được ghi sự kiện loại `INSPECT`

---

## Loại sự kiện được ghi theo loại tổ chức

| Loại tổ chức | Sự kiện được ghi |
|---|---|
| FARM | `HARVEST` |
| PROCESSOR | `PROCESS`, `PACKAGE`, `TRANSPORT` |
| DISTRIBUTOR | `TRANSPORT`, `RECEIVE` |
| RETAILER | `RECEIVE` |
| (INSPECTOR) | `INSPECT` |

`SPLIT` và `MERGE` không ghi qua form sự kiện thường mà đi qua chức năng tách/gộp riêng.

---

## Bảng tóm tắt

| Chức năng | ADMIN | ORGADMIN | FARMER | OPERATOR | INSPECTOR |
|---|:-:|:-:|:-:|:-:|:-:|
| Quản lý tổ chức | ✅ | | | | |
| Quản lý người dùng | ✅ | ✅ (org mình) | | | |
| Quản lý sản phẩm | ✅ | ✅ | | | |
| Tạo lô | ✅ | ✅ | ✅ | | |
| Tách/gộp lô | ✅ | ✅ | | ✅ | |
| Tải ảnh lô | ✅ | ✅ | ✅ | ✅ | |
| Ghi sự kiện | ✅ | ✅ | ✅ | ✅ | `INSPECT` |
| Xem kiểm định/chứng nhận | ✅ | ✅ (org mình) | | | ✅ |
| Tạo kiểm định/chứng nhận | | | | | ✅ |
| Thu hồi/sửa hạn chứng nhận | ✅ | ✅ (org mình) | | | ✅ |
| Quản lý thu hồi lô | ✅ | | | | ✅ |
| Kiểm tra hash chain | ✅ | | | | ✅ |
| Thống kê tổng quan | ✅ | | | | |
| Biểu đồ phân bố/thời gian | ✅ | ✅ (org mình) | | | |
| Truy vết ngược | ✅ | | | | ✅ |

---

## Lưu ý khi test

1. `/api/farms` và `/api/crops` (phần mẫu Farm → Crop) không yêu cầu đăng nhập.
2. INSPECTOR thu hồi hoặc sửa hạn được chứng nhận trên mọi lô. Cần chốt với nghiệp vụ.
3. Trang Dashboard hiện với mọi role, nhưng API thống kê chỉ cho ADMIN/ORGADMIN, nên FARMER, OPERATOR và INSPECTOR sẽ gặp 403 ở các biểu đồ.
4. Loại sự kiện mà ORGADMIN, FARMER và OPERATOR ghi được phụ thuộc vào loại của org 1 và org 2 trong DB.
