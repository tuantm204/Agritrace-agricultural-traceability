import { useQuery } from '@tanstack/react-query'
import { Alert, App as AntApp, Button, Empty, Image, Spin, Tag, Timeline, Typography } from 'antd'
import {
  AppstoreOutlined,
  BarcodeOutlined,
  BranchesOutlined,
  CalendarOutlined,
  CheckCircleFilled,
  ClockCircleOutlined,
  CloseCircleFilled,
  CopyOutlined,
  ExclamationCircleOutlined,
  FileProtectOutlined,
  SafetyCertificateOutlined,
  ShopOutlined,
  SwapOutlined,
  UserOutlined,
} from '@ant-design/icons'
import dayjs from 'dayjs'
import { Link, useParams } from 'react-router-dom'
import { publicTraceApi } from './api'
import { assetUrl } from '../../utils/assetUrl'
import { parseError } from '../../utils/errorHandler'
import { expiryStatus, fmtDateOnly, gradeInfo } from '../batches/qualityGrade'
import { formatInspectionCode } from '../inspections/api'

const EVENT_COLORS = {
  HARVEST: 'green',
  PROCESS: 'blue',
  PACKAGE: 'cyan',
  TRANSPORT: 'orange',
  INSPECT: 'purple',
  RECEIVE: 'geekblue',
  SPLIT: 'magenta',
  MERGE: 'magenta',
  RECALL: 'red',
}
const EVENT_LABELS = {
  HARVEST: 'Thu hoạch',
  PROCESS: 'Sơ chế',
  PACKAGE: 'Đóng gói',
  TRANSPORT: 'Vận chuyển',
  INSPECT: 'Kiểm định',
  RECEIVE: 'Tiếp nhận',
  SPLIT: 'Tách lô',
  MERGE: 'Gộp lô',
  RECALL: 'Thu hồi',
}
const FIELD_LABELS = {
  inspectionId: 'Phiếu kiểm định',
  result: 'Kết quả',
  notes: 'Ghi chú',
  note: 'Ghi chú',
  reason: 'Lý do',
  severity: 'Mức độ',
  sourceBatchCode: 'Lan truyền từ lô',
  seasonCode: 'Mùa vụ',
  seasonName: 'Tên mùa vụ',
  plotName: 'Lô trồng',
  quantity: 'Số lượng',
  unit: 'Đơn vị',
  qualityGrade: 'Hạng chất lượng',
  fromOrganizationName: 'Từ đơn vị',
  toOrganizationName: 'Đến đơn vị',
  action: 'Thao tác',
  childBatchCount: 'Số lô con',
}
const VALUE_LABELS = {
  PASS: 'Đạt chuẩn',
  FAIL: 'Không đạt',
  PENDING: 'Chờ kết quả',
  GRADE_1: 'Loại 1',
  GRADE_2: 'Loại 2',
  EXPORT: 'Xuất khẩu',
  TRANSFER_REQUEST: 'Yêu cầu chuyển giao',
  TRANSFER_ACCEPTED: 'Xác nhận nhận hàng',
  TRANSFER_REJECTED: 'Từ chối nhận hàng',
  REINSPECTION_REQUESTED: 'Yêu cầu kiểm định lại',
  BATCH_CANCELLED: 'Hủy lô hàng',
  RECALL_CREATED: 'Kích hoạt lệnh thu hồi',
  RECALL_RESOLVED: 'Đã giải quyết lệnh thu hồi',
  LOW: 'Thấp',
  MEDIUM: 'Trung bình',
  HIGH: 'Cao',
  CRITICAL: 'Khẩn cấp',
}
const HIDDEN_KEYS = new Set(['fromOrganizationId', 'toOrganizationId', 'targetOrganizationId', 'requestedBy', 'cancelledBy', 'sourceBatchIds'])

