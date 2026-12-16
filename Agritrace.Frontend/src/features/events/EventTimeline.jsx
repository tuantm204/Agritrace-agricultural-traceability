import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, App as AntApp, Button, DatePicker, Divider, Empty, Form, Image, Input, Modal, Select, Space, Spin, Tag, Timeline, Typography } from 'antd'
import dayjs from 'dayjs'
import { useSelector } from 'react-redux'
import { Link } from 'react-router-dom'
import { eventsApi } from './api'
import { seasonsApi } from '../seasons/api'
import { ACTIVITY_TYPES, activityLabel, fmtDate } from '../seasons/constants'
import { formatInspectionCode } from '../inspections/api'
import PermissionGate from '../../components/PermissionGate'
import { allowedEventTypes, can } from '../../config/permissions'
import { parseError } from '../../utils/errorHandler'

const EVENT_META = {
  HARVEST: { label: 'Thu hoạch', color: 'green' },
  PROCESS: { label: 'Sơ chế / Chế biến', color: 'blue' },
  PACKAGE: { label: 'Đóng gói', color: 'cyan' },
  TRANSPORT: { label: 'Vận chuyển', color: 'orange' },
  INSPECT: { label: 'Kiểm định', color: 'purple' },
  RECEIVE: { label: 'Tiếp nhận', color: 'geekblue' },
  SPLIT: { label: 'Tách lô', color: 'magenta' },
  MERGE: { label: 'Gộp lô', color: 'magenta' },
  RECALL: { label: 'Thu hồi', color: 'red' },
}

const ACTION_EVENT_META = {
  REINSPECTION_REQUESTED: { label: 'Nông trại · Yêu cầu kiểm định lại', color: 'gold' },
  BATCH_CANCELLED: { label: 'Nông trại · Hủy lô', color: 'red' },
}

function resolveEventMeta(e) {
  if (e?.eventData) {
    try {
      const parsed = JSON.parse(e.eventData)
      if (parsed?.action && ACTION_EVENT_META[parsed.action]) return ACTION_EVENT_META[parsed.action]
    } catch { /* ignore */ }
  }
  return EVENT_META[e?.eventType] ?? { label: e?.eventType, color: 'default' }
}

const FIELD_LABELS = {
  action: 'Trạng thái',
  requestedBy: 'Người gửi yêu cầu',
  cancelledBy: 'Người hủy lô',
  cancelledQuantity: 'Số lượng hủy',
  inspectionId: 'Phiếu kiểm định',
  result: 'Kết quả',
  fromOrganizationName: 'Từ tổ chức',
  toOrganizationName: 'Đến tổ chức',
  note: 'Ghi chú',
  notes: 'Ghi chú',
  reason: 'Lý do',
  severity: 'Mức độ',
  sourceBatchCode: 'Lan truyền từ lô',
  temperature: 'Nhiệt độ',
  humidity: 'Độ ẩm',
  vehicle: 'Phương tiện',
  method: 'Phương thức',
  quantity: 'Số lượng',
  unit: 'Đơn vị',
  seasonCode: 'Mã mùa vụ',
  seasonName: 'Mùa vụ',
  plotName: 'Lô đất',
  qualityGrade: 'Hạng chất lượng',
  childBatchCount: 'Số lô con',
}

const HIDDEN_KEYS = new Set(['fromOrganizationId', 'toOrganizationId', 'sourceBatchIds'])

const VALUE_LABELS = {
  PASS: 'Đạt',
  FAIL: 'Không đạt',
  PENDING: 'Chờ kết quả',
  TRANSFER_REQUEST: 'Yêu cầu chuyển giao (chờ nhận)',
  TRANSFER_ACCEPTED: 'Đã xác nhận nhận hàng',
  TRANSFER_REJECTED: 'Hoàn trả lô hàng',
  REINSPECTION_REQUESTED: 'Yêu cầu kiểm định lại sau khắc phục',
  BATCH_CANCELLED: 'Đã hủy / tiêu hủy lô hàng',
  RECALL_CREATED: 'Kích hoạt lệnh thu hồi',
  RECALL_RESOLVED: 'Đã giải quyết lệnh thu hồi',
  LOW: 'Thấp',
  MEDIUM: 'Trung bình',
  HIGH: 'Cao',
  CRITICAL: 'Khẩn cấp',
  GRADE_1: 'Loại 1',
  GRADE_2: 'Loại 2',
  EXPORT: 'Xuất khẩu',
}

