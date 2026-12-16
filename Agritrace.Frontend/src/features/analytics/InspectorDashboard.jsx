import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Card, Col, Empty, Row, Space, Spin, Statistic, Table, Tag, Typography } from 'antd'
import dayjs from 'dayjs'
import { useSelector } from 'react-redux'
import { Link } from 'react-router-dom'
import { Bar, BarChart, CartesianGrid, Cell, Legend, Pie, PieChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { certificatesApi, formatInspectionCode, inspectionsApi } from '../inspections/api'
import { recallsApi } from '../recalls/api'
import { parseError } from '../../utils/errorHandler'

const RESULT_META = {
  PASS: { label: 'Đạt', color: 'green', hex: '#15803d' },
  FAIL: { label: 'Không đạt', color: 'red', hex: '#dc2626' },
  PENDING: { label: 'Chờ kết quả', color: 'gold', hex: '#d97706' },
}

const SEVERITY_META = {
  LOW: { label: 'Thấp', color: 'blue' },
  MEDIUM: { label: 'Trung bình', color: 'gold' },
  HIGH: { label: 'Cao', color: 'orange' },
  CRITICAL: { label: 'Khẩn cấp', color: 'red' },
}

const fmtDateTime = (d) => (d ? dayjs(d).format('DD/MM/YYYY HH:mm') : '—')
const isRecallOpen = (r) => !(r?.isResolved || r?.resolvedAt || r?.status === 'RESOLVED')
const CANONICAL_CERT_TYPE = {
  vietgap: 'VietGAP',
  globalgap: 'GlobalGAP',
  organic: 'Organic',
  iso: 'ISO',
}
const normalizeCertType = (raw) => {
  const trimmed = (raw || '').trim()
  if (!trimmed) return 'Khác'
  return CANONICAL_CERT_TYPE[trimmed.toLowerCase()] ?? trimmed
}

export default function InspectorDashboard() {
  const user = useSelector((s) => s.auth.user)

  const pendingQuery = useQuery({
    queryKey: ['inspector-dashboard', 'pending'],
    queryFn: () => inspectionsApi.pending({ page: 1, pageSize: 20 }),
  })
  const inspQuery = useQuery({
    queryKey: ['inspector-dashboard', 'inspections'],
    queryFn: () => inspectionsApi.search({ page: 1, pageSize: 100 }),
  })
  const certQuery = useQuery({
    queryKey: ['inspector-dashboard', 'certificates'],
    queryFn: () => certificatesApi.search({ page: 1, pageSize: 100 }),
  })
  const recallQuery = useQuery({
    queryKey: ['inspector-dashboard', 'recalls'],
    queryFn: recallsApi.list,
  })

  const pendingItems = useMemo(() => pendingQuery.data?.items ?? [], [pendingQuery.data])
  const inspections = useMemo(() => inspQuery.data?.items ?? [], [inspQuery.data])
  const certificates = useMemo(() => certQuery.data?.items ?? [], [certQuery.data])
  const recalls = useMemo(() => recallQuery.data?.items ?? [], [recallQuery.data])

  const metrics = useMemo(() => {
    const today = dayjs().startOf('day')
    const pendingTotal = pendingQuery.data?.totalCount ?? pendingItems.length
    const passCount = inspections.filter((i) => i.result === 'PASS').length
    const failCount = inspections.filter((i) => i.result === 'FAIL').length
    const waitCount = inspections.filter((i) => i.result === 'PENDING').length
    const decided = passCount + failCount
    const passRate = decided > 0 ? Math.round((passCount / decided) * 100) : 0

    const activeCerts = certificates.filter((c) => c.status === 'ACTIVE')
    const expiringSoon = activeCerts.filter((c) => {
      if (!c.expiresAt) return false
      const days = dayjs(c.expiresAt).startOf('day').diff(today, 'day')
      return days >= 0 && days <= 30
    })

    const openRecalls = recalls.filter(isRecallOpen)

    const resultChart = [
      { key: 'PASS', name: RESULT_META.PASS.label, value: passCount, color: RESULT_META.PASS.hex },
      { key: 'FAIL', name: RESULT_META.FAIL.label, value: failCount, color: RESULT_META.FAIL.hex },
      { key: 'PENDING', name: RESULT_META.PENDING.label, value: waitCount, color: RESULT_META.PENDING.hex },
    ].filter((d) => d.value > 0)

    const certByTypeMap = new Map()
    for (const c of certificates) {
      const label = normalizeCertType(c.certificateType)
      const normKey = label.toLowerCase()
      const existing = certByTypeMap.get(normKey)
      if (existing) existing.count += 1
      else certByTypeMap.set(normKey, { name: label, count: 1 })
    }
    const certByType = Array.from(certByTypeMap.values())
      .sort((a, b) => b.count - a.count)
      .slice(0, 6)

    return {
      pendingTotal,
      pendingList: pendingItems.slice(0, 6),
      recentInspections: inspections.slice(0, 6),
      totalInspections: inspQuery.data?.totalCount ?? inspections.length,
      passCount,
      decided,
      passRate,
      activeCertCount: activeCerts.length,
      expiringSoon,
      openRecalls,
      resultChart,
      certByType,
    }
  }, [pendingItems, pendingQuery.data, inspections, inspQuery.data, certificates, recalls])

  const firstError = pendingQuery.error || inspQuery.error || certQuery.error || recallQuery.error

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Card size="small">
        <Space style={{ justifyContent: 'space-between', width: '100%' }} wrap>
          <div>
            <Typography.Title level={4} style={{ margin: 0 }}>
              Xin chào, {user?.fullName || 'Kiểm định viên'}
            </Typography.Title>
            <Typography.Text type="secondary">
              Kiểm định viên chất lượng · Hôm nay {dayjs().format('DD/MM/YYYY')}
            </Typography.Text>
          </div>
          <Space wrap>
            <Link to="/inspections">
              <Button type="primary">Kiểm định &amp; Chứng nhận</Button>
            </Link>
            <Link to="/recalls">
              <Button danger>Quản lý thu hồi</Button>
            </Link>
            <Link to="/analytics/traceback">
              <Button>Truy vết ngược</Button>
            </Link>
          </Space>
        </Space>
      </Card>

      {firstError && <Alert type="error" showIcon message={parseError(firstError).messages.join(' | ')} />}

      <Row gutter={[12, 12]}>
        <Col xs={12} md={6}>
          <Link to="/inspections" style={{ display: 'block', height: '100%' }}>
            <Card size="small" hoverable style={{ height: '100%' }} loading={pendingQuery.isLoading}>
              <Statistic
                title="Lô chờ kiểm định"
                value={metrics.pendingTotal}
                valueStyle={{ color: metrics.pendingTotal > 0 ? '#d97706' : '#15803d' }}
              />
            </Card>
          </Link>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small" style={{ height: '100%' }} loading={inspQuery.isLoading}>
            <Statistic
              title="Tỷ lệ đạt kiểm định"
              value={metrics.passRate}
              suffix={<span className="text-xs text-gray-500">% ({metrics.passCount}/{metrics.decided})</span>}
              valueStyle={{ color: '#15803d' }}
            />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small" style={{ height: '100%' }} loading={certQuery.isLoading}>
            <Statistic
              title="Chứng nhận còn hiệu lực"
              value={metrics.activeCertCount}
              valueStyle={{ color: '#2563eb' }}
              suffix={
                metrics.expiringSoon.length > 0 ? (
                  <span className="text-xs text-orange-600">({metrics.expiringSoon.length} sắp hết hạn)</span>
                ) : undefined
              }
            />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Link to="/recalls" style={{ display: 'block', height: '100%' }}>
            <Card size="small" hoverable style={{ height: '100%' }} loading={recallQuery.isLoading}>
              <Statistic
                title="Thu hồi đang mở"
                value={metrics.openRecalls.length}
                valueStyle={{ color: metrics.openRecalls.length > 0 ? '#dc2626' : undefined }}
              />
            </Card>
          </Link>
        </Col>
      </Row>

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={10}>
          <Card size="small" style={{ height: '100%' }} title="Tỷ lệ kết quả kiểm định">
            {inspQuery.isLoading ? (
              <div className="text-center py-8"><Spin /></div>
            ) : metrics.resultChart.length === 0 ? (
              <Empty description="Chưa có phiếu kiểm định nào" />
            ) : (
              <ResponsiveContainer width="100%" height={250}>
                <PieChart>
                  <Pie
                    data={metrics.resultChart}
                    dataKey="value"
                    nameKey="name"
                    innerRadius={48}
                    outerRadius={80}
                    paddingAngle={3}
                    label
                  >
                    {metrics.resultChart.map((d) => (
                      <Cell key={d.key} fill={d.color} />
                    ))}
                  </Pie>
                  <Tooltip formatter={(v) => [`${v} phiếu`, 'Số lượng']} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            )}
          </Card>
        </Col>
        <Col xs={24} lg={14}>
          <Card size="small" style={{ height: '100%' }} title="Chứng nhận đã cấp theo loại">
            {certQuery.isLoading ? (
              <div className="text-center py-8"><Spin /></div>
            ) : metrics.certByType.length === 0 ? (
              <Empty description="Chưa có chứng nhận nào" />
            ) : (
              <ResponsiveContainer width="100%" height={250}>
                <BarChart data={metrics.certByType} margin={{ top: 12, right: 20, left: 4, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="name" />
                  <YAxis allowDecimals={false} />
                  <Tooltip formatter={(v) => [`${v} chứng nhận`, 'Số lượng']} />
                  <Bar dataKey="count" fill="#2563eb" name="Chứng nhận" barSize={48} radius={[6, 6, 0, 0]} />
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
            title={`Lô hàng chờ kiểm định (${metrics.pendingTotal})`}
            extra={<Link to="/inspections">Xem tất cả</Link>}
          >
            <Table
              rowKey="batchId"
              size="small"
              loading={pendingQuery.isLoading}
              dataSource={metrics.pendingList}
              pagination={false}
              scroll={{ x: 520 }}
              locale={{ emptyText: 'Không có lô hàng nào đang chờ kiểm định' }}
              columns={[
                {
                  title: 'Mã lô / Sản phẩm',
                  render: (_, b) => (
                    <div>
                      <Link to={`/batches/${b.batchId}`} style={{ fontWeight: 500 }}>{b.batchCode ?? `#${b.batchId}`}</Link>
                      <div className="text-xs text-gray-500">{b.productName || '—'}</div>
                    </div>
                  ),
                },
                { title: 'Đơn vị', dataIndex: 'currentOrganizationName', render: (v, b) => v || b.organizationName || '—' },
                { title: 'Ngày tạo', dataIndex: 'createdAt', width: 130, render: fmtDateTime },
                {
                  title: '',
                  width: 95,
                  render: () => (
                    <Link to="/inspections">
                      <Button size="small" type="primary" ghost>Kiểm định</Button>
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
            title="Phiếu kiểm định gần đây"
            extra={<Link to="/inspections">Xem tất cả</Link>}
          >
            <Table
              rowKey="inspectionId"
              size="small"
              loading={inspQuery.isLoading}
              dataSource={metrics.recentInspections}
              pagination={false}
              scroll={{ x: 460 }}
              locale={{ emptyText: 'Chưa có phiếu kiểm định nào' }}
              columns={[
                {
                  title: 'Phiếu / Lô hàng',
                  render: (_, i) => (
                    <div>
                      <div className="font-mono text-xs text-gray-500">{formatInspectionCode(i.inspectionId, i.createdAt)}</div>
                      <Link to={`/batches/${i.batchId}`} style={{ fontWeight: 500 }}>
                        {i.batchCode ?? `#${i.batchId}`}
                      </Link>
                    </div>
                  ),
                },
                {
                  title: 'Kết quả',
                  dataIndex: 'result',
                  width: 110,
                  render: (r) => <Tag color={RESULT_META[r]?.color}>{RESULT_META[r]?.label ?? r}</Tag>,
                },
                { title: 'Kiểm định viên', dataIndex: 'inspectorName' },
                { title: 'Ngày', dataIndex: 'createdAt', width: 130, render: fmtDateTime },
              ]}
            />
          </Card>
        </Col>
      </Row>

      {metrics.openRecalls.length > 0 && (
        <Card
          size="small"
          title={`Lệnh thu hồi đang mở (${metrics.openRecalls.length})`}
          extra={<Link to="/recalls">Quản lý thu hồi</Link>}
        >
          <Table
            rowKey="recallId"
            size="small"
            dataSource={metrics.openRecalls.slice(0, 5)}
            pagination={false}
            scroll={{ x: 640 }}
            columns={[
              {
                title: 'Lô hàng',
                dataIndex: 'batchId',
                width: 110,
                render: (id) => <Link to={`/batches/${id}`} style={{ fontWeight: 500 }}>Lô #{id}</Link>,
              },
              {
                title: 'Mức độ',
                dataIndex: 'severity',
                width: 110,
                render: (s) => <Tag color={SEVERITY_META[s]?.color}>{SEVERITY_META[s]?.label ?? s}</Tag>,
              },
              { title: 'Lý do', dataIndex: 'reason', ellipsis: true },
              { title: 'Thời gian tạo', dataIndex: 'createdAt', width: 140, render: fmtDateTime },
              {
                title: '',
                width: 100,
                render: (_, r) => (
                  <Link to={`/analytics/traceback/${r.batchId}`}>
                    <Button size="small">Truy vết</Button>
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
