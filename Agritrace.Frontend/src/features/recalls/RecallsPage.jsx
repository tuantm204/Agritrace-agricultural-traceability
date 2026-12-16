import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert, App as AntApp, Button, Card, Col, Descriptions, Drawer, Form, Input, Modal, Popconfirm, Row, Select, Space, Statistic, Table, Tag,
  Tooltip, Typography,
} from 'antd'
import dayjs from 'dayjs'
import { Link } from 'react-router-dom'
import { batchesApi } from '../batches/api'
import BatchSelect from '../batches/BatchSelect'
import { recallsApi } from './api'
import { parseError } from '../../utils/errorHandler'

const SEVERITY_META = {
  LOW: { label: 'Thấp', color: 'blue', desc: 'Lỗi nhỏ về nhãn mác, bao bì — chưa ảnh hưởng sức khỏe' },
  MEDIUM: { label: 'Trung bình', color: 'gold', desc: 'Chất lượng không đạt tiêu chuẩn — cần thu hồi có kiểm soát' },
  HIGH: { label: 'Cao', color: 'orange', desc: 'Nguy cơ ảnh hưởng sức khỏe — cần thu hồi khẩn trương' },
  CRITICAL: { label: 'Khẩn cấp', color: 'red', desc: 'Nguy hiểm nghiêm trọng đến ATTP — thu hồi ngay lập tức' },
}

const SEVERITY_OPTIONS = Object.entries(SEVERITY_META).map(([value, m]) => ({
  value,
  label: m.label,
  desc: m.desc,
  color: m.color,
}))

const STATUS_OPTIONS = [
  { value: 'OPEN', label: 'Đang thu hồi' },
  { value: 'RESOLVED', label: 'Đã giải quyết' },
]

const fmtDateTime = (d) => (d ? dayjs(d).format('DD/MM/YYYY HH:mm') : '—')
const isResolved = (r) => Boolean(r?.isResolved || r?.resolvedAt || r?.status === 'RESOLVED')

function ErrorAlert({ error }) {
  if (!error) return null
  return <Alert style={{ marginBottom: 12 }} type="error" showIcon message={parseError(error).messages.join(' | ')} />
}

