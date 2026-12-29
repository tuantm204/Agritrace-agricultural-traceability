import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Alert, Button, Card, Col, Empty, Progress, Row, Segmented, Space, Spin, Table, Tag,
} from 'antd'
import {
  ArrowRightOutlined,
  BankOutlined,
  CheckCircleOutlined,
  ClockCircleOutlined,
  InboxOutlined,
  SafetyCertificateOutlined,
  TeamOutlined,
} from '@ant-design/icons'
import { Link } from 'react-router-dom'
import {
  Bar, BarChart, CartesianGrid, Cell, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from 'recharts'
import { analyticsApi, toList } from './api'
import { batchesApi } from '../batches/api'
import { inspectionsApi } from '../inspections/api'
import { organizationsApi } from '../organizations/api'
import { recallsApi } from '../recalls/api'
import { usersApi } from '../users/api'
import { parseError } from '../../utils/errorHandler'

const CHART_COLORS = ['#15803d', '#0284c7', '#d97706', '#7c3aed', '#0d9488', '#dc2626', '#4f46e5', '#65a30d']

const EVENT_LABEL = {
  HARVEST: 'Thu hoạch',
  INSPECT: 'Kiểm định',
  TRANSFER: 'Chuyển giao',
  RECEIVE: 'Tiếp nhận',
  PROCESS: 'Sơ chế',
  PACKAGE: 'Đóng gói',
  TRANSPORT: 'Vận chuyển',
  SPLIT: 'Tách lô',
  MERGE: 'Gộp lô',
  RECALL: 'Thu hồi',
}

const ORG_TYPE_META = {
  FARM: { label: 'Nông trại / HTX', color: '#15803d', tag: 'green' },
  PROCESSOR: { label: 'Cơ sở chế biến', color: '#0284c7', tag: 'blue' },
  DISTRIBUTOR: { label: 'Siêu thị / NPP', color: '#d97706', tag: 'gold' },
  RETAILER: { label: 'Cửa hàng bán lẻ', color: '#7c3aed', tag: 'purple' },
}

const ORG_STATUS_TAG = {
  ACTIVE: { label: 'Hoạt động', color: 'green' },
  INACTIVE: { label: 'Ngưng hoạt động', color: 'default' },
  SUSPENDED: { label: 'Tạm khóa', color: 'red' },
}

const fmtNum = (n, digits = 2) => Number(n ?? 0).toLocaleString('vi-VN', { maximumFractionDigits: digits })
const fmtHours = (h) => {
  const num = Number(h ?? 0)
  if (num <= 0) return '0 giờ'
  if (num < 1) return `${Math.round(num * 60)} phút`
  return `${num.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} giờ`
}
const isRecallOpen = (r) => !(r?.isResolved || r?.resolvedAt || r?.status === 'RESOLVED')

function KpiCard({ title, value, suffix, subtitle, icon, iconBg, iconColor, to, loading, valueColor = '#111827' }) {
  const card = (
    <Card
      size="small"
      hoverable={Boolean(to)}
      loading={loading}
      style={{
        height: '100%',
        borderRadius: 12,
        border: '1px solid #e5e7eb',
        boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04)',
      }}
      styles={{ body: { padding: '16px 18px' } }}
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 13, color: '#6b7280', fontWeight: 500, marginBottom: 6 }}>{title}</div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 28, fontWeight: 700, lineHeight: 1.15, color: valueColor }}>
              {value}
            </span>
            {suffix && <span style={{ fontSize: 13, color: '#6b7280', fontWeight: 500 }}>{suffix}</span>}
          </div>
          {subtitle && (
            <div style={{ fontSize: 12, color: '#6b7280', marginTop: 8, lineHeight: 1.35 }}>
              {subtitle}
            </div>
          )}
        </div>
        <div
          style={{
            width: 42,
            height: 42,
            borderRadius: 10,
            background: iconBg,
            color: iconColor,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 20,
            flexShrink: 0,
          }}
        >
          {icon}
        </div>
      </div>
    </Card>
  )
  return to ? <Link to={to} style={{ display: 'block', height: '100%', textDecoration: 'none' }}>{card}</Link> : card
}

