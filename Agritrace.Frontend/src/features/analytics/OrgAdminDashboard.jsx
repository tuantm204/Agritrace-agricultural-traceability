import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Card, Col, Empty, Row, Space, Spin, Statistic, Table, Tag, Typography } from 'antd'
import dayjs from 'dayjs'
import { useSelector } from 'react-redux'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { batchesApi } from '../batches/api'
import { certificatesApi, inspectionsApi } from '../inspections/api'
import { productsApi } from '../products/api'
import { seasonsApi } from '../seasons/api'
import { SEASON_STATUS, fmtDate, statusLabel } from '../seasons/constants'
import { usersApi } from '../users/api'
import { ORG_TYPES, roleLabel } from '../../config/roles'
import { parseError } from '../../utils/errorHandler'

const ORG_TYPE_LABEL = {
  FARM: 'Nông trại',
  PROCESSOR: 'Cơ sở chế biến',
  DISTRIBUTOR: 'Nhà phân phối',
  RETAILER: 'Nhà bán lẻ',
}

const INSPECTION_META = {
  PASS: { label: 'Đạt kiểm định', color: 'green', hex: '#15803d' },
  PENDING: { label: 'Chờ kiểm định', color: 'gold', hex: '#d97706' },
  FAIL: { label: 'Không đạt', color: 'red', hex: '#dc2626' },
}

const fmtNum = (n) => Number(n ?? 0).toLocaleString('vi-VN', { maximumFractionDigits: 2 })
const fmtDateTime = (d) => (d ? dayjs(d).format('DD/MM/YYYY HH:mm') : '—')

