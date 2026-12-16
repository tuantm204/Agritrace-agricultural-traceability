import { useQuery } from '@tanstack/react-query'
import { Alert, Card, Col, Empty, Row, Spin, Statistic, Typography } from 'antd'
import { useSelector } from 'react-redux'
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { analyticsApi, toList } from './api'
import FarmerDashboard from './FarmerDashboard'
import InspectorDashboard from './InspectorDashboard'
import OrgAdminDashboard from './OrgAdminDashboard'
import OperatorDashboard from './OperatorDashboard'
import { can } from '../../config/permissions'
import { ROLES } from '../../config/roles'
import { parseError } from '../../utils/errorHandler'

const COLORS = ['#15803d', '#2563eb', '#f59e0b', '#dc2626', '#7c3aed', '#0891b2']

const pick = (obj, keys) => {
  for (const k of keys) if (obj?.[k] != null) return obj[k]
  return 0
}

function ChartCard({ title, query, children }) {
  return (
    <Card size="small" title={title}>
      {query.isLoading ? <div className="text-center py-8"><Spin /></div> : query.error ? (
        <Alert type="error" showIcon message={parseError(query.error).messages.join(' | ')} />
      ) : children}
    </Card>
  )
}

export default function DashboardPage() {
  const user = useSelector((s) => s.auth.user)
  const isFarmer = user?.role === ROLES.FARMER
  const isInspector = user?.role === ROLES.INSPECTOR
  const isOrgAdmin = user?.role === ROLES.ORGADMIN
  const isOperator = user?.role === ROLES.OPERATOR
  const customDashboard = isFarmer || isInspector || isOrgAdmin || isOperator
  const showOverview = can(user?.role, 'analytics.overview')
  const showCharts = can(user?.role, 'analytics.charts')

  const overview = useQuery({ queryKey: ['analytics', 'overview'], queryFn: analyticsApi.overview, enabled: showOverview && !customDashboard })
  const dist = useQuery({ queryKey: ['analytics', 'distribution'], queryFn: analyticsApi.batchDistribution, enabled: showCharts && !customDashboard })
  const timing = useQuery({ queryKey: ['analytics', 'processing-time'], queryFn: analyticsApi.processingTime, enabled: showCharts && !customDashboard })

  if (isFarmer) return <FarmerDashboard />
  if (isInspector) return <InspectorDashboard />
  if (isOrgAdmin) return <OrgAdminDashboard />
  if (isOperator) return <OperatorDashboard />

  const distData = toList(dist.data).map((d) => ({
    name: d.organizationName ?? d.name ?? `Tổ chức ${d.organizationId ?? ''}`,
    value: Number(d.batchCount ?? d.count ?? d.totalBatches ?? 0),
  }))
  const timingData = toList(timing.data).map((d) => ({
    name: d.stage ?? d.eventType ?? d.name ?? '',
    hours: Number(d.averageHours ?? d.avgHours ?? d.averageProcessingHours ?? d.value ?? 0),
  }))

  if (!showOverview && !showCharts) {
    return <Alert type="info" showIcon message="Vai trò của bạn không có số liệu thống kê. Hãy dùng các menu bên trái." />
  }

  return (
    <div className="space-y-4">
      <Typography.Title level={4}>Tổng quan</Typography.Title>
      {showOverview && (
        <ChartCard title="Chỉ số hệ thống" query={overview}>
          <Row gutter={16}>
            <Col xs={12} md={6}><Statistic title="Tổng lô hàng" value={pick(overview.data, ['totalBatches', 'batchCount'])} /></Col>
            <Col xs={12} md={6}><Statistic title="Lô đang lưu thông" value={pick(overview.data, ['activeBatches', 'inCirculationBatches'])} /></Col>
            <Col xs={12} md={6}><Statistic title="Lô bị thu hồi" value={pick(overview.data, ['recalledBatches', 'totalRecalls'])} valueStyle={{ color: '#dc2626' }} /></Col>
            <Col xs={12} md={6}><Statistic title="Số tổ chức" value={pick(overview.data, ['totalOrganizations', 'organizationCount'])} /></Col>
          </Row>
        </ChartCard>
      )}
      {showCharts && (
        <Row gutter={[16, 16]}>
          <Col xs={24} lg={12}>
            <ChartCard title="Phân bổ lô theo tổ chức" query={dist}>
              {distData.length === 0 ? <Empty /> : (
                <ResponsiveContainer width="100%" height={280}>
                  <PieChart>
                    <Pie data={distData} dataKey="value" nameKey="name" outerRadius={90} label>
                      {distData.map((_, i) => <Cell key={i} fill={COLORS[i % COLORS.length]} />)}
                    </Pie>
                    <Tooltip />
                    <Legend />
                  </PieChart>
                </ResponsiveContainer>
              )}
            </ChartCard>
          </Col>
          <Col xs={24} lg={12}>
            <ChartCard title="Thời gian xử lý trung bình (giờ)" query={timing}>
              {timingData.length === 0 ? <Empty /> : (
                <ResponsiveContainer width="100%" height={280}>
                  <BarChart data={timingData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="name" />
                    <YAxis />
                    <Tooltip />
                    <Bar dataKey="hours" fill="#15803d" name="Giờ" />
                  </BarChart>
                </ResponsiveContainer>
              )}
            </ChartCard>
          </Col>
        </Row>
      )}
    </div>
  )
}