function SectionCard({ title, extra, loading, error, children, bodyStyle }) {
  return (
    <Card
      size="small"
      title={<span style={{ fontWeight: 600, fontSize: 14, color: '#111827' }}>{title}</span>}
      extra={extra}
      style={{
        height: '100%',
        borderRadius: 12,
        border: '1px solid #e5e7eb',
        boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04)',
      }}
      styles={{
        header: { borderBottom: '1px solid #f3f4f6', paddingInline: 18, minHeight: 46 },
        body: { padding: 18, ...bodyStyle },
      }}
    >
      {loading ? (
        <div className="text-center py-10"><Spin /></div>
      ) : error ? (
        <Alert type="error" showIcon message={parseError(error).messages.join(' | ')} />
      ) : children}
    </Card>
  )
}

function OrgDistTooltip({ active, payload, mode }) {
  if (!active || !payload?.length) return null
  const item = payload[0].payload
  return (
    <div style={{
      background: '#fff',
      border: '1px solid #e5e7eb',
      borderRadius: 8,
      padding: '8px 12px',
      boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
      fontSize: 12,
    }}>
      <div style={{ fontWeight: 600, color: '#111827', marginBottom: 4 }}>{item.name}</div>
      <div style={{ color: '#374151' }}>
        Số lô: <strong>{fmtNum(item.batchCount, 0)} lô</strong>
      </div>
      <div style={{ color: '#374151' }}>
        Sản lượng: <strong>{fmtNum(item.totalQuantity)} kg</strong>
      </div>
      {item.recalledCount > 0 && (
        <div style={{ color: '#dc2626', marginTop: 2 }}>
          Đang thu hồi: <strong>{item.recalledCount} lô</strong>
        </div>
      )}
      <div style={{ color: '#6b7280', marginTop: 2 }}>
        Tỷ trọng ({mode === 'count' ? 'số lô' : 'sản lượng'}): <strong>{item.percent}%</strong>
      </div>
    </div>
  )
}

function TimingTooltip({ active, payload }) {
  if (!active || !payload?.length) return null
  const item = payload[0].payload
  return (
    <div style={{
      background: '#fff',
      border: '1px solid #e5e7eb',
      borderRadius: 8,
      padding: '8px 12px',
      boxShadow: '0 4px 12px rgba(15, 23, 42, 0.08)',
      fontSize: 12,
    }}>
      <div style={{ fontWeight: 600, color: '#111827', marginBottom: 4 }}>{item.fullName}</div>
      <div style={{ color: '#15803d' }}>Trung bình: <strong>{fmtHours(item.hours)}</strong></div>
      <div style={{ color: '#6b7280' }}>Số lượt chuyển: <strong>{item.sampleCount}</strong></div>
    </div>
  )
}

