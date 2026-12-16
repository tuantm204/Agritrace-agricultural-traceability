import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Alert, Badge, Button, Card, Col, Empty, List, Row, Space, Spin, Statistic, Table, Tag, Typography } from 'antd'
import dayjs from 'dayjs'
import { useSelector } from 'react-redux'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { batchesApi, saveBlob } from '../batches/api'
import { notificationsApi } from '../notifications/api'
import { seasonsApi } from '../seasons/api'
import { SEASON_STATUS, fmtDate, statusLabel } from '../seasons/constants'
import { parseError } from '../../utils/errorHandler'

const STATUS_CHART_COLORS = {
  PLANNED: '#8c8c8c',
  GROWING: '#15803d',
  HARVESTED: '#d97706',
  CLOSED: '#2563eb',
  CANCELLED: '#dc2626',
}

const fmtDateTime = (d) => (d ? dayjs(d).format('DD/MM/YYYY HH:mm') : '—')

export default function FarmerDashboard() {
  const user = useSelector((s) => s.auth.user)
  const orgId = user?.organizationId
  const [downloadingId, setDownloadingId] = useState(null)

  const seasonsQuery = useQuery({
    queryKey: ['farmer-dashboard', 'seasons'],
    queryFn: () => seasonsApi.list({ page: 1, pageSize: 100 }),
  })
  const batchesQuery = useQuery({
    queryKey: ['farmer-dashboard', 'batches', orgId],
    queryFn: () => batchesApi.list({ organizationId: orgId ?? undefined, page: 1, pageSize: 100 }),
  })
  const notifQuery = useQuery({
    queryKey: ['farmer-dashboard', 'notifications'],
    queryFn: notificationsApi.list,
  })
  const unreadQuery = useQuery({
    queryKey: ['notifications', 'unread'],
    queryFn: notificationsApi.unreadCount,
  })

  const seasons = useMemo(() => seasonsQuery.data?.items ?? [], [seasonsQuery.data])
  const batches = useMemo(() => batchesQuery.data?.items ?? [], [batchesQuery.data])
  const notifications = useMemo(() => (notifQuery.data?.items ?? []).slice(0, 5), [notifQuery.data])
  const unreadCount = unreadQuery.data?.unreadCount ?? 0

  const metrics = useMemo(() => {
    const growing = seasons.filter((s) => s.status === 'GROWING')
    const harvested = seasons.filter((s) => s.status === 'HARVESTED')
    const activeSeasons = seasons.filter((s) => ['PLANNED', 'GROWING', 'HARVESTED'].includes(s.status))
    const growingArea = growing.reduce((sum, s) => sum + Number(s.areaHectares || 0), 0)
    const totalBatchQty = batches.reduce((sum, b) => sum + Number(b.quantity || 0), 0)

    const statusCounts = Object.keys(SEASON_STATUS)
      .map((key) => ({
        key,
        name: statusLabel(key),
        value: seasons.filter((s) => s.status === key).length,
      }))
      .filter((d) => d.value > 0)

    const qtyByProductMap = new Map()
    for (const b of batches) {
      const name = b.productName || `Sản phẩm #${b.productId}`
      qtyByProductMap.set(name, (qtyByProductMap.get(name) ?? 0) + Number(b.quantity || 0))
    }
    const qtyByProduct = Array.from(qtyByProductMap.entries())
      .map(([name, quantity]) => ({ name, quantity: Math.round(quantity * 100) / 100 }))
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 6)

    return {
      growingCount: growing.length,
      growingArea: Math.round(growingArea * 100) / 100,
      harvestedCount: harvested.length,
      totalBatches: batchesQuery.data?.totalCount ?? batches.length,
      totalBatchQty: Math.round(totalBatchQty * 100) / 100,
      activeSeasons: activeSeasons.slice(0, 6),
      recentBatches: batches.slice(0, 6),
      statusCounts,
      qtyByProduct,
    }
  }, [seasons, batches, batchesQuery.data])

  const handleDownloadQr = async (batch) => {
    setDownloadingId(batch.batchId)
    try {
      const blob = await batchesApi.downloadQr(batch.batchId)
      saveBlob(blob, `${batch.batchCode || `batch-${batch.batchId}`}.png`)
    } finally {
      setDownloadingId(null)
    }
  }

  const firstError = seasonsQuery.error || batchesQuery.error

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Card size="small">
        <Space style={{ justifyContent: 'space-between', width: '100%' }} wrap>
          <div>
            <Typography.Title level={4} style={{ margin: 0 }}>
              Xin chào, {user?.fullName || 'Nông dân'}
            </Typography.Title>
            <Typography.Text type="secondary">
              {user?.organizationName ? `${user.organizationName} · ` : ''}Hôm nay {dayjs().format('DD/MM/YYYY')}
            </Typography.Text>
          </div>
          <Space wrap>
            <Link to="/seasons">
              <Button type="primary">Quản lý mùa vụ</Button>
            </Link>
            <Link to="/batches">
              <Button>Tạo / xem lô hàng</Button>
            </Link>
            <Link to="/scan">
              <Button>Quét QR</Button>
            </Link>
          </Space>
        </Space>
      </Card>

      {firstError && <Alert type="error" showIcon message={parseError(firstError).messages.join(' | ')} />}

      <Row gutter={[12, 12]}>
        <Col xs={12} md={6}>
          <Card size="small" style={{ height: '100%' }} loading={seasonsQuery.isLoading}>
            <Statistic
              title="Mùa vụ đang canh tác"
              value={metrics.growingCount}
              valueStyle={{ color: '#15803d' }}
              suffix={<span className="text-xs text-gray-500">({metrics.growingArea} ha)</span>}
            />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small" style={{ height: '100%' }} loading={seasonsQuery.isLoading}>
            <Statistic
              title="Đã thu hoạch (chờ xuất lô)"
              value={metrics.harvestedCount}
              valueStyle={{ color: metrics.harvestedCount > 0 ? '#d97706' : undefined }}
            />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small" style={{ height: '100%' }} loading={batchesQuery.isLoading}>
            <Statistic
              title="Tổng lô hàng đã tạo"
              value={metrics.totalBatches}
              suffix={<span className="text-xs text-gray-500">({metrics.totalBatchQty.toLocaleString('vi-VN')} kg)</span>}
            />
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
          <Card size="small" style={{ height: '100%' }} title="Phân bổ mùa vụ theo trạng thái">
            {seasonsQuery.isLoading ? (
              <div className="text-center py-8"><Spin /></div>
            ) : metrics.statusCounts.length === 0 ? (
              <Empty description="Chưa có mùa vụ nào" />
            ) : (
              <ResponsiveContainer width="100%" height={250}>
                <PieChart>
                  <Pie
                    data={metrics.statusCounts}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={48}
                    outerRadius={80}
                    paddingAngle={3}
                    label
                  >
                    {metrics.statusCounts.map((d) => (
                      <Cell key={d.key} fill={STATUS_CHART_COLORS[d.key] ?? '#15803d'} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v) => [`${v} mùa vụ`, 'Số lượng']} />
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
              <Empty description="Chưa có lô hàng nào" />
            ) : (
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={metrics.qtyByProduct} margin={{ top: 12, right: 20, left: 4, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="name" />
                  <YAxis unit=" kg" width={68} />
                  <Tooltip formatter={(v) => [`${Number(v).toLocaleString('vi-VN')} kg`, 'Sản lượng']} />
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
            title="Mùa vụ đang hoạt động"
            extra={<Link to="/seasons">Xem tất cả</Link>}
          >
            <Table
              rowKey="seasonId"
              size="small"
              loading={seasonsQuery.isLoading}
              dataSource={metrics.activeSeasons}
              pagination={false}
              scroll={{ x: 540 }}
              locale={{ emptyText: 'Chưa có mùa vụ đang hoạt động' }}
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
                {
                  title: 'Thu hoạch',
                  dataIndex: 'expectedHarvestDate',
                  width: 105,
                  render: fmtDate,
                },
                {
                  title: 'Trạng thái',
                  dataIndex: 'status',
                  width: 115,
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
                        <Button size="small">Nhật ký</Button>
                      </Link>
                    ),
                },
              ]}
            />
          </Card>
        </Col>

        <Col xs={24} xl={11}>
          <Card
            size="small"
            style={{ height: '100%' }}
            title="Lô hàng mới tạo gần đây"
            extra={<Link to="/batches">Xem tất cả</Link>}
          >
            <Table
              rowKey="batchId"
              size="small"
              loading={batchesQuery.isLoading}
              dataSource={metrics.recentBatches}
              pagination={false}
              scroll={{ x: 460 }}
              locale={{ emptyText: 'Chưa có lô hàng nào' }}
              columns={[
                {
                  title: 'Mã lô',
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
                  render: (q) => `${Number(q ?? 0).toLocaleString('vi-VN')} kg`,
                },
                {
                  title: 'Ngày tạo',
                  dataIndex: 'createdAt',
                  width: 130,
                  render: fmtDateTime,
                },
                {
                  title: '',
                  width: 80,
                  render: (_, b) => (
                    <Button size="small" loading={downloadingId === b.batchId} onClick={() => handleDownloadQr(b)}>
                      Tải QR
                    </Button>
                  ),
                },
              ]}
            />
          </Card>
        </Col>
      </Row>

      <Card
        size="small"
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
    </Space>
  )
}