const fmtDateTime = (d) => (d ? dayjs(d).format('DD/MM/YYYY HH:mm') : '')
const shortHash = (h) => (h ? `${h.slice(0, 10)}…${h.slice(-6)}` : '—')

function ErrorAlert({ error }) {
  if (!error) return null
  return <Alert className="mb-3" type="error" showIcon message={parseError(error).messages.join(' | ')} />
}

function EventDataView({ raw, createdAt }) {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      const entries = Object.entries(parsed).filter(([k, v]) => !HIDDEN_KEYS.has(k) && v !== null && v !== undefined && v !== '')
      if (entries.length > 0) {
        return (
          <div className="bg-gray-50 border border-gray-100 rounded px-3 py-2 my-1.5 text-xs">
            <Space wrap size={[12, 4]}>
              {entries.map(([k, v]) => {
                const label = FIELD_LABELS[k] ?? k
                const display =
                  k === 'inspectionId'
                    ? formatInspectionCode(v, createdAt)
                    : typeof v === 'string' && VALUE_LABELS[v]
                      ? VALUE_LABELS[v]
                      : typeof v === 'object'
                        ? JSON.stringify(v)
                        : String(v)
                return (
                  <span key={k}>
                    <Typography.Text type="secondary">{label}: </Typography.Text>
                    <Typography.Text strong>{display}</Typography.Text>
                  </span>
                )
              })}
            </Space>
          </div>
        )
      }
    }
  } catch {
    // Fallback to raw text below
  }
  return <pre className="text-xs bg-gray-50 p-2 rounded overflow-auto my-1.5">{raw}</pre>
}

function normalizeEventData(input) {
  const trimmed = input?.trim()
  if (!trimmed) return undefined
  try {
    JSON.parse(trimmed)
    return trimmed
  } catch {
    return JSON.stringify({ note: trimmed })
  }
}

