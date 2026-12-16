import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, App as AntApp, Button, Card, Col, Descriptions, Empty, Image, Input, Row, Space, Spin, Tag, Typography, Upload } from 'antd'
import dayjs from 'dayjs'
import { useSelector } from 'react-redux'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { batchesApi, saveBlob } from './api'
import { seasonsApi } from '../seasons/api'
import { expiryStatus, fmtDateOnly, gradeInfo } from './qualityGrade'
import PermissionGate from '../../components/PermissionGate'
import SplitModal from './SplitModal'
import TransferModal from './TransferModal'
import RespondTransferModal from './RespondTransferModal'
import ReinspectionModal from './ReinspectionModal'
import CancelBatchModal from './CancelBatchModal'
import EventTimeline from '../events/EventTimeline'
import {
  MAX_FAILED_INSPECTIONS,
  canCancelBatch,
  canRequestReinspection,
  canRespondTransfer,
  canSplitMerge as checkSplitMerge,
  canTransfer as checkTransfer,
  canViewSeasons,
  isTransferredOut,
} from '../../config/permissions'
import { orgTypeLabel } from '../../config/roles'
import { parseError } from '../../utils/errorHandler'

const fmtNum = (n) => (n == null ? '—' : Number(n).toLocaleString('vi-VN', { maximumFractionDigits: 2 }))
const fmtDateTime = (d) => (d ? dayjs(d).format('DD/MM/YYYY HH:mm') : '—')

function ErrorAlert({ error }) {
  if (!error) return null
  return <Alert className="mb-3" type="error" showIcon message={parseError(error).messages.join(' | ')} />
}

