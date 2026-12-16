import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Card, Divider, Empty, Input, Space, Spin, Tag, Typography } from 'antd'
import {
  BranchesOutlined,
  CheckCircleOutlined,
  EnvironmentOutlined,
  InboxOutlined,
  QrcodeOutlined,
  SafetyCertificateOutlined,
  SearchOutlined,
  SwapOutlined,
  TagOutlined,
  TruckOutlined,
  WarningOutlined,
} from '@ant-design/icons'
import dayjs from 'dayjs'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { batchesApi } from '../batches/api'
import { expiryStatus, fmtDateOnly, gradeInfo } from '../batches/qualityGrade'
import { formatInspectionCode } from '../inspections/api'
import { extractBatchId, publicTraceApi } from '../publicTrace/api'
import LineageGraph from '../publicTrace/LineageGraph'
import QrScannerModal from '../publicTrace/QrScannerModal'
import { parseError } from '../../utils/errorHandler'

const RECENT_KEY = 'agritrace_recent_traceback'

const EVENT_UI = {
  HARVEST: { label: 'Thu hoạch & Khởi tạo lô', icon: InboxOutlined, color: '#15803d', bg: '#dcfce7' },
  INSPECT: { label: 'Kiểm định chất lượng', icon: SafetyCertificateOutlined, color: '#7c3aed', bg: '#f3e8ff' },
  SPLIT: { label: 'Tách lô hàng (Split)', icon: BranchesOutlined, color: '#2563eb', bg: '#dbeafe' },
  MERGE: { label: 'Gộp lô hàng (Merge)', icon: BranchesOutlined, color: '#7c3aed', bg: '#f3e8ff' },
  PROCESS: { label: 'Sơ chế & Chế biến', icon: SwapOutlined, color: '#0284c7', bg: '#e0f2fe' },
  PACKAGE: { label: 'Đóng gói sản phẩm', icon: InboxOutlined, color: '#0891b2', bg: '#cffafe' },
  RECEIVE: { label: 'Tiếp nhận hàng', icon: CheckCircleOutlined, color: '#1d4ed8', bg: '#dbeafe' },
  TRANSPORT: { label: 'Vận chuyển & Chuyển giao', icon: TruckOutlined, color: '#d97706', bg: '#fef3c7' },
  RECALL: { label: 'Thu hồi sản phẩm', icon: WarningOutlined, color: '#dc2626', bg: '#fee2e2' },
}

const VALUE_LABELS = {
  PASS: 'Đạt chuẩn',
  FAIL: 'Không đạt',
  PENDING: 'Chờ kết quả',
  TRANSFER_REQUEST: 'Yêu cầu chuyển giao',
  TRANSFER_ACCEPTED: 'Đã nhận hàng',
  TRANSFER_REJECTED: 'Từ chối nhận hàng',
  REINSPECTION_REQUESTED: 'Yêu cầu kiểm định lại',
  BATCH_CANCELLED: 'Hủy lô hàng',
  RECALL_CREATED: 'Kích hoạt lệnh thu hồi',
  RECALL_RESOLVED: 'Đã giải quyết lệnh thu hồi',
}

function loadRecent() {
  try {
    const raw = localStorage.getItem(RECENT_KEY)
    const parsed = raw ? JSON.parse(raw) : []
    return Array.isArray(parsed) ? parsed.slice(0, 6) : []
  } catch {
    return []
  }
}

function saveRecent(item) {
  if (!item?.batchId) return loadRecent()
  const list = loadRecent().filter((x) => String(x.batchId) !== String(item.batchId))
  const next = [{ batchId: Number(item.batchId), batchCode: item.batchCode || `#${item.batchId}` }, ...list].slice(0, 6)
  try {
    localStorage.setItem(RECENT_KEY, JSON.stringify(next))
  } catch {
    // Bỏ qua lỗi bộ nhớ
  }
  return next
}

function summarizeEvent(e) {
  const parts = []
  if (e.organizationName) parts.push(e.organizationName)
  if (e.location) parts.push(e.location)
  if (e.eventData) {
    try {
      const obj = typeof e.eventData === 'string' ? JSON.parse(e.eventData) : e.eventData
      if (obj && typeof obj === 'object') {
        if (obj.action && VALUE_LABELS[obj.action]) parts.push(VALUE_LABELS[obj.action])
        if (obj.result && VALUE_LABELS[obj.result]) parts.push(VALUE_LABELS[obj.result])
        if (obj.inspectionId) parts.push(formatInspectionCode(obj.inspectionId, e.createdAt))
        if (obj.toOrganizationName) parts.push(`→ ${obj.toOrganizationName}`)
        if (obj.notes || obj.note || obj.reason) parts.push(String(obj.notes || obj.note || obj.reason))
      }
    } catch {
      // Bỏ qua JSON lỗi
    }
  }
  return parts.join(' · ')
}

