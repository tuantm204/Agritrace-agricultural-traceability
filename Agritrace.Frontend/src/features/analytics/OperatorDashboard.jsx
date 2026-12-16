import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Alert, Badge, Button, Card, Col, Empty, List, Row, Space, Spin, Statistic, Table, Tag, Typography } from 'antd'
import dayjs from 'dayjs'
import { useSelector } from 'react-redux'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { batchesApi } from '../batches/api'
import TransferModal from '../batches/TransferModal'
import { expiryStatus } from '../batches/qualityGrade'
import { notificationsApi } from '../notifications/api'
import { canTransfer, isTransferredOut } from '../../config/permissions'
import { ORG_TYPES } from '../../config/roles'
import { parseError } from '../../utils/errorHandler'

const ORG_TYPE_LABEL = {
  FARM: 'Nông trại',
  PROCESSOR: 'Cơ sở chế biến',
  DISTRIBUTOR: 'Nhà phân phối',
  RETAILER: 'Nhà bán lẻ',
}

const INSPECTION_TAGS = {
  PASS: { color: 'green', label: 'Đạt' },
  FAIL: { color: 'red', label: 'Không đạt' },
  PENDING: { color: 'gold', label: 'Chờ kiểm định' },
}

const fmtNum = (n) => Number(n ?? 0).toLocaleString('vi-VN', { maximumFractionDigits: 2 })
const fmtDateTime = (d) => (d ? dayjs(d).format('DD/MM/YYYY HH:mm') : '—')