export default function BatchDetailPage() {
  const { batchId } = useParams()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { message } = AntApp.useApp()
  const user = useSelector((s) => s.auth.user)
  const canSplitMerge = checkSplitMerge(user)
  const [caption, setCaption] = useState('')
  const [splitOpen, setSplitOpen] = useState(false)
  const [transferOpen, setTransferOpen] = useState(false)
  const [reinspectOpen, setReinspectOpen] = useState(false)
  const [cancelOpen, setCancelOpen] = useState(false)
  const [respondMode, setRespondMode] = useState(null)
  const [qrPreviewUrl, setQrPreviewUrl] = useState(null)

  const query = useQuery({ queryKey: ['batch', batchId], queryFn: () => batchesApi.getById(batchId) })
  const seasonId = query.data?.seasonId

  const showSeasons = canViewSeasons(user)
  const seasonQuery = useQuery({
    queryKey: ['season', String(seasonId)],
    queryFn: () => seasonsApi.getById(seasonId),
    enabled: Boolean(seasonId && showSeasons),
  })

  const qrPreviewQuery = useQuery({
    queryKey: ['batch-qr-preview', batchId],
    queryFn: () => batchesApi.downloadQr(batchId),
    enabled: Boolean(query.data),
    staleTime: 5 * 60 * 1000,
  })

  useEffect(() => {
    if (!qrPreviewQuery.data) return undefined
    const url = URL.createObjectURL(qrPreviewQuery.data)
    setQrPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [qrPreviewQuery.data])

  const uploadMutation = useMutation({
    mutationFn: (file) => batchesApi.uploadImage(batchId, { file, caption: caption.trim() || undefined }),
    onSuccess: () => {
      message.success('Tải ảnh lô hàng thành công.')
      setCaption('')
      qc.invalidateQueries({ queryKey: ['batch', batchId] })
    },
  })

  const qrMutation = useMutation({
    mutationFn: () => batchesApi.downloadQr(batchId).then((blob) => saveBlob(blob, `${query.data?.batchCode ?? batchId}.png`)),
  })

  if (query.isLoading) return <div className="text-center py-10"><Spin /></div>
  if (query.error) return <ErrorAlert error={query.error} />

  const b = query.data
  const season = seasonQuery.data
  const grade = gradeInfo(b.qualityGrade)
  const expiry = expiryStatus(b.expiryDate)
  const images = b.images ?? []
  const unit = b.productUnit || 'kg'
  const hasLineage = Boolean(b.parentBatchId || b.rootBatchId)
  const transferred = isTransferredOut(user, b)
  const canRespond = canRespondTransfer(user, b)
  const pendingTransfer = b.pendingTransfer

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      {canRespond && (
        <Alert
          type="info"
          showIcon
          message={`Yêu cầu tiếp nhận lô hàng từ ${pendingTransfer.fromOrganizationName || b.currentOrganizationName || 'đơn vị gửi'}`}
          description={
            <div>
              <div>
                Gửi lúc <strong>{fmtDateTime(pendingTransfer.eventTime)}</strong>
                {pendingTransfer.location ? ` · Địa điểm: ${pendingTransfer.location}` : ''}
                {pendingTransfer.note ? ` · Ghi chú: ${pendingTransfer.note}` : ''}
              </div>
              <div style={{ marginTop: 4 }}>
                Hãy kiểm tra thông tin nông dân, nông trại, kiểm định và lịch sử sự kiện bên dưới trước khi quyết định nhận hàng hoặc hoàn trả.
              </div>
            </div>
          }
          action={
            <Space wrap>
              <Button type="primary" size="small" onClick={() => setRespondMode('accept')}>
                Nhận hàng
              </Button>
              <Button danger size="small" onClick={() => setRespondMode('reject')}>
                Hoàn trả
              </Button>
            </Space>
          }
        />
      )}

      {!canRespond && !transferred && pendingTransfer?.status === 'PENDING' && (
        <Alert
          type="info"
          showIcon
          message={`Lô hàng đang chờ ${pendingTransfer.toOrganizationName || 'bên nhận'} xác nhận nhận hàng (gửi lúc ${fmtDateTime(pendingTransfer.eventTime)}).`}
        />
      )}

      {!transferred && pendingTransfer?.status === 'REJECTED' && (
        <Alert
          type="warning"
          showIcon
          message={`Lô hàng đã bị ${pendingTransfer.toOrganizationName || 'bên nhận'} hoàn trả`}
          description={`Lý do: ${pendingTransfer.note || 'Không có ghi chú'}. Bạn có thể kiểm tra lại và bấm "Chuyển giao" để gửi lại.`}
        />
      )}

      {b.isCancelled && (
        <Alert
          type="error"
          showIcon
          message="Lô hàng này đã bị hủy"
          description="Lô hàng đã được chốt hủy do kiểm định không đạt (tồn kho 0 kg). Toàn bộ lịch sử kiểm định và lý do hủy được lưu trong dòng thời gian bên dưới."
        />
      )}

      {b.latestInspectionResult === 'FAIL' && !b.isRecalled && !b.isCancelled && (
        <Alert
          type="error"
          showIcon
          message={
            Number(b.failedInspectionCount ?? 0) >= MAX_FAILED_INSPECTIONS
              ? `Lô hàng kiểm định Không đạt ${b.failedInspectionCount}/${MAX_FAILED_INSPECTIONS} lần — đã hết lượt kiểm định lại`
              : `Lô hàng kiểm định Không đạt${b.failedInspectionCount > 0 ? ` (${b.failedInspectionCount}/${MAX_FAILED_INSPECTIONS})` : ''} — không được phép chuyển giao`
          }
          description={
            Number(b.failedInspectionCount ?? 0) >= MAX_FAILED_INSPECTIONS
              ? 'Lô hàng đã vượt quá số lần kiểm định lại tối đa, không đủ điều kiện lưu hành. Vui lòng hủy lô để lưu vết tiêu hủy.'
              : 'Vui lòng xem ghi chú kiểm định trong lịch sử sự kiện bên dưới, tiến hành xử lý/sơ chế khắc phục rồi gửi kiểm định lại hoặc hủy lô nếu không thể khắc phục.'
          }
          action={
            <Space wrap>
              {canRequestReinspection(user, b) && (
                <Button
                  size="small"
                  style={{ borderColor: '#d97706', color: '#b45309' }}
                  onClick={() => setReinspectOpen(true)}
                >
                  Gửi kiểm định lại
                </Button>
              )}
              {canCancelBatch(user, b) && (
                <Button size="small" type="primary" danger onClick={() => setCancelOpen(true)}>
                  Hủy lô
                </Button>
              )}
            </Space>
          }
        />
      )}
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={17}>
          <Card
            size="small"
            style={{ height: '100%' }}
            title={
              <Space wrap>
                <Link to="/batches">Lô hàng</Link>
                <span>/</span>
                <span>{b.batchCode}</span>
                {grade && <Tag color={grade.color}>{grade.label}</Tag>}
                {transferred && <Tag color="blue">Đã chuyển giao</Tag>}
                {b.isCancelled ? (
                  <Tag color="red">Đã hủy</Tag>
                ) : (
                  Number(b.quantity ?? 0) <= 0 && <Tag>Đã xuất hết</Tag>
                )}
                {b.isRecalled && <Tag color="red">Đang thu hồi</Tag>}
              </Space>
            }
            extra={
              <Space wrap size="small">
                <Link to={`/batches/${b.batchId}/lineage`}>
                  <Button size="small">Phả hệ lô</Button>
                </Link>
                {checkTransfer(user, b) && (
                  <Button size="small" type="primary" ghost onClick={() => setTransferOpen(true)}>Chuyển giao</Button>
                )}
                {canSplitMerge && !transferred && pendingTransfer?.status !== 'PENDING' && Number(b.quantity ?? 0) > 0 && (
                  <Button size="small" onClick={() => setSplitOpen(true)}>Tách lô</Button>
                )}
              </Space>
            }
          >
            {b.isRecalled && (
              <Alert
                className="mb-4"
                type="error"
                showIcon
                message="Lô hàng này đang có lệnh thu hồi."
              />
            )}
            <Descriptions bordered column={{ xs: 1, md: 2 }} size="small">
              <Descriptions.Item label="Sản phẩm">
                <strong>{b.productName || '—'}</strong>
              </Descriptions.Item>
              <Descriptions.Item label="Danh mục">
                {b.productCategory ? <Tag color="green">{b.productCategory}</Tag> : '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Số lượng">
                <strong>{fmtNum(b.quantity)} {unit}</strong>
              </Descriptions.Item>
              <Descriptions.Item label="Hạng chất lượng">
                {grade ? <Tag color={grade.color}>{grade.label}</Tag> : '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Mùa vụ">
                {b.seasonId ? (
                  showSeasons ? (
                    <Link to={`/seasons/${b.seasonId}`}>
                      {season
                        ? `${season.seasonCode} · ${season.name}${season.plotName ? ` (${season.plotName})` : ''}`
                        : `${b.seasonCode ?? `Mùa vụ #${b.seasonId}`}${b.seasonName ? ` · ${b.seasonName}` : ''}${b.plotName ? ` (${b.plotName})` : ''}`}
                    </Link>
                  ) : (
                    <span>
                      {`${b.seasonCode ?? `Mùa vụ #${b.seasonId}`}${b.seasonName ? ` · ${b.seasonName}` : ''}${b.plotName ? ` (${b.plotName})` : ''}`}
                    </span>
                  )
                ) : '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Hạn sử dụng">
                <Space size={6}>
                  {b.expiryDate && <span>{fmtDateOnly(b.expiryDate)}</span>}
                  <Tag color={expiry.color}>{expiry.label}</Tag>
                </Space>
              </Descriptions.Item>
              <Descriptions.Item label="Nông dân trồng">
                {b.farmerName ? (
                  <Space size={6} wrap>
                    <strong>{b.farmerName}</strong>
                    {b.farmerPhone && <Typography.Text type="secondary">({b.farmerPhone})</Typography.Text>}
                  </Space>
                ) : '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Nông trại / Nguồn gốc">
                {b.originOrganizationName ? (
                  <div>
                    <strong>{b.originOrganizationName}</strong>
                    {(b.plotLocation || b.originOrganizationAddress) && (
                      <div style={{ fontSize: 12, color: '#6b7280' }}>
                        {b.plotLocation || b.originOrganizationAddress}
                      </div>
                    )}
                  </div>
                ) : '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Vị trí hiện tại của lô hàng">
                {b.currentOrganizationName ? (
                  <div>
                    <Space size={6} wrap>
                      <strong>{b.currentOrganizationName}</strong>
                      {b.currentOrganizationType && (
                        <Tag color="geekblue" style={{ marginInlineEnd: 0 }}>
                          {orgTypeLabel(b.currentOrganizationType)}
                        </Tag>
                      )}
                    </Space>
                    {(b.currentLocation || b.currentOrganizationAddress) && (
                      <div style={{ fontSize: 12, color: '#6b7280', marginTop: 2 }}>
                        {b.currentLocation || b.currentOrganizationAddress}
                      </div>
                    )}
                  </div>
                ) : '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Ngày tạo">{fmtDateTime(b.createdAt)}</Descriptions.Item>
              {hasLineage && (
                <>
                  <Descriptions.Item label="Lô cha">
                    {b.parentBatchId ? <Link to={`/batches/${b.parentBatchId}`}>Lô #{b.parentBatchId}</Link> : '—'}
                  </Descriptions.Item>
                  <Descriptions.Item label="Lô gốc">
                    {b.rootBatchId ? <Link to={`/batches/${b.rootBatchId}`}>Lô #{b.rootBatchId}</Link> : '—'}
                  </Descriptions.Item>
                </>
              )}
            </Descriptions>
          </Card>
        </Col>

        <Col xs={24} lg={7}>
          <Card size="small" title="Mã QR truy xuất" style={{ height: '100%' }}>
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
              {qrPreviewUrl ? (
                <img
                  src={qrPreviewUrl}
                  alt={`QR ${b.batchCode}`}
                  style={{ width: 152, height: 152, border: '1px solid #f0f0f0', borderRadius: 8, padding: 4 }}
                />
              ) : (
                <div style={{ width: 152, height: 152, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <Spin />
                </div>
              )}
              {b.qrCode && (
                <Typography.Text copyable ellipsis style={{ maxWidth: '100%', fontSize: 12 }} type="secondary">
                  {b.qrCode}
                </Typography.Text>
              )}
              <Space wrap style={{ justifyContent: 'center' }}>
                <Button size="small" type="primary" loading={qrMutation.isPending} onClick={() => qrMutation.mutate()}>
                  Tải QR PNG
                </Button>
                <a href={`/trace/${b.batchId}`} target="_blank" rel="noreferrer">
                  <Button size="small">Mở trang QR</Button>
                </a>
              </Space>
              <ErrorAlert error={qrMutation.error} />
            </div>
          </Card>
        </Col>
      </Row>

      <Card
        title={`Ảnh lô hàng (${images.length})`}
        size="small"
        extra={
          <PermissionGate permission="batches.upload-image">
            <Space wrap size="small">
              <Input
                size="small"
                placeholder="Chú thích ảnh (tùy chọn)"
                style={{ width: 220 }}
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
              />
              <Upload
                accept="image/jpeg,image/png"
                showUploadList={false}
                beforeUpload={(file) => {
                  if (file.size > 5 * 1024 * 1024) {
                    uploadMutation.reset()
                    message.warning('Ảnh vượt quá 5 MB.')
                    return Upload.LIST_IGNORE
                  }
                  uploadMutation.mutate(file)
                  return false
                }}
              >
                <Button size="small" type="primary" ghost loading={uploadMutation.isPending}>
                  Tải ảnh lên
                </Button>
              </Upload>
            </Space>
          </PermissionGate>
        }
      >
        <ErrorAlert error={uploadMutation.error} />
        {images.length === 0 ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            style={{ margin: '12px 0' }}
            description="Chưa có ảnh minh họa (hỗ trợ JPG/PNG, tối đa 5 MB)"
          />
        ) : (
          <Image.PreviewGroup>
            <Space wrap size="middle">
              {images.map((img) => (
                <div key={img.batchImageId} style={{ width: 132, textAlign: 'center' }}>
                  <Image
                    width={132}
                    height={100}
                    src={img.imageUrl}
                    style={{ objectFit: 'cover', borderRadius: 8 }}
                  />
                  {img.caption && (
                    <Typography.Text type="secondary" ellipsis={{ tooltip: img.caption }} style={{ fontSize: 12, display: 'block', marginTop: 4 }}>
                      {img.caption}
                    </Typography.Text>
                  )}
                </div>
              ))}
            </Space>
          </Image.PreviewGroup>
        )}
      </Card>

      <Card title="Chuỗi sự kiện" size="small">
        <EventTimeline batchId={batchId} seasonId={b.seasonId} seasonCode={b.seasonCode} />
      </Card>

      <SplitModal batch={b} open={splitOpen} onClose={() => setSplitOpen(false)} />
      <TransferModal batch={b} open={transferOpen} onClose={() => setTransferOpen(false)} />
      <ReinspectionModal batch={b} open={reinspectOpen} onClose={() => setReinspectOpen(false)} />
      <CancelBatchModal batch={b} open={cancelOpen} onClose={() => setCancelOpen(false)} />
      <RespondTransferModal
        batch={b}
        mode={respondMode ?? 'accept'}
        open={respondMode !== null}
        onClose={() => setRespondMode(null)}
        onCompleted={(doneMode) => {
          if (doneMode === 'reject') navigate('/batches')
        }}
      />
    </Space>
  )
}