export default function TracebackPage() {
  const { batchId } = useParams()
  const navigate = useNavigate()
  const [input, setInput] = useState('')
  const [searchError, setSearchError] = useState('')
  const [searching, setSearching] = useState(false)
  const [scanOpen, setScanOpen] = useState(false)
  const [recent, setRecent] = useState(loadRecent)

  const traceQuery = useQuery({
    queryKey: ['traceback-detail', batchId],
    queryFn: () => publicTraceApi.getTrace(batchId),
    enabled: !!batchId,
    retry: false,
  })

  const lineageQuery = useQuery({
    queryKey: ['traceback-lineage', batchId],
    queryFn: () => publicTraceApi.getLineage(batchId),
    enabled: !!batchId,
    retry: false,
  })

  const batchesLookupQuery = useQuery({
    queryKey: ['traceback-batches-lookup'],
    queryFn: () => batchesApi.list({ page: 1, pageSize: 100, excludeEmpty: false }),
    staleTime: 30_000,
  })

  const batch = traceQuery.data?.batch
  const events = useMemo(() => traceQuery.data?.events ?? [], [traceQuery.data])
  const inspections = useMemo(() => traceQuery.data?.inspections ?? [], [traceQuery.data])
  const recalls = useMemo(() => traceQuery.data?.recalls ?? [], [traceQuery.data])

  useEffect(() => {
    if (batch?.batchId) {
      setInput(batch.batchCode ?? String(batch.batchId))
      setRecent(saveRecent({ batchId: batch.batchId, batchCode: batch.batchCode }))
    }
  }, [batch?.batchId, batch?.batchCode])

  const metaMap = useMemo(() => {
    const map = new Map()
    for (const b of batchesLookupQuery.data?.items ?? []) {
      map.set(b.batchId, b)
    }
    if (batch?.batchId && !map.has(batch.batchId)) {
      map.set(batch.batchId, {
        batchId: batch.batchId,
        batchCode: batch.batchCode,
        productName: batch.productName,
        productUnit: batch.unit,
        currentOrganizationName: batch.currentOrganizationName,
        latestInspectionResult: inspections[0]?.result,
        isRecalled: recalls.some((r) => !r.isResolved && !r.resolvedAt && r.status !== 'RESOLVED'),
      })
    }
    return map
  }, [batchesLookupQuery.data, batch, inspections, recalls])

  const handleSearch = async () => {
    const raw = input.trim()
    if (!raw) {
      setSearchError('Vui lòng nhập ID hoặc mã lô hàng (VD: BTH-20261210-023 hoặc 36).')
      return
    }
    setSearchError('')
    const directId = extractBatchId(raw)
    if (directId) {
      navigate(`/analytics/traceback/${directId}`)
      return
    }

    setSearching(true)
    try {
      const res = await batchesApi.list({ batchCode: raw, page: 1, pageSize: 10, excludeEmpty: false })
      const items = res?.items ?? []
      const exact = items.find((b) => b.batchCode?.toLowerCase() === raw.toLowerCase()) ?? items[0]
      if (exact) {
        navigate(`/analytics/traceback/${exact.batchId}`)
      } else {
        setSearchError(`Không tìm thấy lô hàng nào khớp với "${raw}".`)
      }
    } catch (err) {
      setSearchError(parseError(err).messages.join(' | '))
    } finally {
      setSearching(false)
    }
  }

  const lineageNodes = lineageQuery.data?.nodes ?? []
  const lineageEdges = lineageQuery.data?.edges ?? []
  const displayNodes = lineageNodes.length > 0
    ? lineageNodes
    : batch
      ? [{ batchId: batch.batchId, batchCode: batch.batchCode, quantity: batch.quantity }]
      : []

  const sortedEvents = useMemo(
    () =>
      [...events].sort((a, b) => {
        const diff = new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime()
        return diff !== 0 ? diff : (b.eventId ?? 0) - (a.eventId ?? 0)
      }),
    [events],
  )

  const activeRecalls = recalls.filter((r) => !r.isResolved && !r.resolvedAt && r.status !== 'RESOLVED')
  const exp = batch?.expiryDate ? expiryStatus(batch.expiryDate) : null
  const grade = batch?.qualityGrade ? gradeInfo(batch.qualityGrade) : null
  const latestInsp = inspections[0]
  const loading = Boolean(batchId) && (traceQuery.isLoading || lineageQuery.isLoading)

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      {/* Tiêu đề trang */}
      <div>
        <Typography.Title level={4} style={{ margin: 0 }}>
          Truy vết ngược phả hệ lô hàng
        </Typography.Title>
        <Typography.Text type="secondary" style={{ fontSize: 13 }}>
          Tra cứu toàn bộ chuỗi nguồn gốc, phân tách/gộp lô và lịch sử kiểm định theo ID hoặc mã lô
        </Typography.Text>
      </div>

      {/* Thanh tìm kiếm + Quét QR + Lô vừa tra cứu */}
      <Card size="small" style={{ borderRadius: 12 }}>
        <div className="flex flex-wrap gap-2.5 items-center">
          <Input
            size="large"
            prefix={<SearchOutlined className="text-gray-400" />}
            placeholder="Nhập ID lô hàng hoặc mã lô, VD: BTH-20261210-023..."
            value={input}
            onChange={(e) => {
              setInput(e.target.value)
              if (searchError) setSearchError('')
            }}
            onPressEnter={handleSearch}
            allowClear
            style={{ flex: '1 1 300px', borderRadius: 10 }}
          />
          <Button
            size="large"
            icon={<QrcodeOutlined />}
            onClick={() => setScanOpen(true)}
            style={{ borderRadius: 10, fontWeight: 500 }}
          >
            Quét QR
          </Button>
          <Button
            size="large"
            type="primary"
            icon={<SearchOutlined />}
            loading={searching}
            onClick={handleSearch}
            style={{ borderRadius: 10, paddingInline: 22, fontWeight: 600 }}
          >
            Truy vết
          </Button>
        </div>

        {searchError && <Alert className="mt-3" type="warning" showIcon message={searchError} />}

        {recent.length > 0 && (
          <div className="mt-3 pt-2.5 border-t border-gray-100 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-gray-500 inline-flex items-center gap-1">
              <TagOutlined /> Lô vừa tra cứu:
            </span>
            {recent.map((item) => {
              const active = String(item.batchId) === String(batchId)
              return (
                <Tag
                  key={item.batchId}
                  color={active ? 'green' : 'default'}
                  style={{ cursor: 'pointer', marginInlineEnd: 0, fontFamily: 'monospace' }}
                  onClick={() => navigate(`/analytics/traceback/${item.batchId}`)}
                >
                  {item.batchCode}
                </Tag>
              )
            })}
          </div>
        )}
      </Card>

      {loading && (
        <Card size="small" style={{ borderRadius: 12 }}>
          <div className="py-12 text-center"><Spin size="large" /></div>
        </Card>
      )}

      {(traceQuery.error || lineageQuery.error) && (
        <Alert
          type="error"
          showIcon
          message={parseError(traceQuery.error || lineageQuery.error).messages.join(' | ')}
        />
      )}

      {!batchId && !loading && (
        <Card size="small" style={{ borderRadius: 12 }}>
          <Empty
            className="py-10"
            description={
              <div>
                <div className="font-semibold text-gray-700">Chưa chọn lô hàng để truy vết</div>
                <div className="text-xs text-gray-400 mt-1">
                  Nhập mã lô (VD: BTH-20261210-023), nhập ID hoặc bấm "Quét QR" để xem sơ đồ phả hệ và nhật ký truy vết.
                </div>
              </div>
            }
          />
        </Card>
      )}

      {batch && !loading && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Cột trái: Sơ đồ phả hệ tách/gộp lô */}
          <Card
            size="small"
            className="lg:col-span-7"
            style={{ borderRadius: 12 }}
            title={<span className="font-bold">Sơ đồ phả hệ tách/gộp lô</span>}
            extra={
              <Space wrap size={8} className="text-xs text-gray-500">
                <span className="inline-flex items-center gap-1">
                  <span className="inline-block w-2.5 h-2.5 rounded-full bg-blue-500" /> Lô gốc
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="inline-block w-2.5 h-2.5 rounded-sm bg-green-700" /> Lô hiện tại
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="inline-block w-2.5 h-2.5 rounded-sm bg-red-600" /> Đang thu hồi
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="inline-block w-2.5 h-2.5 rounded-sm bg-amber-500" /> Đã xử lý thu hồi
                </span>
              </Space>
            }
          >
            {lineageEdges.length === 0 && (
              <div className="text-xs text-gray-500 mb-2.5">
                Lô này hiện chưa có liên kết tách hoặc gộp với lô khác.
              </div>
            )}
            <LineageGraph
              nodes={displayNodes}
              edges={lineageEdges}
              currentBatchId={batch.batchId}
              metaMap={metaMap}
              onNodeClick={(id) => navigate(`/analytics/traceback/${id}`)}
            />
          </Card>

          {/* Cột phải: Chi tiết & Nhật ký truy vết */}
          <Card
            size="small"
            className="lg:col-span-5"
            style={{ borderRadius: 12 }}
            title={<span className="font-bold">Chi tiết &amp; Nhật ký truy vết</span>}
            extra={
              <Tag color="green" style={{ marginInlineEnd: 0, fontFamily: 'monospace', fontWeight: 600 }}>
                Mã lô: {batch.batchCode}
              </Tag>
            }
          >
            {activeRecalls.length > 0 && (
              <Alert
                type="error"
                showIcon
                className="mb-3"
                icon={<WarningOutlined />}
                message="Lô hàng đang có lệnh thu hồi"
                description={activeRecalls[0].reason}
              />
            )}

            {/* Thông tin tóm tắt 2 cột giống mẫu */}
            <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
              <div className="col-span-2">
                <span className="text-gray-500">Sản phẩm: </span>
                <strong className="text-gray-900">{batch.productName || '—'}</strong>
              </div>
              <div>
                <span className="text-gray-500">Phân loại: </span>
                <strong className="text-gray-900">{batch.productCategory || '—'}</strong>
              </div>
              <div>
                <span className="text-gray-500">Hạng chất lượng: </span>
                {grade ? <Tag color={grade.color} style={{ marginInlineEnd: 0 }}>{grade.label}</Tag> : <strong>—</strong>}
              </div>
              <div>
                <span className="text-gray-500">Số lượng: </span>
                <strong className="text-gray-900">
                  {Number(batch.quantity ?? 0).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} {batch.unit || 'kg'}
                </strong>
              </div>
              <div>
                <span className="text-gray-500">Hạn sử dụng: </span>
                <strong className={exp?.key === 'EXPIRED' ? 'text-red-600' : 'text-gray-900'}>
                  {batch.expiryDate ? `${fmtDateOnly(batch.expiryDate)}${exp ? ` (${exp.label})` : ''}` : '—'}
                </strong>
              </div>
              <div className="col-span-2">
                <span className="text-gray-500">Đơn vị đang giữ: </span>
                <strong className="text-gray-900">{batch.currentOrganizationName || '—'}</strong>
              </div>
              {latestInsp && (
                <div className="col-span-2">
                  <span className="text-gray-500">Kiểm định gần nhất: </span>
                  <Tag color={latestInsp.result === 'PASS' ? 'green' : latestInsp.result === 'FAIL' ? 'red' : 'gold'}>
                    {VALUE_LABELS[latestInsp.result] ?? latestInsp.result}
                  </Tag>
                  <span className="text-xs text-gray-500 font-mono">
                    {formatInspectionCode(latestInsp.inspectionId, latestInsp.createdAt)}
                  </span>
                </div>
              )}
            </div>

            <Divider style={{ margin: '14px 0' }} />

            {/* Danh sách nhật ký sự kiện */}
            {sortedEvents.length === 0 ? (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có sự kiện truy vết nào" />
            ) : (
              <div className="space-y-3 max-h-[300px] overflow-y-auto pr-1">
                {sortedEvents.map((e) => {
                  const ui = EVENT_UI[e.eventType] ?? {
                    label: e.eventType,
                    icon: EnvironmentOutlined,
                    color: '#475569',
                    bg: '#f1f5f9',
                  }
                  const Icon = ui.icon
                  const detailLine = summarizeEvent(e)
                  return (
                    <div key={e.eventId} className="flex items-start gap-3">
                      <div
                        className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5"
                        style={{ background: ui.bg, color: ui.color }}
                      >
                        <Icon style={{ fontSize: 15 }} />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-baseline justify-between gap-2">
                          <span className="font-semibold text-sm text-gray-900">{ui.label}</span>
                          <span className="text-xs text-gray-400 shrink-0">
                            {e.createdAt ? dayjs(e.createdAt).format('HH:mm DD/MM/YYYY') : ''}
                          </span>
                        </div>
                        {detailLine && (
                          <div className="text-xs text-gray-500 mt-0.5 leading-relaxed">{detailLine}</div>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}

            <Divider style={{ margin: '14px 0' }} />

            <Space wrap>
              <Link to={`/batches/${batch.batchId}`}>
                <Button size="small" type="primary" ghost>Xem chi tiết lô</Button>
              </Link>
              <Link to="/recalls">
                <Button size="small" danger>Quản lý thu hồi</Button>
              </Link>
            </Space>
          </Card>
        </div>
      )}

      <QrScannerModal
        open={scanOpen}
        onClose={() => setScanOpen(false)}
        onDetected={(id) => navigate(`/analytics/traceback/${id}`)}
      />
    </Space>
  )
}