const RESULT_META = {
  PASS: {
    title: 'Đạt chuẩn chất lượng',
    bg: '#f0fdf4',
    border: '#bbf7d0',
    text: '#15803d',
    icon: CheckCircleFilled,
  },
  FAIL: {
    title: 'Không đạt kiểm định',
    bg: '#fef2f2',
    border: '#fecaca',
    text: '#b91c1c',
    icon: CloseCircleFilled,
  },
  PENDING: {
    title: 'Đang chờ kết quả kiểm định',
    bg: '#fffbeb',
    border: '#fde68a',
    text: '#b45309',
    icon: ClockCircleOutlined,
  },
}
const SEVERITY_LABEL = { LOW: 'Thấp', MEDIUM: 'Trung bình', HIGH: 'Cao', CRITICAL: 'Nghiêm trọng' }

const fmtDateTime = (d) => (d ? dayjs(d).format('HH:mm:ss DD/MM/YYYY') : '—')

function parseEventData(raw, createdAt) {
  if (!raw) return null
  try {
    const obj = typeof raw === 'string' ? JSON.parse(raw) : raw
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
      const entries = Object.entries(obj)
        .filter(([k, v]) => !HIDDEN_KEYS.has(k) && v !== null && v !== undefined && v !== '')
        .map(([k, v]) => {
          const label = FIELD_LABELS[k] ?? k
          const val =
            k === 'inspectionId'
              ? formatInspectionCode(v, createdAt)
              : typeof v === 'string' && VALUE_LABELS[v]
                ? VALUE_LABELS[v]
                : typeof v === 'object'
                  ? JSON.stringify(v)
                  : String(v)
          return [label, val]
        })
      return entries.length > 0 ? entries : null
    }
  } catch {
    // eventData không phải JSON
  }
  return [['Chi tiết', String(raw)]]
}

function RecallBanner({ recalls }) {
  const active = recalls.filter((r) => !r.isResolved && !r.resolvedAt && r.status !== 'RESOLVED')
  if (active.length === 0) return null
  return (
    <div className="mb-5 space-y-2">
      {active.map((r) => (
        <Alert
          key={r.recallId}
          type="error"
          showIcon
          message={`LÔ HÀNG ĐANG BỊ THU HỒI · Mức độ ${SEVERITY_LABEL[r.severity] ?? r.severity}`}
          description={r.reason}
        />
      ))}
    </div>
  )
}