export default function AdminDashboard() {
  const [distMode, setDistMode] = useState('count')

  const overviewQuery = useQuery({ queryKey: ['analytics', 'overview'], queryFn: analyticsApi.overview })
  const distQuery = useQuery({ queryKey: ['analytics', 'distribution'], queryFn: analyticsApi.batchDistribution })
  const timingQuery = useQuery({ queryKey: ['analytics', 'processing-time'], queryFn: analyticsApi.processingTime })
  const orgsQuery = useQuery({
    queryKey: ['admin-dashboard', 'organizations'],
    queryFn: () => organizationsApi.list({ page: 1, pageSize: 100 }),
  })
  const usersQuery = useQuery({
    queryKey: ['admin-dashboard', 'users'],
    queryFn: () => usersApi.list({ page: 1, pageSize: 100 }),
  })
  const batchesQuery = useQuery({
    queryKey: ['admin-dashboard', 'batches'],
    queryFn: () => batchesApi.list({ page: 1, pageSize: 100 }),
  })
  const pendingInspQuery = useQuery({
    queryKey: ['admin-dashboard', 'pending-inspections'],
    queryFn: () => inspectionsApi.pending({ page: 1, pageSize: 10 }),
  })
  const recallsQuery = useQuery({
    queryKey: ['admin-dashboard', 'recalls'],
    queryFn: recallsApi.list,
  })

  const overview = useMemo(() => overviewQuery.data ?? {}, [overviewQuery.data])
  const orgs = useMemo(() => orgsQuery.data?.items ?? [], [orgsQuery.data])
  const users = useMemo(() => usersQuery.data?.items ?? [], [usersQuery.data])
  const batches = useMemo(() => batchesQuery.data?.items ?? [], [batchesQuery.data])
  const recalls = useMemo(() => recallsQuery.data?.items ?? [], [recallsQuery.data])

  // Gộp trùng tên tổ chức (API group theo Product + Organization)
  const orgDistribution = useMemo(() => {
    const map = new Map()
    for (const row of toList(distQuery.data)) {
      const name = row.organizationName || 'Chưa phân bổ'
      const cur = map.get(name) ?? { name, batchCount: 0, totalQuantity: 0, recalledCount: 0 }
      cur.batchCount += Number(row.batchCount ?? 0)
      cur.totalQuantity += Number(row.totalQuantity ?? 0)
      cur.recalledCount += Number(row.recalledCount ?? 0)
      map.set(name, cur)
    }
    const list = Array.from(map.values())
      .map((x) => ({ ...x, totalQuantity: Math.round(x.totalQuantity * 100) / 100 }))
      .sort((a, b) => (distMode === 'count' ? b.batchCount - a.batchCount : b.totalQuantity - a.totalQuantity))
    const totalVal = list.reduce((sum, x) => sum + (distMode === 'count' ? x.batchCount : x.totalQuantity), 0)
    return list.map((x, idx) => {
      const value = distMode === 'count' ? x.batchCount : x.totalQuantity
      return {
        ...x,
        value,
        percent: totalVal > 0 ? Math.round((value / totalVal) * 1000) / 10 : 0,
        color: CHART_COLORS[idx % CHART_COLORS.length],
      }
    })
  }, [distQuery.data, distMode])

  const distTotalDisplay = useMemo(() => {
    if (distMode === 'count') {
      return {
        value: fmtNum(orgDistribution.reduce((s, x) => s + x.batchCount, 0), 0),
        unit: 'lô hàng',
      }
    }
    return {
      value: fmtNum(orgDistribution.reduce((s, x) => s + x.totalQuantity, 0)),
      unit: 'kg',
    }
  }, [orgDistribution, distMode])

  // Gộp theo sản phẩm từ API batchDistribution
  const productDistribution = useMemo(() => {
    const map = new Map()
    for (const row of toList(distQuery.data)) {
      const name = row.productName || 'Khác'
      const cur = map.get(name) ?? { name, quantity: 0, batches: 0 }
      cur.quantity += Number(row.totalQuantity ?? 0)
      cur.batches += Number(row.batchCount ?? 0)
      map.set(name, cur)
    }
    return Array.from(map.values())
      .map((x) => ({ ...x, quantity: Math.round(x.quantity * 100) / 100 }))
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 6)
  }, [distQuery.data])

  // Chuẩn hóa nhãn công đoạn từ FromEventType -> ToEventType
  const timingData = useMemo(() => {
    return toList(timingQuery.data)
      .map((d) => {
        const fromLabel = EVENT_LABEL[d.fromEventType] ?? d.fromEventType ?? '—'
        const toLabel = EVENT_LABEL[d.toEventType] ?? d.toEventType ?? '—'
        const hours = Math.round(Math.max(0, Number(d.averageHours ?? 0)) * 100) / 100
        return {
          name: `${fromLabel} → ${toLabel}`,
          fullName: `${fromLabel} → ${toLabel}`,
          hours,
          sampleCount: Number(d.sampleCount ?? 0),
        }
      })
      .sort((a, b) => b.hours - a.hours)
      .slice(0, 8)
  }, [timingQuery.data])

  const summary = useMemo(() => {
    const totalBatches = Number(overview.totalBatches ?? batchesQuery.data?.totalCount ?? batches.length)
    const recalledBatches = Number(overview.recalledBatches ?? batches.filter((b) => b.isRecalled).length)
    const activeBatches = batches.length > 0
      ? batches.filter((b) => !b.isRecalled && !b.isCancelled && Number(b.quantity ?? 0) > 0).length
      : Math.max(0, totalBatches - recalledBatches)
    const totalQtyKg = Math.round(batches.reduce((s, b) => s + Number(b.quantity ?? 0), 0) * 100) / 100

    const totalOrgs = Number(overview.totalOrganizations ?? orgsQuery.data?.totalCount ?? orgs.length)
    const activeOrgs = orgs.filter((o) => o.status === 'ACTIVE').length
    const orgByType = ['FARM', 'PROCESSOR', 'DISTRIBUTOR', 'RETAILER'].map((type) => ({
      type,
      ...ORG_TYPE_META[type],
      count: orgs.filter((o) => o.type === type).length,
    })).filter((x) => x.type !== 'RETAILER' || x.count > 0)

    const totalUsers = usersQuery.data?.totalCount ?? users.length
    const activeUsers = users.filter((u) => u.isActive).length

    const totalInsp = Number(overview.totalInspections ?? 0)
    const failedInsp = Number(overview.failedInspections ?? 0)
    const passedInsp = Math.max(0, totalInsp - failedInsp)
    const passRate = totalInsp > 0 ? Math.round((passedInsp / totalInsp) * 100) : 0
    const activeCerts = Number(overview.activeCertificates ?? 0)
    const pendingInsp = Number(pendingInspQuery.data?.totalCount ?? 0)
    const openRecalls = recalls.filter(isRecallOpen).length

    const batchPassed = batches.filter((b) => b.latestInspectionResult === 'PASS' && !b.isRecalled).length
    const batchFailed = batches.filter((b) => b.latestInspectionResult === 'FAIL' && !b.isRecalled).length
    const batchPending = batches.filter((b) => (!b.latestInspectionResult || b.latestInspectionResult === 'PENDING') && !b.isRecalled).length

    return {
      totalBatches,
      recalledBatches,
      activeBatches,
      totalQtyKg,
      totalOrgs,
      activeOrgs,
      orgByType,
      totalUsers,
      activeUsers,
      totalInsp,
      failedInsp,
      passedInsp,
      passRate,
      activeCerts,
      pendingInsp,
      openRecalls,
      batchStatusRows: [
        { key: 'pass', label: 'Đạt kiểm định', count: batchPassed, color: '#15803d', tag: 'green' },
        { key: 'pending', label: 'Chờ kiểm định', count: batchPending, color: '#d97706', tag: 'gold' },
        { key: 'fail', label: 'Không đạt', count: batchFailed, color: '#dc2626', tag: 'red' },
        { key: 'recall', label: 'Đang thu hồi', count: recalledBatches, color: '#991b1b', tag: 'volcano' },
      ],
    }
  }, [overview, orgs, orgsQuery.data, users, usersQuery.data, batches, batchesQuery.data, pendingInspQuery.data, recalls])

  const orgSubtitle = summary.orgByType
    .filter((t) => t.count > 0)
    .map((t) => `${t.count} ${t.type === 'FARM' ? 'nông trại' : t.type === 'PROCESSOR' ? 'sơ chế' : t.type === 'DISTRIBUTOR' ? 'NPP' : 'bán lẻ'}`)
    .join(' · ') || `${summary.activeOrgs} đang hoạt động`

  const recentBatchColumns = [
    {
      title: 'Mã lô / Sản phẩm',
      render: (_, row) => (
        <div>
          <Link to={`/batches/${row.batchId}`} style={{ fontWeight: 600 }}>{row.batchCode}</Link>
          <div style={{ fontSize: 12, color: '#6b7280' }}>{row.productName || '—'}</div>
        </div>
      ),
    },
    {
      title: 'Đơn vị đang giữ',
      dataIndex: 'currentOrganizationName',
      render: (v) => <span style={{ fontSize: 13 }}>{v || '—'}</span>,
    },
    {
      title: 'Số lượng',
      align: 'right',
      render: (_, row) => `${fmtNum(row.quantity)} ${row.productUnit || 'kg'}`,
    },
    {
      title: 'Trạng thái',
      width: 125,
      render: (_, row) => {
        if (row.isRecalled) return <Tag color="red" style={{ marginInlineEnd: 0 }}>Thu hồi</Tag>
        if (row.isCancelled) return <Tag color="default" style={{ marginInlineEnd: 0 }}>Đã hủy</Tag>
        if (row.latestInspectionResult === 'PASS') return <Tag color="green" style={{ marginInlineEnd: 0 }}>Đạt kiểm định</Tag>
        if (row.latestInspectionResult === 'FAIL') return <Tag color="volcano" style={{ marginInlineEnd: 0 }}>Không đạt</Tag>
        return <Tag color="gold" style={{ marginInlineEnd: 0 }}>Chờ kiểm định</Tag>
      },
    },
  ]

  const recentOrgColumns = [
    {
      title: 'Tổ chức',
      dataIndex: 'name',
      render: (name) => <span style={{ fontWeight: 500 }}>{name}</span>,
    },
    {
      title: 'Loại hình',
      dataIndex: 'type',
      width: 125,
      render: (type) => {
        const meta = ORG_TYPE_META[type]
        return <Tag color={meta?.tag ?? 'default'} style={{ marginInlineEnd: 0 }}>{meta?.label ?? type}</Tag>
      },
    },
    {
      title: 'Trạng thái',
      dataIndex: 'status',
      width: 105,
      render: (status) => {
        const meta = ORG_STATUS_TAG[status] ?? { label: status, color: 'default' }
        return <Tag color={meta.color} style={{ marginInlineEnd: 0 }}>{meta.label}</Tag>
      },
    },
  ]

  const firstError = overviewQuery.error || distQuery.error || timingQuery.error

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      {/* Alert strip khi có thu hồi hoặc lô chờ kiểm định */}
      {summary.openRecalls > 0 && (
        <Alert
          type="error"
          showIcon
          message={`Cảnh báo: Hiện có ${summary.openRecalls} lệnh thu hồi đang mở trên hệ thống`}
          action={<Link to="/recalls"><Button size="small" danger>Xử lý ngay</Button></Link>}
          style={{ borderRadius: 10 }}
        />
      )}
      {firstError && <Alert type="error" showIcon message={parseError(firstError).messages.join(' | ')} />}

      {/* 4 KPI Cards */}
      <Row gutter={[14, 14]}>
        <Col xs={12} xl={6}>
          <KpiCard
            title="Tổng lô hàng"
            value={fmtNum(summary.totalBatches, 0)}
            suffix="lô"
            subtitle={`${summary.activeBatches} đang lưu thông · ${fmtNum(summary.totalQtyKg)} kg`}
            icon={<InboxOutlined />}
            iconBg="#dcfce7"
            iconColor="#15803d"
            valueColor="#14532d"
            to="/batches"
            loading={overviewQuery.isLoading}
          />
        </Col>
        <Col xs={12} xl={6}>
          <KpiCard
            title="Tổ chức tham gia"
            value={fmtNum(summary.totalOrgs, 0)}
            suffix="đơn vị"
            subtitle={orgSubtitle}
            icon={<BankOutlined />}
            iconBg="#dbeafe"
            iconColor="#1d4ed8"
            valueColor="#1e3a8a"
            to="/organizations"
            loading={overviewQuery.isLoading || orgsQuery.isLoading}
          />
        </Col>
        <Col xs={12} xl={6}>
          <KpiCard
            title="Người dùng hệ thống"
            value={fmtNum(summary.totalUsers, 0)}
            suffix="tài khoản"
            subtitle={`${summary.activeUsers} tài khoản đang hoạt động`}
            icon={<TeamOutlined />}
            iconBg="#fef3c7"
            iconColor="#b45309"
            valueColor="#92400e"
            to="/users"
            loading={usersQuery.isLoading}
          />
        </Col>
        <Col xs={12} xl={6}>
          <KpiCard
            title="Tỷ lệ đạt kiểm định"
            value={summary.totalInsp > 0 ? `${summary.passRate}%` : '—'}
            subtitle={`${summary.passedInsp}/${summary.totalInsp} đạt · ${summary.activeCerts} chứng nhận hiệu lực`}
            icon={<SafetyCertificateOutlined />}
            iconBg={summary.recalledBatches > 0 ? '#fee2e2' : '#f3e8ff'}
            iconColor={summary.recalledBatches > 0 ? '#dc2626' : '#7e22ce'}
            valueColor={summary.recalledBatches > 0 ? '#b91c1c' : '#581c87'}
            to="/inspections"
            loading={overviewQuery.isLoading}
          />
        </Col>
      </Row>

      {/* Row 2: Main Charts */}
      <Row gutter={[14, 14]}>
        <Col xs={24} lg={12}>
          <SectionCard
            title="Phân bổ lô hàng theo tổ chức"
            extra={
              <Segmented
                size="small"
                value={distMode}
                onChange={setDistMode}
                options={[
                  { label: 'Số lô', value: 'count' },
                  { label: 'Sản lượng (kg)', value: 'quantity' },
                ]}
              />
            }
            loading={distQuery.isLoading}
            error={distQuery.error}
          >
            {orgDistribution.length === 0 ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có dữ liệu phân bổ lô hàng" />
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
                <div style={{ width: '100%', maxWidth: 250, height: 240, position: 'relative', margin: '0 auto' }}>
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={orgDistribution}
                        dataKey="value"
                        nameKey="name"
                        innerRadius={64}
                        outerRadius={96}
                        paddingAngle={2}
                        strokeWidth={2}
                        stroke="#ffffff"
                      >
                        {orgDistribution.map((entry) => (
                          <Cell key={entry.name} fill={entry.color} />
                        ))}
                      </Pie>
                      <Tooltip content={<OrgDistTooltip mode={distMode} />} />
                    </PieChart>
                  </ResponsiveContainer>
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      pointerEvents: 'none',
                    }}
                  >
                    <span style={{ fontSize: 22, fontWeight: 700, color: '#111827', lineHeight: 1.1 }}>
                      {distTotalDisplay.value}
                    </span>
                    <span style={{ fontSize: 12, color: '#6b7280', marginTop: 2 }}>{distTotalDisplay.unit}</span>
                  </div>
                </div>

                <div style={{ flex: 1, minWidth: 200, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  {orgDistribution.map((item) => (
                    <div
                      key={item.name}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 8,
                        padding: '8px 10px',
                        borderRadius: 8,
                        background: '#f9fafb',
                        border: '1px solid #f3f4f6',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                        <span
                          style={{
                            width: 10,
                            height: 10,
                            borderRadius: '50%',
                            background: item.color,
                            flexShrink: 0,
                          }}
                        />
                        <span
                          style={{
                            fontSize: 13,
                            fontWeight: 500,
                            color: '#1f2937',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                          }}
                          title={item.name}
                        >
                          {item.name}
                        </span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                        <span style={{ fontSize: 13, fontWeight: 600, color: '#111827' }}>
                          {distMode === 'count' ? `${item.batchCount} lô` : `${fmtNum(item.totalQuantity)} kg`}
                        </span>
                        <Tag style={{ marginInlineEnd: 0, fontSize: 11 }}>{item.percent}%</Tag>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </SectionCard>
        </Col>

        <Col xs={24} lg={12}>
          <SectionCard
            title="Thời gian xử lý trung bình giữa các công đoạn"
            extra={<Tag icon={<ClockCircleOutlined />} color="green" style={{ marginInlineEnd: 0 }}>Đơn vị: giờ</Tag>}
            loading={timingQuery.isLoading}
            error={timingQuery.error}
          >
            {timingData.length === 0 ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có đủ dữ liệu chuyển tiếp sự kiện" />
            ) : (
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={timingData} layout="vertical" margin={{ top: 4, right: 24, left: 8, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f3f4f6" />
                  <XAxis type="number" tick={{ fontSize: 12, fill: '#6b7280' }} />
                  <YAxis
                    type="category"
                    dataKey="name"
                    width={165}
                    tick={{ fontSize: 12, fill: '#374151' }}
                  />
                  <Tooltip content={<TimingTooltip />} cursor={{ fill: '#f0fdf4' }} />
                  <Bar dataKey="hours" name="Trung bình (giờ)" radius={[0, 6, 6, 0]} barSize={20}>
                    {timingData.map((_, i) => (
                      <Cell key={i} fill={i === 0 ? '#15803d' : '#22c55e'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </SectionCard>
        </Col>
      </Row>

      {/* Row 3: Org Breakdown + Batch Health + Product Volume */}
      <Row gutter={[14, 14]}>
        <Col xs={24} lg={10}>
          <SectionCard
            title="Cơ cấu tổ chức & tình trạng lô hàng"
            extra={
              summary.pendingInsp > 0 && (
                <Link to="/inspections">
                  <Tag color="gold" style={{ marginInlineEnd: 0, cursor: 'pointer' }}>
                    {summary.pendingInsp} lô chờ kiểm định
                  </Tag>
                </Link>
              )
            }
            loading={orgsQuery.isLoading || batchesQuery.isLoading}
          >
            <div style={{ marginBottom: 18 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: '#6b7280', textTransform: 'uppercase', marginBottom: 10 }}>
                Theo loại hình tổ chức
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {summary.orgByType.map((t) => {
                  const pct = summary.totalOrgs > 0 ? Math.round((t.count / summary.totalOrgs) * 100) : 0
                  return (
                    <div key={t.type}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 13, marginBottom: 2 }}>
                        <span style={{ color: '#374151', fontWeight: 500 }}>{t.label}</span>
                        <span style={{ color: '#111827', fontWeight: 600 }}>{t.count} <span style={{ color: '#9ca3af', fontWeight: 400 }}>({pct}%)</span></span>
                      </div>
                      <Progress percent={pct} showInfo={false} strokeColor={t.color} trailColor="#f3f4f6" size="small" />
                    </div>
                  )
                })}
              </div>
            </div>

            <div style={{ borderTop: '1px solid #f3f4f6', paddingTop: 14 }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: '#6b7280', textTransform: 'uppercase', marginBottom: 10 }}>
                Trạng thái chất lượng lô hàng
              </div>
              <Row gutter={[10, 10]}>
                {summary.batchStatusRows.map((row) => (
                  <Col xs={12} key={row.key}>
                    <div
                      style={{
                        border: '1px solid #f3f4f6',
                        background: '#f9fafb',
                        borderRadius: 10,
                        padding: '10px 12px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <span style={{ fontSize: 12, color: '#4b5563' }}>{row.label}</span>
                      <span style={{ fontSize: 16, fontWeight: 700, color: row.color }}>{row.count}</span>
                    </div>
                  </Col>
                ))}
              </Row>
            </div>
          </SectionCard>
        </Col>

        <Col xs={24} lg={14}>
          <SectionCard
            title="Sản lượng lô hàng theo sản phẩm (kg)"
            extra={
              <Space size={4} style={{ fontSize: 12, color: '#15803d' }}>
                <CheckCircleOutlined />
                <span>Tổng {fmtNum(summary.totalQtyKg)} kg</span>
              </Space>
            }
            loading={distQuery.isLoading}
            error={distQuery.error}
          >
            {productDistribution.length === 0 ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có dữ liệu sản lượng theo sản phẩm" />
            ) : (
              <ResponsiveContainer width="100%" height={260}>
                <BarChart data={productDistribution} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f3f4f6" />
                  <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#374151' }} />
                  <YAxis tick={{ fontSize: 12, fill: '#6b7280' }} />
                  <Tooltip
                    cursor={{ fill: '#f0fdf4' }}
                    formatter={(value, _name, item) => [
                      `${fmtNum(value)} kg (${item?.payload?.batches ?? 0} lô)`,
                      'Sản lượng',
                    ]}
                  />
                  <Bar dataKey="quantity" name="Sản lượng (kg)" radius={[6, 6, 0, 0]} maxBarSize={56}>
                    {productDistribution.map((_, i) => (
                      <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            )}
          </SectionCard>
        </Col>
      </Row>

      {/* Row 4: Recent Data Tables */}
      <Row gutter={[14, 14]}>
        <Col xs={24} lg={14}>
          <SectionCard
            title="Lô hàng mới cập nhật"
            extra={
              <Link to="/batches" style={{ fontSize: 13 }}>
                Xem tất cả <ArrowRightOutlined style={{ fontSize: 11 }} />
              </Link>
            }
            loading={batchesQuery.isLoading}
            bodyStyle={{ padding: '0 8px 8px' }}
          >
            <Table
              rowKey="batchId"
              size="small"
              columns={recentBatchColumns}
              dataSource={batches.slice(0, 6)}
              pagination={false}
              scroll={{ x: 520 }}
              locale={{ emptyText: 'Chưa có lô hàng nào' }}
            />
          </SectionCard>
        </Col>

        <Col xs={24} lg={10}>
          <SectionCard
            title="Tổ chức mới tạo"
            extra={
              <Link to="/organizations" style={{ fontSize: 13 }}>
                Xem tất cả <ArrowRightOutlined style={{ fontSize: 11 }} />
              </Link>
            }
            loading={orgsQuery.isLoading}
            bodyStyle={{ padding: '0 8px 8px' }}
          >
            <Table
              rowKey="organizationId"
              size="small"
              columns={recentOrgColumns}
              dataSource={orgs.slice(0, 6)}
              pagination={false}
              scroll={{ x: 380 }}
              locale={{ emptyText: 'Chưa có tổ chức nào' }}
            />
          </SectionCard>
        </Col>
      </Row>
    </Space>
  )
}
