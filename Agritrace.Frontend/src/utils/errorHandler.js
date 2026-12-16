const CODE_MESSAGES = {
  EVENT_TYPE_NOT_ALLOWED: 'Tổ chức của bạn không được phép ghi loại sự kiện này.',
  SPLIT_NOT_ALLOWED: 'Tổ chức của bạn không được phép tách lô.',
  BATCH_RECALLED: 'Lô hàng đang bị thu hồi, thao tác bị khóa.',
  QUANTITY_EXCEEDS_REMAINING: 'Số lượng vượt quá số lượng còn lại của lô.',
  PRODUCT_ID_MISMATCH: 'Các lô không cùng loại sản phẩm.',
  HASH_CHAIN_BROKEN: 'Chuỗi hash bị phá vỡ, dữ liệu có thể đã bị thay đổi.',
}

const STATUS_MESSAGES = {
  0: 'Không kết nối được tới máy chủ. Hãy kiểm tra BE đã chạy chưa.',
  400: 'Dữ liệu không hợp lệ.',
  401: 'Phiên đăng nhập đã hết hạn.',
  403: 'Bạn không có quyền thực hiện thao tác này.',
  404: 'Không tìm thấy dữ liệu.',
  409: 'Dữ liệu xung đột.',
  422: 'Không thể xử lý yêu cầu.',
  500: 'Lỗi máy chủ.',
}

// Trả về { status, messages[] } từ lỗi do axiosClient ném ra.
export function parseError(error) {
  const status = error?.status ?? error?.response?.status ?? 0
  const raw = Array.isArray(error?.errors) ? error.errors : []
  const messages = raw.map((m) => CODE_MESSAGES[m] ?? m)
  if (messages.length === 0) {
    messages.push(STATUS_MESSAGES[status] ?? error?.message ?? 'Đã xảy ra lỗi không xác định.')
  }
  return { status, messages }
}