export default function EventTimeline({ batchId, seasonId, seasonCode }) {
  const qc = useQueryClient()
  const { message } = AntApp.useApp()
  const user = useSelector((s) => s.auth.user)
  const [open, setOpen] = useState(false)
  const [form] = Form.useForm()
  const typeOptions = allowedEventTypes(user).map((v) => ({
    value: v,
    label: EVENT_META[v]?.label ?? v,
  }))
  // INSPECT được ghi qua endpoint kiểm định, không qua quyền events.create.
  const canCreate = can(user?.role, 'events.create') && typeOptions.length > 0

  const query = useQuery({ queryKey: ['events', batchId], queryFn: () => eventsApi.list(batchId, { page: 1, pageSize: 100 }) })
  const seasonLogsQuery = useQuery({
    queryKey: ['season-logs', String(seasonId)],
    queryFn: () => seasonsApi.listLogs(seasonId),
    enabled: Boolean(seasonId),
    retry: false,
  })
  const seasonLogs = [...(seasonLogsQuery.data ?? [])].sort((a, b) => {
    const timeDiff = new Date(b.activityDate ?? 0).getTime() - new Date(a.activityDate ?? 0).getTime()
    return timeDiff !== 0 ? timeDiff : (b.logId ?? 0) - (a.logId ?? 0)
  })

  const createMutation = useMutation({
    mutationFn: (v) => {
      const payload = {
        eventType: v.eventType,
        organizationId: user?.organizationId,
        location: v.location?.trim() || undefined,
        eventData: normalizeEventData(v.eventData),
        eventTime: v.eventTime ? v.eventTime.toISOString() : undefined,
      }
      return eventsApi.create(batchId, payload)
    },
    onSuccess: () => {
      message.success('Đã ghi nhận sự kiện chuỗi cung ứng thành công.')
      setOpen(false)
      qc.invalidateQueries({ queryKey: ['events', batchId] })
    },
  })
  const verifyMutation = useMutation({ mutationFn: () => eventsApi.verifyIntegrity(batchId) })

  const items = [...(query.data?.items ?? [])].sort((a, b) => {
    const timeDiff = new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime()
    return timeDiff !== 0 ? timeDiff : (b.eventId ?? 0) - (a.eventId ?? 0)
  })
  const inheritedItems = [...(query.data?.inheritedItems ?? [])].sort((a, b) => {
    const timeDiff = new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime()
    return timeDiff !== 0 ? timeDiff : (b.eventId ?? 0) - (a.eventId ?? 0)
  })
  const verified = verifyMutation.data

  const renderEventTimelineItem = (e, { inherited = false } = {}) => {
    const meta = resolveEventMeta(e)
    return {
      key: `${inherited ? 'inh-' : ''}${e.eventId}`,
      color: meta.color === 'default' ? 'gray' : meta.color,
      children: (
        <div>
          <Space wrap size="small">
            <Tag color={meta.color}>{meta.label}</Tag>
            {inherited && e.sourceBatchCode && (
              <Link to={`/batches/${e.batchId}`}>
                <Tag color="default" style={{ cursor: 'pointer' }}>
                  Từ lô nguồn {e.sourceBatchCode}
                </Tag>
              </Link>
            )}
            <Typography.Text strong>{e.organizationName}</Typography.Text>
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>{fmtDateTime(e.createdAt)}</Typography.Text>
          </Space>
          <div className="text-sm text-gray-700 mt-0.5">
            {e.userName}
            {e.location ? ` · ${e.location}` : ''}
          </div>
          <EventDataView raw={e.eventData} createdAt={e.createdAt} />
          <div className="text-xs text-gray-400">
            Mã băm: {shortHash(e.previousHash)} → {shortHash(e.currentHash)}
          </div>
        </div>
      ),
    }
  }

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Space style={{ justifyContent: 'space-between', width: '100%' }} wrap>
        <Space wrap size="small">
          {query.data && (
            <Tag color={query.data.hashChainValid === false ? 'red' : 'green'}>
              {query.data.hashChainValid === false ? 'Hash chain lỗi' : 'Hash chain hợp lệ'}
            </Tag>
          )}
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {items.length} sự kiện của lô
            {inheritedItems.length > 0 ? ` · ${inheritedItems.length} sự kiện kế thừa từ lô nguồn` : ''}
          </Typography.Text>
        </Space>
        <Space wrap size="small">
          <PermissionGate permission="events.verify">
            <Button size="small" loading={verifyMutation.isPending} onClick={() => verifyMutation.mutate()}>
              Xác minh toàn vẹn
            </Button>
          </PermissionGate>
          {canCreate && (
            <Button
              size="small"
              type="primary"
              onClick={() => {
                createMutation.reset()
                form.resetFields()
                if (typeOptions.length === 1) form.setFieldValue('eventType', typeOptions[0].value)
                setOpen(true)
              }}
            >
              Ghi sự kiện
            </Button>
          )}
        </Space>
      </Space>

      {verified && (
        <Alert
          type={verified.isValid ? 'success' : 'error'}
          showIcon
          message={verified.isValid ? `Toàn vẹn: ${verified.totalEvents} sự kiện khớp hash.` : 'Chuỗi hash bị phá vỡ, dữ liệu có thể đã bị thay đổi.'}
        />
      )}
      <ErrorAlert error={query.error || verifyMutation.error} />

      {query.isLoading ? (
        <div className="text-center py-6"><Spin /></div>
      ) : items.length === 0 && inheritedItems.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có sự kiện chuỗi cung ứng nào" />
      ) : (
        <>
          {items.length === 0 ? (
            <Typography.Text type="secondary" style={{ fontSize: 13 }}>
              Chưa có sự kiện phát sinh trực tiếp trên lô này.
            </Typography.Text>
          ) : (
            <Timeline items={items.map((e) => renderEventTimelineItem(e))} />
          )}

          {inheritedItems.length > 0 && (
            <div>
              <Divider orientation="left" orientationMargin={0} style={{ margin: '8px 0 16px' }}>
                <Typography.Text strong style={{ fontSize: 13 }}>
                  Lịch sử kế thừa từ lô nguồn ({inheritedItems.length} sự kiện)
                </Typography.Text>
              </Divider>
              <Timeline items={inheritedItems.map((e) => renderEventTimelineItem(e, { inherited: true }))} />
            </div>
          )}
        </>
      )}

      {seasonLogs.length > 0 && (
        <div>
          <Divider orientation="left" orientationMargin={0} style={{ margin: '8px 0 16px' }}>
            <Space size={6}>
              <Typography.Text strong style={{ fontSize: 13 }}>
                Nhật ký canh tác mùa vụ ({seasonLogs.length} hoạt động)
              </Typography.Text>
              {seasonId && (
                <Link to={`/seasons/${seasonId}`} style={{ fontSize: 12 }}>
                  {seasonCode ?? `#${seasonId}`}
                </Link>
              )}
            </Space>
          </Divider>
          <Timeline
            items={seasonLogs.map((log) => ({
              key: `log-${log.logId}`,
              color: ACTIVITY_TYPES[log.activityType]?.color ?? 'gray',
              children: (
                <div>
                  <Space wrap size="small">
                    <Tag color={ACTIVITY_TYPES[log.activityType]?.color}>{activityLabel(log.activityType)}</Tag>
                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>{fmtDate(log.activityDate)}</Typography.Text>
                  </Space>
                  <Typography.Paragraph style={{ margin: '4px 0', whiteSpace: 'pre-line' }}>
                    {log.description}
                  </Typography.Paragraph>
                  {log.materialName && (
                    <div className="text-xs text-gray-600">
                      Vật tư: <strong>{log.materialName}</strong>
                      {log.materialQuantity != null && ` — ${Number(log.materialQuantity).toLocaleString('vi-VN')} ${log.materialUnit ?? ''}`}
                    </div>
                  )}
                  {log.preHarvestIntervalDays != null && (
                    <div className="text-xs text-orange-700">
                      Cách ly {log.preHarvestIntervalDays} ngày (thu hoạch từ {fmtDate(log.safeHarvestDate)})
                    </div>
                  )}
                  {log.imageUrl && <Image className="mt-2" src={log.imageUrl} width={120} style={{ borderRadius: 6 }} />}
                </div>
              ),
            }))}
          />
        </div>
      )}

      <Modal
        title="Ghi sự kiện mới"
        open={open}
        onCancel={() => setOpen(false)}
        onOk={() => form.submit()}
        okText="Lưu sự kiện"
        cancelText="Hủy"
        confirmLoading={createMutation.isPending}
        destroyOnHidden
      >
        <ErrorAlert error={createMutation.error} />
        <Form form={form} layout="vertical" onFinish={(v) => createMutation.mutate(v)}>
          <Form.Item name="eventType" label="Loại sự kiện" rules={[{ required: true, message: 'Vui lòng chọn loại sự kiện' }]}>
            <Select placeholder="Chọn loại sự kiện" options={typeOptions} />
          </Form.Item>
          <Form.Item name="location" label="Địa điểm">
            <Input placeholder="VD: Khu A6, Hợp tác xã Hà Đông" />
          </Form.Item>
          <Form.Item
            name="eventData"
            label="Ghi chú / Dữ liệu chi tiết"
            extra="Có thể nhập ghi chú thông thường hoặc JSON (VD: {&quot;temperature&quot;: 25})."
          >
            <Input.TextArea rows={3} placeholder="VD: Thu hoạch buổi sáng, phân loại sạch, đóng thùng bảo quản mát..." />
          </Form.Item>
          <Form.Item name="eventTime" label="Thời điểm thực tế">
            <DatePicker showTime format="DD/MM/YYYY HH:mm" placeholder="Chọn thời điểm (mặc định hiện tại)" style={{ width: '100%' }} />
          </Form.Item>
        </Form>
      </Modal>
    </Space>
  )
}