export default function OperatorDashboard() {
  const user = useSelector((s) => s.auth.user)
  const orgId = user?.organizationId
  const isRetailer = user?.organizationType === ORG_TYPES.RETAILER
  const [transferTarget, setTransferTarget] = useState(null)

  const batchesQuery = useQuery({
    queryKey: ['operator-dashboard', 'batches', orgId],
    queryFn: () => batchesApi.list({ organizationId: orgId ?? undefined, page: 1, pageSize: 100 }),
  })
  const notifQuery = useQuery({
    queryKey: ['operator-dashboard', 'notifications'],
    queryFn: () => notificationsApi.list({ page: 1, pageSize: 5 }),
  })
  const unreadQuery = useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: notificationsApi.unreadCount,
  })

  const batches = useMemo(() => batchesQuery.data?.items ?? [], [batchesQuery.data])
  const notifications = useMemo(() => (notifQuery.data?.items ?? []).slice(0, 5), [notifQuery.data])
  const unreadCount = unreadQuery.data?.unreadCount ?? 0

  const metrics = useMemo(() => {
    const held = batches.filter((b) => !isTransferredOut(user, b))
    const transferred = batches.filter((b) => isTransferredOut(user, b))
    const readyToTransfer = held.filter((b) => canTransfer(user, b))
    const recalled = held.filter((b) => b.isRecalled)
    const expiryAlerts = held.filter((b) => {
      if (!b.expiryDate) return false
      const st = expiryStatus(b.expiryDate)
      return st.color === 'red' || st.color === 'orange'
    })

    const heldQty = Math.round(held.reduce((sum, b) => sum + Number(b.quantity || 0), 0) * 100) / 100

    const statusChart = [
      { key: 'HELD', name: 'Đang giữ tại đơn vị', value: held.length - recalled.length, color: '#15803d' },
      { key: 'TRANSFERRED', name: 'Đã chuyển giao', value: transferred.length, color: '#2563eb' },
      { key: 'RECALLED', name: 'Đang thu hồi', value: recalled.length, color: '#dc2626' },
    ].filter((d) => d.value > 0)

    const qtyMap = new Map()
    for (const b of held) {
      const name = b.productName || `Sản phẩm #${b.productId}`
      qtyMap.set(name, (qtyMap.get(name) ?? 0) + Number(b.quantity || 0))
    }
    const qtyByProduct = Array.from(qtyMap.entries())
      .map(([name, quantity]) => ({ name, quantity: Math.round(quantity * 100) / 100 }))
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 6)

    return {
      held: held.slice(0, 6),
      heldCount: held.length,
      heldQty,
      transferredCount: transferred.length,
      readyToTransfer,
      recalled,
      expiryAlerts,
      statusChart,
      qtyByProduct,
    }
  }, [batches, user])

  const orgTypeLabel = ORG_TYPE_LABEL[user?.organizationType] || user?.organizationType

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Card size="small">
        <Space style={{ justifyContent: 'space-between', width: '100%' }} wrap>
          <div>
            <Typography.Title level={4} style={{ margin: 0 }}>
              Xin chào, {user?.fullName || 'Nhân viên vận hành'}
            </Typography.Title>
            <Typography.Text type="secondary">
              {user?.organizationName || 'Tổ chức'}
              {orgTypeLabel ? ` (${orgTypeLabel})` : ''} · Hôm nay {dayjs().format('DD/MM/YYYY')}
            </Typography.Text>
          </div>
          <Space wrap size="small">
            <Link to="/batches"><Button type="primary">Quản lý lô hàng</Button></Link>
            <Link to="/products"><Button>Sản phẩm</Button></Link>
            <Link to="/scan"><Button>Quét QR</Button></Link>
          </Space>
        </Space>
      </Card>

      {batchesQuery.error && <Alert type="error" showIcon message={parseError(batchesQuery.error).messages.join(' | ')} />}

      <Row gutter={[12, 12]}>
        <Col xs={12} md={6}>
          <Link to="/batches" style={{ display: 'block', height: '100%' }}>
            <Card size="small" hoverable style={{ height: '100%' }} loading={batchesQuery.isLoading}>
              <Statistic
                title="Lô đang giữ tại đơn vị"
                value={metrics.heldCount}
                valueStyle={{ color: '#15803d' }}
                suffix={<span className="text-xs text-gray-500">({fmtNum(metrics.heldQty)} kg)</span>}
              />
            </Card>
          </Link>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small" style={{ height: '100%' }} loading={batchesQuery.isLoading}>
            <Statistic
              title={isRetailer ? 'Cảnh báo HSD / Thu hồi' : 'Sẵn sàng chuyển giao'}
              value={isRetailer ? metrics.expiryAlerts.length + metrics.recalled.length : metrics.readyToTransfer.length}
              valueStyle={{ color: isRetailer ? (metrics.expiryAlerts.length + metrics.recalled.length > 0 ? '#dc2626' : undefined) : '#2563eb' }}
            />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small" style={{ height: '100%' }} loading={batchesQuery.isLoading}>
            <Statistic title="Đã chuyển giao đi" value={metrics.transferredCount} />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Link to="/notifications" style={{ display: 'block', height: '100%' }}>
            <Card size="small" hoverable style={{ height: '100%' }} loading={unreadQuery.isLoading}>
              <Statistic
                title="Thông báo chưa đọc"
                value={unreadCount}
                valueStyle={{ color: unreadCount > 0 ? '#dc2626' : undefined }}
              />
            </Card>
          </Link>
        </Col>
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={10}>
          <Card size="small" style={{ height: '100%' }} title="Tình trạng lô hàng">
            {batchesQuery.isLoading ? (
              <div className="text-center py-8"><Spin /></div>
            ) : metrics.statusChart.length === 0 ? (
              <Empty description="Chưa có lô hàng nào" />
            ) : (
              <ResponsiveContainer width="100%" height={250}>
                <PieChart>
                  <Pie
                    data={metrics.statusChart}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={48}
                    outerRadius={80}
                    paddingAngle={3}
                    label
                  >
                    {metrics.statusChart.map((d) => (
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
          <Card size="small" style={{ height: '100%' }} title="Sản lượng đang giữ theo sản phẩm">
            {batchesQuery.isLoading ? (
              <div className="text-center py-8"><Spin /></div>
            ) : metrics.qtyByProduct.length === 0 ? (
              <Empty description="Hiện không có lô hàng nào tại đơn vị" />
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
        <Col xs={24} xl={14}>
          <Card
            size="small"
            style={{ height: '100%' }}
            title="Lô hàng đang giữ tại đơn vị"
            extra={<Link to="/batches">Xem tất cả</Link>}
          >
            <Table
              rowKey="batchId"
              size="small"
              loading={batchesQuery.isLoading}
              dataSource={metrics.held}
              pagination={false}
              scroll={{ x: 560 }}
              locale={{ emptyText: 'Hiện không có lô hàng nào tại đơn vị' }}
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
                    const insp = INSPECTION_TAGS[b.latestInspectionResult] ?? INSPECTION_TAGS.PENDING
                    return (
                      <Space size={4} wrap>
                        {b.isRecalled && <Tag color="red">Thu hồi</Tag>}
                        <Tag color={insp.color}>{insp.label}</Tag>
                      </Space>
                    )
                  },
                },
                {
                  title: 'Thao tác',
                  width: 170,
                  render: (_, b) => (
                    <Space size="small">
                      <Link to={`/batches/${b.batchId}`}><Button size="small">Chi tiết</Button></Link>
                      {canTransfer(user, b) && (
                        <Button size="small" type="primary" ghost onClick={() => setTransferTarget(b)}>
                          Chuyển giao
                        </Button>
                      )}
                    </Space>
                  ),
                },
              ]}
            />
          </Card>
        </Col>

        <Col xs={24} xl={10}>
          <Card
            size="small"
            style={{ height: '100%' }}
            title={
              <Space>
                <span>Thông báo gần đây</span>
                {unreadCount > 0 && <Badge count={unreadCount} />}
              </Space>
            }
            extra={<Link to="/notifications">Xem tất cả</Link>}
          >
            {notifQuery.isLoading ? (
              <div className="text-center py-6"><Spin /></div>
            ) : notifications.length === 0 ? (
              <Empty description="Chưa có thông báo nào" />
            ) : (
              <List
                size="small"
                dataSource={notifications}
                renderItem={(n) => (
                  <List.Item>
                    <List.Item.Meta
                      title={
                        <Space size="small">
                          {!n.isRead && <Tag color="red">Mới</Tag>}
                          <span>{n.title}</span>
                        </Space>
                      }
                      description={
                        <div>
                          <div>{n.message}</div>
                          <div className="text-xs text-gray-400 mt-0.5">{fmtDateTime(n.createdAt)}</div>
                        </div>
                      }
                    />
                  </List.Item>
                )}
              />
            )}
          </Card>
        </Col>
      </Row>

      <TransferModal batch={transferTarget} open={transferTarget !== null} onClose={() => setTransferTarget(null)} />
    </Space>
  )
}
