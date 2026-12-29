import { Alert } from 'antd'
import { useSelector } from 'react-redux'
import AdminDashboard from './AdminDashboard'
import FarmerDashboard from './FarmerDashboard'
import InspectorDashboard from './InspectorDashboard'
import OrgAdminDashboard from './OrgAdminDashboard'
import OperatorDashboard from './OperatorDashboard'
import { ROLES } from '../../config/roles'

export default function DashboardPage() {
  const user = useSelector((s) => s.auth.user)
  if (user?.role === ROLES.ADMIN) return <AdminDashboard />
  if (user?.role === ROLES.FARMER) return <FarmerDashboard />
  if (user?.role === ROLES.INSPECTOR) return <InspectorDashboard />
  if (user?.role === ROLES.ORGADMIN) return <OrgAdminDashboard />
  if (user?.role === ROLES.OPERATOR) return <OperatorDashboard />

  return <Alert type="info" showIcon message="Vai trò của bạn không có số liệu thống kê. Hãy dùng các menu bên trái." />
}