export default function OrgAdminDashboard() {
  const user = useSelector((s) => s.auth.user)
  const orgId = user?.organizationId
  const isFarm = user?.organizationType === ORG_TYPES.FARM

  const usersQuery = useQuery({
    queryKey: ['org-dashboard', 'users'],
    queryFn: () => usersApi.list({ page: 1, pageSize: 100 }),
  })
  const productsQuery = useQuery({
    queryKey: ['org-dashboard', 'products'],
    queryFn: () => productsApi.list({ page: 1, pageSize: 100 }),
  })
  const batchesQuery = useQuery({
    queryKey: ['org-dashboard', 'batches', orgId],
    queryFn: () => batchesApi.list({ organizationId: orgId ?? undefined, page: 1, pageSize: 100 }),
  })
  const seasonsQuery = useQuery({
    queryKey: ['org-dashboard', 'seasons'],
    queryFn: () => seasonsApi.list({ page: 1, pageSize: 100 }),
    enabled: isFarm,
  })
  const inspQuery = useQuery({
    queryKey: ['org-dashboard', 'inspections'],
    queryFn: () => inspectionsApi.search({ page: 1, pageSize: 100 }),
  })
  const certQuery = useQuery({
    queryKey: ['org-dashboard', 'certificates'],
    queryFn: () => certificatesApi.search({ page: 1, pageSize: 100 }),
  })

  const users = useMemo(() => usersQuery.data?.items ?? [], [usersQuery.data])
  const products = useMemo(() => productsQuery.data?.items ?? [], [productsQuery.data])
  const batches = useMemo(() => batchesQuery.data?.items ?? [], [batchesQuery.data])
  const seasons = useMemo(() => seasonsQuery.data?.items ?? [], [seasonsQuery.data])
  const inspections = useMemo(() => inspQuery.data?.items ?? [], [inspQuery.data])
  const certificates = useMemo(() => certQuery.data?.items ?? [], [certQuery.data])

  const metrics = useMemo(() => {
    const activeUsers = users.filter((u) => u.isActive).length
    const totalBatchQty = Math.round(batches.reduce((sum, b) => sum + Number(b.quantity || 0), 0) * 100) / 100

    const passBatches = batches.filter((b) => b.latestInspectionResult === 'PASS').length
    const failBatches = batches.filter((b) => b.latestInspectionResult === 'FAIL').length
    const pendingBatches = batches.length - passBatches - failBatches

    const batchStatusChart = [
      { key: 'PASS', name: INSPECTION_META.PASS.label, value: passBatches, color: INSPECTION_META.PASS.hex },
      { key: 'PENDING', name: INSPECTION_META.PENDING.label, value: pendingBatches, color: INSPECTION_META.PENDING.hex },
      { key: 'FAIL', name: INSPECTION_META.FAIL.label, value: failBatches, color: INSPECTION_META.FAIL.hex },
    ].filter((d) => d.value > 0)

    const qtyByProductMap = new Map()
    for (const b of batches) {
      const name = b.productName || `Sản phẩm #${b.productId}`
      qtyByProductMap.set(name, (qtyByProductMap.get(name) ?? 0) + Number(b.quantity || 0))
    }
    const qtyByProduct = Array.from(qtyByProductMap.entries())
      .map(([name, quantity]) => ({ name, quantity: Math.round(quantity * 100) / 100 }))
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 6)

    const passInsp = inspections.filter((i) => i.result === 'PASS').length
    const decidedInsp = inspections.filter((i) => i.result === 'PASS' || i.result === 'FAIL').length
    const passRate = decidedInsp > 0 ? Math.round((passInsp / decidedInsp) * 100) : 0

    const activeCerts = certificates.filter((c) => c.status === 'ACTIVE')
    const activeSeasons = seasons.filter((s) => ['PLANNED', 'GROWING', 'HARVESTED'].includes(s.status))

    return {
      totalUsers: usersQuery.data?.totalCount ?? users.length,
      activeUsers,
      totalProducts: productsQuery.data?.totalCount ?? products.length,
      totalBatches: batchesQuery.data?.totalCount ?? batches.length,
      totalBatchQty,
      batchStatusChart,
      qtyByProduct,
      passRate,
      activeCertCount: activeCerts.length,
      activeSeasons: activeSeasons.slice(0, 5),
      recentBatches: batches.slice(0, 6),
      recentUsers: users.slice(0, 6),
    }
  }, [users, usersQuery.data, products, productsQuery.data, batches, batchesQuery.data, seasons, inspections, certificates])

  const firstError = usersQuery.error || productsQuery.error || batchesQuery.error
  const orgTypeLabel = ORG_TYPE_LABEL[user?.organizationType] || user?.organizationType

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Card size="small">
        <Space style={{ justifyContent: 'space-between', width: '100%' }} wrap>
          <div>
            <Typography.Title level={4} style={{ margin: 0 }}>
              Xin chào, {user?.fullName || 'Quản trị tổ chức'}
            </Typography.Title>
            <Typography.Text type="secondary">
              {user?.organizationName || 'Tổ chức'}
              {orgTypeLabel ? ` (${orgTypeLabel})` : ''} · Hôm nay {dayjs().format('DD/MM/YYYY')}
            </Typography.Text>
          </div>
          <Space wrap size="small">
            <Link to="/users"><Button>Nhân sự</Button></Link>
            <Link to="/products"><Button>Sản phẩm</Button></Link>
            {isFarm && <Link to="/seasons"><Button>Mùa vụ</Button></Link>}
            <Link to="/batches"><Button type="primary">Quản lý lô hàng</Button></Link>
          </Space>
        </Space>
      </Card>

      {firstError && <Alert type="error" showIcon message={parseError(firstError).messages.join(' | ')} />}

      <Row gutter={[12, 12]}>
        <Col xs={12} md={6}>
          <Link to="/users" style={{ display: 'block', height: '100%' }}>
            <Card size="small" hoverable style={{ height: '100%' }} loading={usersQuery.isLoading}>
              <Statistic
                title="Nhân sự tổ chức"
                value={metrics.totalUsers}
                suffix={<span className="text-xs text-gray-500">({metrics.activeUsers} hoạt động)</span>}
              />
            </Card>
          </Link>
        </Col>
        <Col xs={12} md={6}>
          <Link to="/products" style={{ display: 'block', height: '100%' }}>
            <Card size="small" hoverable style={{ height: '100%' }} loading={productsQuery.isLoading}>
              <Statistic title="Danh mục sản phẩm" value={metrics.totalProducts} valueStyle={{ color: '#15803d' }} />
            </Card>
          </Link>
        </Col>
        <Col xs={12} md={6}>
          <Link to="/batches" style={{ display: 'block', height: '100%' }}>
            <Card size="small" hoverable style={{ height: '100%' }} loading={batchesQuery.isLoading}>
              <Statistic
                title="Lô hàng đang giữ"
                value={metrics.totalBatches}
                suffix={<span className="text-xs text-gray-500">({fmtNum(metrics.totalBatchQty)} kg)</span>}
              />
            </Card>
          </Link>
        </Col>
        <Col xs={12} md={6}>
          <Link to="/inspections" style={{ display: 'block', height: '100%' }}>
            <Card size="small" hoverable style={{ height: '100%' }} loading={certQuery.isLoading}>
              <Statistic
                title="Chứng nhận hiệu lực"
                value={metrics.activeCertCount}
                valueStyle={{ color: '#2563eb' }}
                suffix={<span className="text-xs text-gray-500">(đạt {metrics.passRate}%)</span>}
              />
            </Card>
          </Link>
        </Col>
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={10}>
          <Card size="small" style={{ height: '100%' }} title="Trạng thái kiểm định lô hàng">
            {batchesQuery.isLoading ? (
              <div className="text-center py-8"><Spin /></div>
            ) : metrics.batchStatusChart.length === 0 ? (
              <Empty description="Chưa có lô hàng nào" />
            ) : (
              <ResponsiveContainer width="100%" height={250}>
                <PieChart>
                  <Pie
                    data={metrics.batchStatusChart}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={48}
                    outerRadius={80}
                    paddingAngle={3}
                    label
                  >
                    {metrics.batchStatusChart.map((d) => (
                      <Cell key={d.key} fill={d.color} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v) => [`${v} lô hàng`, 'Số lượng']} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            )}
          </Card>
        </Col>
        <Col xs={24} lg={14}>
          <Card size="small" style={{ height: '100%' }} title="Sản lượng lô hàng theo sản phẩm">
            {batchesQuery.isLoading ? (
              <div className="text-center py-8"><Spin /></div>
            ) : metrics.qtyByProduct.length === 0 ? (
              <Empty description="Chưa có dữ liệu sản lượng" />
            ) : (
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={metrics.qtyByProduct} margin={{ top: 12, right: 20, left: 4, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="name" />
                  <YAxis unit=" kg" width={68} />
                  <Tooltip formatter={(v) => [`${fmtNum(v)} kg`, 'Sản lượng']} />
                  <Bar dataKey="quantity" fill="#15803d" name="Sản lượng" barSize={48} radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </Card>
        </Col>
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={24} xl={13}>
          <Card
            size="small"
            style={{ height: '100%' }}
            title="Lô hàng gần đây"
            extra={<Link to="/batches">Xem tất cả</Link>}
          >
            <Table
              rowKey="batchId"
              size="small"
              loading={batchesQuery.isLoading}
              dataSource={metrics.recentBatches}
              pagination={false}
              scroll={{ x: 520 }}
              locale={{ emptyText: 'Chưa có lô hàng nào' }}
              columns={[
                {
                  title: 'Mã lô / Sản phẩm',
                  render: (_, b) => (
                    <div>
                      <Link to={`/batches/${b.batchId}`} style={{ fontWeight: 500 }}>{b.batchCode}</Link>
                      <div className="text-xs text-gray-500">{b.productName}</div>
                    </div>
                  ),
                },
                {
                  title: 'Số lượng',
                  dataIndex: 'quantity',
                  align: 'right',
                  render: (q, b) => `${fmtNum(q)} ${b.productUnit ?? 'kg'}`,
                },
                {
                  title: 'Trạng thái',
                  render: (_, b) => {
                    const meta = INSPECTION_META[b.latestInspectionResult] ?? INSPECTION_META.PENDING
                    return (
                      <Space size={4} wrap>
                        {b.isRecalled && <Tag color="red">Thu hồi</Tag>}
                        <Tag color={meta.color}>{meta.label}</Tag>
                      </Space>
                    )
                  },
                },
                { title: 'Ngày tạo', dataIndex: 'createdAt', width: 130, render: fmtDateTime },
              ]}
            />
          </Card>
        </Col>

        <Col xs={24} xl={11}>
          <Card
            size="small"
            style={{ height: '100%' }}
            title="Nhân sự tổ chức"
            extra={<Link to="/users">Quản lý</Link>}
          >
            <Table
              rowKey="userId"
              size="small"
              loading={usersQuery.isLoading}
              dataSource={metrics.recentUsers}
              pagination={false}
              scroll={{ x: 420 }}
              locale={{ emptyText: 'Chưa có nhân sự nào' }}
              columns={[
                {
                  title: 'Họ tên',
                  render: (_, u) => (
                    <div>
                      <Typography.Text strong>{u.fullName}</Typography.Text>
                      <div className="text-xs text-gray-500">{u.email}</div>
                    </div>
                  ),
                },
                {
                  title: 'Vai trò',
                  dataIndex: 'role',
                  width: 120,
                  render: (r) => <Tag color="green">{roleLabel(r)}</Tag>,
                },
                {
                  title: 'Trạng thái',
                  dataIndex: 'isActive',
                  width: 105,
                  render: (active) => <Tag color={active ? 'blue' : 'default'}>{active ? 'Hoạt động' : 'Vô hiệu'}</Tag>,
                },
              ]}
            />
          </Card>
        </Col>
      </Row>

      {isFarm && metrics.activeSeasons.length > 0 && (
        <Card
          size="small"
          title="Mùa vụ đang hoạt động"
          extra={<Link to="/seasons">Xem tất cả</Link>}
        >
          <Table
            rowKey="seasonId"
            size="small"
            loading={seasonsQuery.isLoading}
            dataSource={metrics.activeSeasons}
            pagination={false}
            scroll={{ x: 640 }}
            columns={[
              {
                title: 'Mùa vụ',
                render: (_, s) => (
                  <div>
                    <Link to={`/seasons/${s.seasonId}`} style={{ fontWeight: 500 }}>{s.seasonCode}</Link>
                    <div className="text-xs text-gray-500">{s.name}</div>
                  </div>
                ),
              },
              { title: 'Sản phẩm / Lô trồng', render: (_, s) => `${s.productName ?? '—'} · ${s.plotName}` },
              { title: 'Diện tích', dataIndex: 'areaHectares', align: 'right', width: 100, render: (a) => `${fmtNum(a)} ha` },
              { title: 'Thu hoạch', dataIndex: 'expectedHarvestDate', width: 110, render: fmtDate },
              {
                title: 'Trạng thái',
                dataIndex: 'status',
                width: 120,
                render: (st) => <Tag color={SEASON_STATUS[st]?.color}>{statusLabel(st)}</Tag>,
              },
              {
                title: '',
                width: 90,
                render: (_, s) =>
                  s.status === 'HARVESTED' ? (
                    <Link to={`/batches?createForSeason=${s.seasonId}`}>
                      <Button size="small" type="primary" ghost>Tạo lô</Button>
                    </Link>
                  ) : (
                    <Link to={`/seasons/${s.seasonId}`}>
                      <Button size="small">Chi tiết</Button>
                    </Link>
                  ),
              },
            ]}
          />
        </Card>
      )}
    </Space>
  )
}
