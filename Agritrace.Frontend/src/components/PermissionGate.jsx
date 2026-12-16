import { useSelector } from 'react-redux'
import { can } from '../config/permissions'

// Ẩn phần tử UI nếu role hiện tại không có quyền.
export default function PermissionGate({ permission, children, fallback = null }) {
  const role = useSelector((s) => s.auth.user?.role)
  return can(role, permission) ? children : fallback
}