export default function RecallsPage() {
  const { message } = AntApp.useApp()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const [detail, setDetail] = useState(null)
  const [search, setSearch] = useState('')
  const [severityFilter, setSeverityFilter] = useState(null)
  const [statusFilter, setStatusFilter] = useState(null)
  const [form] = Form.useForm()
  const selectedBatchId = Form.useWatch('batchId', form)

  const query = useQuery({ queryKey: ['recalls'], queryFn: recallsApi.list })
  const batchesQuery = useQuery({
    queryKey: ['batches', 'lookup-map'],
    queryFn: () => batchesApi.list({ page: 1, pageSize: 100 }),
    staleTime: 30_000,
  })

  const batchMap = useMemo(() => {
    const map = new Map()
    for (const b of batchesQuery.data?.items ?? []) map.set(b.batchId, b)
    return map
  }, [batchesQuery.data])

  const selectedBatch = selectedBatchId ? batchMap.get(selectedBatchId) : null
  const items = useMemo(() => query.data?.items ?? [], [query.data])

  const stats = useMemo(() => {
    const active = items.filter((r) => !isResolved(r))
    const urgent = active.filter((r) => r.severity === 'HIGH' || r.severity === 'CRITICAL')
    return {
      total: items.length,
      active: active.length,
      urgent: urgent.length,
      resolved: items.length - active.length,
    }
  }, [items])

  const filtered = useMemo(() => {
    const kw = search.trim().toLowerCase()
    return items.filter((r) => {
      if (severityFilter === 'URGENT') {
        if (r.severity !== 'HIGH' && r.severity !== 'CRITICAL') return false
      } else if (severityFilter && r.severity !== severityFilter) {
        return false
      }
      if (statusFilter === 'OPEN' && isResolved(r)) return false
      if (statusFilter === 'RESOLVED' && !isResolved(r)) return false
      if (kw) {
        const b = batchMap.get(r.batchId)
        const haystack = [
          b?.batchCode,
          b?.productName,
          b?.currentOrganizationName,
          String(r.batchId),
          r.reason,
          r.createdByName,
        ]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
        if (!haystack.includes(kw)) return false
      }
      return true
    })
  }, [items, search, severityFilter, statusFilter, batchMap])

  const createMutation = useMutation({
    mutationFn: (v) => recallsApi.create({ batchId: v.batchId, severity: v.severity, reason: v.reason.trim() }),
    onSuccess: () => {
      setOpen(false)
      message.success('Đã kích hoạt lệnh thu hồi.')
      qc.invalidateQueries({ queryKey: ['recalls'] })
      qc.invalidateQueries({ queryKey: ['notifications'] })
      qc.invalidateQueries({ queryKey: ['batches'] })
    },
  })

  const resolveMutation = useMutation({
    mutationFn: recallsApi.resolve,
    onSuccess: (updated) => {
      message.success('Đã đánh dấu hoàn tất thu hồi.')
      qc.invalidateQueries({ queryKey: ['recalls'] })
      qc.invalidateQueries({ queryKey: ['batches'] })
      if (detail && updated && detail.recallId === updated.recallId) setDetail({ ...detail, ...updated })
    },
  })

  const hasFilters = Boolean(search.trim() || severityFilter || statusFilter)
  const clearFilters = () => {
    setSearch('')
    setSeverityFilter(null)
    setStatusFilter(null)
  }

  const renderBatchCell = (batchId) => {
    const b = batchMap.get(batchId)
    return (
      <div>
        <Link to={`/batches/${batchId}`} style={{ fontWeight: 500 }}>
          {b?.batchCode ?? `Lô #${batchId}`}
        </Link>
        {(b?.productName || b?.currentOrganizationName) && (
          <div className="text-xs text-gray-500">
            {[b?.productName, b?.currentOrganizationName].filter(Boolean).join(' · ')}
          </div>
        )}
      </div>
    )
  }

  const columns = [
    {
      title: 'Lô hàng',
      dataIndex: 'batchId',
      width: 210,
      render: (id) => renderBatchCell(id),
    },
    {
      title: 'Mức độ',
      dataIndex: 'severity',
      width: 110,
      render: (s) => {
        const meta = SEVERITY_META[s]
        return <Tag color={meta?.color ?? 'default'}>{meta?.label ?? s}</Tag>
      },
    },
    {
      title: 'Lý do thu hồi',
      dataIndex: 'reason',
      ellipsis: { showTitle: false },
      render: (reason) => (
        <Tooltip placement="topLeft" title={reason}>
          <span>{reason}</span>
        </Tooltip>
      ),
    },
    {
      title: 'Người kích hoạt',
      dataIndex: 'createdByName',
      width: 140,
      render: (name, r) => name || `User #${r.createdBy}`,
    },
    {
      title: 'Thời gian tạo',
      dataIndex: 'createdAt',
      width: 135,
      render: fmtDateTime,
    },
    {
      title: 'Trạng thái',
      width: 145,
      render: (_, r) =>
        isResolved(r) ? (
          <div>
            <Tag color="green">Đã giải quyết</Tag>
            {r.resolvedAt && <div className="text-xs text-gray-500">{fmtDateTime(r.resolvedAt)}</div>}
          </div>
        ) : (
          <Tag color="red">Đang thu hồi</Tag>
        ),
    },
    {
      title: 'Thao tác',
      width: 235,
      fixed: 'right',
      render: (_, r) => (
        <Space size={6} wrap={false}>
          <Button size="small" onClick={() => setDetail(r)}>Chi tiết</Button>
          <Link to={`/analytics/traceback/${r.batchId}`}>
            <Button size="small">Truy vết</Button>
          </Link>
          {!isResolved(r) && (
            <Popconfirm
              title="Xác nhận hoàn tất thu hồi?"
              description="Chỉ đánh dấu đã giải quyết khi lô hàng và các lô liên quan đã được xử lý xong."
              okText="Xác nhận"
              cancelText="Hủy"
              onConfirm={() => resolveMutation.mutate(r.recallId)}
            >
              <Button
                size="small"
                type="primary"
                ghost
                loading={resolveMutation.isPending && resolveMutation.variables === r.recallId}
              >
                Giải quyết
              </Button>
            </Popconfirm>
          )}
        </Space>
      ),
    },
  ]

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Space style={{ justifyContent: 'space-between', width: '100%' }} wrap>
        <Typography.Title level={4} style={{ margin: 0 }}>Thu hồi sản phẩm</Typography.Title>
        <Button
          type="primary"
          danger
          onClick={() => {
            createMutation.reset()
            form.resetFields()
            setOpen(true)
          }}
        >
          Kích hoạt thu hồi
        </Button>
      </Space>

      <Row gutter={[12, 12]}>
        <Col xs={12} md={6}>
          <Card size="small" hoverable onClick={clearFilters}>
            <Statistic title="Tổng yêu cầu" value={stats.total} />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small" hoverable onClick={() => { setStatusFilter('OPEN'); setSeverityFilter(null) }}>
            <Statistic title="Đang thu hồi" value={stats.active} valueStyle={{ color: stats.active > 0 ? '#cf1322' : undefined }} />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small" hoverable onClick={() => { setStatusFilter('OPEN'); setSeverityFilter('URGENT') }}>
            <Statistic title="Mức Cao / Khẩn cấp" value={stats.urgent} valueStyle={{ color: stats.urgent > 0 ? '#d46b08' : undefined }} />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small" hoverable onClick={() => { setStatusFilter('RESOLVED'); setSeverityFilter(null) }}>
            <Statistic title="Đã giải quyết" value={stats.resolved} valueStyle={{ color: '#389e0d' }} />
          </Card>
        </Col>
      </Row>

      <Card size="small">
        <Space wrap>
          <Input.Search
            allowClear
            placeholder="Tìm theo mã lô, sản phẩm, tổ chức, lý do..."
            style={{ width: 320 }}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <Select
            allowClear
            placeholder="Trạng thái"
            style={{ width: 160 }}
            value={statusFilter}
            options={STATUS_OPTIONS}
            onChange={(v) => setStatusFilter(v ?? null)}
          />
          <Select
            allowClear
            placeholder="Mức độ"
            style={{ width: 170 }}
            value={severityFilter === 'URGENT' ? null : severityFilter}
            options={SEVERITY_OPTIONS.map(({ value, label }) => ({ value, label }))}
            onChange={(v) => setSeverityFilter(v ?? null)}
          />
          {hasFilters && (
            <Button type="link" size="small" onClick={clearFilters}>Xóa bộ lọc</Button>
          )}
        </Space>
      </Card>

      <Card size="small">
        <ErrorAlert error={query.error || resolveMutation.error} />
        <Table
          rowKey="recallId"
          size="small"
          loading={query.isLoading}
          dataSource={filtered}
          columns={columns}
          scroll={{ x: 'max-content' }}
          pagination={{ pageSize: 10, showSizeChanger: true, showTotal: (t) => `Tổng ${t} bản ghi` }}
          locale={{ emptyText: 'Không có yêu cầu thu hồi nào' }}
        />
      </Card>

      <Modal
        title="Kích hoạt thu hồi sản phẩm"
        open={open}
        onCancel={() => setOpen(false)}
        onOk={() => form.submit()}
        okText="Kích hoạt thu hồi"
        cancelText="Hủy"
        okButtonProps={{ danger: true }}
        confirmLoading={createMutation.isPending}
        width={560}
        destroyOnHidden
      >
        <Alert
          style={{ marginBottom: 16 }}
          type="warning"
          showIcon
          message="Hành động này sẽ gắn cảnh báo lên trang tra cứu QR công khai và gửi thông báo tới quản trị viên các tổ chức đang giữ lô hàng (bao gồm cả các lô tách/gộp liên quan)."
        />
        <ErrorAlert error={createMutation.error} />
        <Form form={form} layout="vertical" onFinish={(v) => createMutation.mutate(v)}>
          <Form.Item name="batchId" label="Lô hàng cần thu hồi" rules={[{ required: true, message: 'Vui lòng chọn lô hàng' }]}>
            <BatchSelect placeholder="Gõ mã lô để tìm..." />
          </Form.Item>
          {selectedBatch && (
            <Descriptions bordered size="small" column={1} style={{ marginBottom: 16 }}>
              <Descriptions.Item label="Sản phẩm">{selectedBatch.productName || '—'}</Descriptions.Item>
              <Descriptions.Item label="Đơn vị đang giữ">{selectedBatch.currentOrganizationName || '—'}</Descriptions.Item>
              <Descriptions.Item label="Số lượng">
                {Number(selectedBatch.quantity ?? 0).toLocaleString('vi-VN')} {selectedBatch.productUnit ?? 'kg'}
              </Descriptions.Item>
            </Descriptions>
          )}
          <Form.Item name="severity" label="Mức độ nghiêm trọng" rules={[{ required: true, message: 'Vui lòng chọn mức độ' }]}>
            <Select
              placeholder="Chọn mức độ"
              optionLabelProp="label"
              options={SEVERITY_OPTIONS.map((o) => ({
                value: o.value,
                label: o.label,
                renderItem: o,
              }))}
              optionRender={(option) => {
                const o = option.data.renderItem
                return (
                  <div>
                    <Tag color={o.color}>{o.label}</Tag>
                    <div className="text-xs text-gray-500 mt-0.5">{o.desc}</div>
                  </div>
                )
              }}
            />
          </Form.Item>
          <Form.Item
            name="reason"
            label="Lý do thu hồi"
            rules={[
              { required: true, whitespace: true, message: 'Vui lòng nhập lý do thu hồi' },
              { max: 500, message: 'Tối đa 500 ký tự' },
            ]}
          >
            <Input.TextArea
              rows={4}
              showCount
              maxLength={500}
              placeholder="VD: Phát hiện dư lượng thuốc BVTV vượt ngưỡng theo phiếu kiểm định #..., yêu cầu ngừng lưu thông và thu hồi ngay."
            />
          </Form.Item>
        </Form>
      </Modal>

      <Drawer
        title={detail ? `Chi tiết thu hồi #${detail.recallId}` : 'Chi tiết thu hồi'}
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        width={480}
        extra={
          detail && !isResolved(detail) && (
            <Popconfirm
              title="Xác nhận hoàn tất thu hồi?"
              okText="Xác nhận"
              cancelText="Hủy"
              onConfirm={() => resolveMutation.mutate(detail.recallId)}
            >
              <Button type="primary" loading={resolveMutation.isPending}>Đánh dấu đã giải quyết</Button>
            </Popconfirm>
          )
        }
      >
        {detail && (
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <Descriptions bordered column={1} size="small">
              <Descriptions.Item label="Lô hàng">{renderBatchCell(detail.batchId)}</Descriptions.Item>
              <Descriptions.Item label="Mức độ">
                <Tag color={SEVERITY_META[detail.severity]?.color}>{SEVERITY_META[detail.severity]?.label ?? detail.severity}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Trạng thái">
                {isResolved(detail) ? <Tag color="green">Đã giải quyết</Tag> : <Tag color="red">Đang thu hồi</Tag>}
              </Descriptions.Item>
              <Descriptions.Item label="Người kích hoạt">{detail.createdByName || `User #${detail.createdBy}`}</Descriptions.Item>
              <Descriptions.Item label="Thời gian kích hoạt">{fmtDateTime(detail.createdAt)}</Descriptions.Item>
              <Descriptions.Item label="Thời gian giải quyết">{fmtDateTime(detail.resolvedAt)}</Descriptions.Item>
              <Descriptions.Item label="Lý do thu hồi">
                <Typography.Paragraph style={{ marginBottom: 0, whiteSpace: 'pre-wrap' }}>{detail.reason}</Typography.Paragraph>
              </Descriptions.Item>
            </Descriptions>
            <Space>
              <Link to={`/batches/${detail.batchId}`}>
                <Button>Xem chi tiết lô hàng</Button>
              </Link>
              <Link to={`/analytics/traceback/${detail.batchId}`}>
                <Button type="primary" ghost>Truy vết các lô liên quan</Button>
              </Link>
            </Space>
          </Space>
        )}
      </Drawer>
    </Space>
  )
}