export default function PublicTracePage() {
  const { batchId } = useParams()
  const { message } = AntApp.useApp()
  const query = useQuery({ queryKey: ['public-trace', batchId], queryFn: () => publicTraceApi.getTrace(batchId), retry: false })

  if (query.isLoading) return <div className="text-center py-16"><Spin size="large" /></div>
  if (query.error) {
    const notFound = query.error.status === 404
    return (
      <div className="max-w-xl mx-auto mt-8">
        <Alert
          type="error"
          showIcon
          message={notFound ? 'Không tìm thấy thông tin lô hàng này.' : parseError(query.error).messages.join(' | ')}
          action={
            <Link to="/scan">
              <Button size="small" type="primary">Quét mã khác</Button>
            </Link>
          }
        />
      </div>
    )
  }

  const { batch, events = [], inspections = [], certificates = [], recalls = [], images } = query.data
  const sortedEvents = [...events].sort((a, b) => {
    const timeDiff = new Date(b.createdAt ?? 0).getTime() - new Date(a.createdAt ?? 0).getTime()
    return timeDiff !== 0 ? timeDiff : (b.eventId ?? 0) - (a.eventId ?? 0)
  })
  const gallery = [...(images ?? batch?.images ?? [])].sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
  const heroImage = gallery[0]?.imageUrl
    ? assetUrl(gallery[0].imageUrl)
    : batch?.productImageUrl
      ? assetUrl(batch.productImageUrl)
      : '/images/hero-farm.jpg'
  const exp = batch?.expiryDate ? expiryStatus(batch.expiryDate) : null
  const grade = batch?.qualityGrade ? gradeInfo(batch.qualityGrade) : null
  const hasActiveRecall = recalls.some((r) => !r.isResolved && !r.resolvedAt && r.status !== 'RESOLVED')

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(batch.batchCode)
      message.success(`Đã sao chép mã lô ${batch.batchCode}`)
    } catch {
      message.info(batch.batchCode)
    }
  }

  return (
    <div>
      {/* Thanh tiêu đề & trạng thái xác thực */}
      <div
        className="rounded-2xl px-6 py-4 mb-6 shadow-xs"
        style={{ background: '#effaf3', border: '1px solid #bbf7d0' }}
      >
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-bold text-gray-900 m-0">Thông tin truy xuất nguồn gốc</h1>
          <span
            className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-xs font-semibold"
            style={{
              background: hasActiveRecall ? '#fee2e2' : '#dcfce7',
              color: hasActiveRecall ? '#b91c1c' : '#15803d',
            }}
          >
            <CheckCircleFilled style={{ fontSize: 12 }} />
            {hasActiveRecall ? 'Đang có cảnh báo thu hồi' : 'Đã xác thực chuỗi dữ liệu bất biến'}
          </span>
        </div>
        <div className="text-xs text-gray-500 mt-1.5 flex items-center gap-1.5 flex-wrap">
          <Link to="/" className="text-gray-500 hover:text-green-700">Trang chủ</Link>
          <span>/</span>
          <Link to="/scan" className="text-gray-500 hover:text-green-700">Tra cứu lô hàng</Link>
          <span>/</span>
          <span className="text-gray-700 font-medium">{batch.batchCode}</span>
        </div>
      </div>

      <RecallBanner recalls={recalls} />

      {/* Bố cục 2 cột giống ảnh mẫu */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Cột trái: Ảnh sản phẩm + thông tin lô */}
        <div className="lg:col-span-4 bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
          {/* Ảnh đại diện sản phẩm */}
          <div className="relative rounded-xl overflow-hidden bg-gray-100 mb-4" style={{ aspectRatio: '4 / 3' }}>
            <img
              src={heroImage}
              alt={batch.productName || 'Sản phẩm'}
              className="w-full h-full object-cover block"
            />
            <div
              className="absolute inset-0"
              style={{ background: 'linear-gradient(180deg, rgba(0,0,0,0) 45%, rgba(0,0,0,0.72) 100%)' }}
            />
            <div className="absolute left-3.5 right-3.5 bottom-3">
              <div className="text-lg font-bold text-white leading-snug mb-1">{batch.productName}</div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-white/95 text-green-700">
                <CheckCircleFilled style={{ fontSize: 11 }} />
                Đã xác thực nguồn gốc
              </span>
            </div>
          </div>

          {/* Ảnh đính kèm khác của lô (nếu có nhiều hơn 1 ảnh) */}
          {gallery.length > 1 && (
            <Image.PreviewGroup>
              <div className="flex gap-2 overflow-x-auto mb-4">
                {gallery.map((img) => (
                  <Image
                    key={img.imageId ?? img.imageUrl}
                    src={assetUrl(img.imageUrl)}
                    alt={img.caption ?? ''}
                    width={64}
                    height={64}
                    style={{ objectFit: 'cover', borderRadius: 8 }}
                  />
                ))}
              </div>
            </Image.PreviewGroup>
          )}

          {/* Hộp trạng thái Hạn sử dụng */}
          {batch.expiryDate && exp && (
            <div
              className="rounded-xl px-3.5 py-2.5 mb-4 flex items-center gap-2 text-sm font-medium"
              style={{
                background: exp.key === 'EXPIRED' ? '#fef2f2' : exp.key === 'SOON' ? '#fffbeb' : '#f0fdf4',
                border: `1px solid ${exp.key === 'EXPIRED' ? '#fecaca' : exp.key === 'SOON' ? '#fde68a' : '#bbf7d0'}`,
                color: exp.key === 'EXPIRED' ? '#b91c1c' : exp.key === 'SOON' ? '#b45309' : '#15803d',
              }}
            >
              <ExclamationCircleOutlined />
              <span>Hạn sử dụng: {fmtDateOnly(batch.expiryDate)} · {exp.label}</span>
            </div>
          )}

          {/* Danh sách thuộc tính lô */}
          <div className="divide-y divide-gray-100 text-sm">
            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-gray-500 inline-flex items-center gap-2">
                <BarcodeOutlined /> Mã lô:
              </span>
              <span className="font-semibold text-gray-900 inline-flex items-center gap-1.5 font-mono text-xs sm:text-sm">
                {batch.batchCode}
                <button
                  type="button"
                  onClick={handleCopyCode}
                  title="Sao chép mã lô"
                  className="text-gray-400 hover:text-green-700 bg-transparent border-0 p-0 cursor-pointer"
                >
                  <CopyOutlined />
                </button>
              </span>
            </div>

            {batch.productCategory && (
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-gray-500 inline-flex items-center gap-2">
                  <AppstoreOutlined /> Phân loại:
                </span>
                <span className="font-medium text-gray-900">{batch.productCategory}</span>
              </div>
            )}

            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-gray-500 inline-flex items-center gap-2">
                <SwapOutlined /> Số lượng:
              </span>
              <span className="font-medium text-gray-900">
                {Number(batch.quantity ?? 0).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} {batch.unit || 'kg'}
              </span>
            </div>

            {grade && (
              <div className="py-2.5 flex items-center justify-between gap-2">
                <span className="text-gray-500 inline-flex items-center gap-2">
                  <SafetyCertificateOutlined /> Hạng chất lượng:
                </span>
                <Tag color={grade.color} style={{ marginInlineEnd: 0 }}>{grade.label}</Tag>
              </div>
            )}

            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-gray-500 inline-flex items-center gap-2">
                <ShopOutlined /> Đơn vị đang giữ:
              </span>
              <span className="font-medium text-gray-900 text-right">{batch.currentOrganizationName || '—'}</span>
            </div>

            <div className="py-2.5 flex items-center justify-between gap-2">
              <span className="text-gray-500 inline-flex items-center gap-2">
                <CalendarOutlined /> Ngày tạo:
              </span>
              <span className="font-medium text-gray-900">{fmtDateTime(batch.createdAt)}</span>
            </div>
          </div>

          <Link to={`/trace/${batchId}/lineage`} className="block mt-4">
            <Button
              block
              icon={<BranchesOutlined />}
              style={{ borderColor: '#15803d', color: '#15803d', fontWeight: 500, height: 40, borderRadius: 10 }}
            >
              Xem phả hệ tách/gộp lô
            </Button>
          </Link>
        </div>

        {/* Cột phải: Hành trình sản phẩm + Kiểm định + Chứng nhận */}
        <div className="lg:col-span-8 space-y-5">
          {/* 1. Hành trình sản phẩm */}
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
            <div className="flex items-center gap-2 text-base font-bold text-gray-900 mb-4">
              <BranchesOutlined style={{ color: '#15803d' }} />
              <span>Hành trình sản phẩm</span>
            </div>
            {sortedEvents.length === 0 ? (
              <Empty
                className="py-6"
                description={
                  <div>
                    <div className="font-semibold text-gray-700">Chưa có sự kiện</div>
                    <div className="text-xs text-gray-400 mt-0.5">
                      Hiện tại chưa ghi nhận sự kiện chuỗi cung ứng nào cho lô hàng này.
                    </div>
                  </div>
                }
              />
            ) : (
              <Timeline
                items={sortedEvents.map((e) => {
                  const data = parseEventData(e.eventData, e.createdAt)
                  let actionTag = null
                  if (e.eventData) {
                    try {
                      const p = JSON.parse(e.eventData)
                      if (p?.action === 'REINSPECTION_REQUESTED') actionTag = { label: 'Nông trại · Yêu cầu kiểm định lại', color: 'gold' }
                      else if (p?.action === 'BATCH_CANCELLED') actionTag = { label: 'Nông trại · Hủy lô', color: 'red' }
                    } catch { /* ignore */ }
                  }
                  const tagColor = actionTag?.color ?? EVENT_COLORS[e.eventType]
                  const tagLabel = actionTag?.label ?? EVENT_LABELS[e.eventType] ?? e.eventType
                  return {
                    key: e.eventId ?? `${e.eventType}-${e.createdAt}-${e.sourceBatchId ?? 'self'}`,
                    color: tagColor ?? 'gray',
                    children: (
                      <div className="pb-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Tag color={tagColor} style={{ marginInlineEnd: 0 }}>
                            {tagLabel}
                          </Tag>
                          {e.isInherited && e.sourceBatchCode && (
                            <Link to={`/trace/${e.sourceBatchId}`}>
                              <Tag color="default" style={{ marginInlineEnd: 0, cursor: 'pointer' }}>
                                Từ lô nguồn {e.sourceBatchCode}
                              </Tag>
                            </Link>
                          )}
                          <Typography.Text strong>{e.organizationName}</Typography.Text>
                          <span className="text-xs text-gray-400">{fmtDateTime(e.createdAt)}</span>
                        </div>
                        {e.location && <div className="text-xs text-gray-500 mt-0.5">{e.location}</div>}
                        {data && (
                          <div className="bg-gray-50 border border-gray-100 rounded-lg px-3 py-2 mt-1.5 text-xs space-y-0.5">
                            {data.map(([label, val]) => (
                              <div key={label}>
                                <span className="text-gray-500">{label}: </span>
                                <span className="text-gray-800 font-medium">{val}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ),
                  }
                })}
              />
            )}
          </div>

          {/* 2. Kiểm định chất lượng */}
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
            <div className="flex items-center gap-2 text-base font-bold text-gray-900 mb-4">
              <SafetyCertificateOutlined style={{ color: '#15803d' }} />
              <span>Kiểm định chất lượng</span>
            </div>
            {inspections.length === 0 ? (
              <Empty
                className="py-5"
                description={
                  <div>
                    <div className="font-semibold text-gray-700">Chưa có phiếu kiểm định</div>
                    <div className="text-xs text-gray-400 mt-0.5">
                      Lô hàng này chưa có kết quả kiểm định chất lượng nào được ghi nhận.
                    </div>
                  </div>
                }
              />
            ) : (
              <div className="space-y-3">
                {inspections.map((i) => {
                  const meta = RESULT_META[i.result] ?? RESULT_META.PENDING
                  const Icon = meta.icon
                  return (
                    <div key={i.inspectionId}>
                      <div
                        className="rounded-xl px-4 py-3"
                        style={{ background: meta.bg, border: `1px solid ${meta.border}` }}
                      >
                        <div className="flex items-center gap-2 font-semibold text-sm" style={{ color: meta.text }}>
                          <Icon />
                          <span>{meta.title}</span>
                          <span className="ml-auto font-mono text-xs opacity-75">
                            {formatInspectionCode(i.inspectionId, i.createdAt)}
                          </span>
                        </div>
                        {i.notes && (
                          <div className="text-sm text-gray-700 mt-1.5 leading-relaxed">{i.notes}</div>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-4 text-xs text-gray-500 mt-2 px-1">
                        <span className="inline-flex items-center gap-1">
                          <ClockCircleOutlined /> {fmtDateTime(i.createdAt)}
                        </span>
                        {i.inspectorName && (
                          <span className="inline-flex items-center gap-1">
                            <UserOutlined style={{ color: '#15803d' }} /> Kiểm định viên: {i.inspectorName}
                          </span>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>

          {/* 3. Chứng nhận & Giấy phép */}
          <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
            <div className="flex items-center gap-2 text-base font-bold text-gray-900 mb-4">
              <FileProtectOutlined style={{ color: '#15803d' }} />
              <span>Chứng nhận &amp; Giấy phép</span>
            </div>
            {certificates.length === 0 ? (
              <Empty
                className="py-5"
                description={
                  <div>
                    <div className="font-semibold text-gray-700">Chưa có chứng nhận</div>
                    <div className="text-xs text-gray-400 mt-0.5">
                      Lô hàng này hiện chưa được liên kết chứng nhận VietGAP / GlobalGAP.
                    </div>
                  </div>
                }
              />
            ) : (
              <div className="space-y-2.5">
                {certificates.map((c) => (
                  <div
                    key={c.certificateId}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-100 bg-gray-50/70 px-4 py-3"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <Tag color="green" style={{ marginInlineEnd: 0, fontWeight: 600 }}>{c.certificateType}</Tag>
                      {c.certificateNumber && (
                        <span className="font-semibold text-sm text-gray-900">{c.certificateNumber}</span>
                      )}
                      {c.expiresAt && (
                        <span className="text-xs text-gray-500">
                          · Hiệu lực đến {fmtDateOnly(c.expiresAt)}
                        </span>
                      )}
                    </div>
                    {c.fileUrl && (
                      <a href={assetUrl(c.fileUrl)} target="_blank" rel="noreferrer">
                        <Button size="small" type="primary" ghost>Xem chứng nhận</Button>
                      </a>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
