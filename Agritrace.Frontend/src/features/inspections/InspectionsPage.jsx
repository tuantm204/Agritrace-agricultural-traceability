import { useCallback, useEffect, useRef, useState } from 'react'
import { useSelector } from 'react-redux'
import { Link } from 'react-router-dom'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert, App as AntApp, AutoComplete, Badge, Button, Card, Col, DatePicker, Descriptions, Drawer, Form, Image, Input, Modal, Popconfirm, Row, Select,
  Space, Spin, Statistic, Table, Tabs, Tag, Tooltip, Typography, Upload,
} from 'antd'
import { CameraOutlined, RobotOutlined, UploadOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import BatchSelect from '../batches/BatchSelect'
import { batchesApi } from '../batches/api'
import { recallsApi } from '../recalls/api'
import { certificatesApi, checkProductMismatch, formatInspectionCode, inspectionsApi } from './api'
import PermissionGate from '../../components/PermissionGate'
import { can } from '../../config/permissions'
import { assetUrl } from '../../utils/assetUrl'
import { parseError } from '../../utils/errorHandler'

const RESULT_COLOR = { PASS: 'green', FAIL: 'red', PENDING: 'gold' }
const RESULT_OPTIONS = [
  { value: 'PASS', label: 'Đạt' },
  { value: 'FAIL', label: 'Không đạt' },
  { value: 'PENDING', label: 'Chờ kết quả' },
]
const RESULT_LABEL = Object.fromEntries(RESULT_OPTIONS.map((o) => [o.value, o.label]))

const CERT_STATUS = {
  ACTIVE: { color: 'green', label: 'Còn hiệu lực' },
  PENDING: { color: 'blue', label: 'Chưa hiệu lực' },
  EXPIRED: { color: 'default', label: 'Hết hạn' },
  REVOKED: { color: 'red', label: 'Đã thu hồi' },
}
const PENDING_STATUS = {
  NOT_INSPECTED: { color: 'default', label: 'Chưa kiểm định' },
  AWAITING_RESULT: { color: 'gold', label: 'Chờ kết quả' },
}
const SEVERITIES = [
  { value: 'LOW', label: 'Thấp' },
  { value: 'MEDIUM', label: 'Trung bình' },
  { value: 'HIGH', label: 'Cao' },
  { value: 'CRITICAL', label: 'Khẩn cấp' },
]
const CERT_TYPES = ['VietGAP', 'GlobalGAP', 'Organic', 'ISO'].map((v) => ({ value: v }))
const CERT_FILE_TYPES = ['application/pdf', 'image/jpeg', 'image/png']
const AI_QC_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const CERT_FILE_MAX = 10 * 1024 * 1024
const PAGE_SIZE = 20
const MODAL_TITLE = {
  inspection: 'Tạo phiếu kiểm định',
  certificate: 'Cấp chứng nhận',
  recall: 'Kích hoạt thu hồi sản phẩm',
  validity: 'Sửa thời hạn hiệu lực',
}
const MODAL_OK_TEXT = {
  inspection: 'Lưu kiểm định',
  certificate: 'Cấp chứng nhận',
  recall: 'Kích hoạt thu hồi',
  validity: 'Cập nhật',
}

const fmtDateTime = (d) => (d ? dayjs(d).format('DD/MM/YYYY HH:mm') : '—')
const fmtDate = (d) => (d ? dayjs(d).format('DD/MM/YYYY') : '—')
const daysUntil = (d) => (d ? dayjs(d).startOf('day').diff(dayjs().startOf('day'), 'day') : null)

const fileUrlRule = {
  validator: (_, v) => {
    const s = v?.trim()
    if (!s || /^\/uploads\//.test(s) || /^https?:\/\/\S+$/i.test(s)) return Promise.resolve()
    return Promise.reject(new Error('Tải tệp lên hoặc nhập URL http(s) hợp lệ'))
  },
}

function ErrorAlert({ error }) {
  if (!error) return null
  return <Alert className="mb-3" type="error" showIcon message={parseError(error).messages.join(' | ')} />
}

function BatchSummary({ batchId }) {
  const q = useQuery({ queryKey: ['batches', batchId], queryFn: () => batchesApi.getById(batchId), enabled: !!batchId, staleTime: 60_000 })
  const b = q.data
  if (!batchId || !b) return null
  return (
    <Descriptions className="mb-3" bordered size="small" column={1}>
      <Descriptions.Item label="Sản phẩm">{b.productName ?? `#${b.productId}`}</Descriptions.Item>
      <Descriptions.Item label="Tổ chức">{b.organizationName ?? b.currentOrganizationName ?? '—'}</Descriptions.Item>
      <Descriptions.Item label="Số lượng">
        {Number(b.quantity ?? 0).toLocaleString('vi-VN')} {b.productUnit ?? 'kg'}
      </Descriptions.Item>
      <Descriptions.Item label="Mùa vụ">
        {b.seasonId ? <Link to={`/seasons/${b.seasonId}`} target="_blank">{b.seasonCode ?? `#${b.seasonId}`}</Link> : '—'}
      </Descriptions.Item>
      <Descriptions.Item label="Chi tiết lô"><Link to={`/batches/${batchId}`} target="_blank">{b.batchCode}</Link></Descriptions.Item>
    </Descriptions>
  )
}

export default function InspectionsPage() {
  const { message } = AntApp.useApp()
  const qc = useQueryClient()
  const role = useSelector((s) => s.auth.user?.role)
  const canInspect = can(role, 'inspections.create')
  const [tab, setTab] = useState(canInspect ? 'pending' : 'inspections')
  const [batchId, setBatchId] = useState(null)
  const [result, setResult] = useState(null)
  const [range, setRange] = useState(null)
  const [status, setStatus] = useState(null)
  const [pendingCode, setPendingCode] = useState('')
  const [inspPage, setInspPage] = useState(1)
  const [certPage, setCertPage] = useState(1)
  const [pendingPage, setPendingPage] = useState(1)
  const [detail, setDetail] = useState(null)
  const [modal, setModal] = useState(null)
  const [form] = Form.useForm()
  const formBatchId = Form.useWatch('batchId', form)

  const inspParams = {
    batchId: batchId ?? undefined,
    result: result ?? undefined,
    fromDate: range?.[0]?.startOf('day').toISOString(),
    toDate: range?.[1]?.endOf('day').toISOString(),
    page: inspPage,
    pageSize: PAGE_SIZE,
  }
  const certParams = { batchId: batchId ?? undefined, status: status ?? undefined, page: certPage, pageSize: PAGE_SIZE }
  const pendingParams = { batchCode: pendingCode || undefined, page: pendingPage, pageSize: PAGE_SIZE }

  const inspQuery = useQuery({ queryKey: ['inspections', 'search', inspParams], queryFn: () => inspectionsApi.search(inspParams), placeholderData: keepPreviousData })
  const certQuery = useQuery({ queryKey: ['certificates', 'search', certParams], queryFn: () => certificatesApi.search(certParams), placeholderData: keepPreviousData })
  const pendingQuery = useQuery({ queryKey: ['inspections', 'pending', pendingParams], queryFn: () => inspectionsApi.pending(pendingParams), placeholderData: keepPreviousData })
  const modalInspQuery = useQuery({
    queryKey: ['inspections', formBatchId],
    queryFn: () => inspectionsApi.list(formBatchId),
    enabled: modal?.type === 'certificate' && !!formBatchId,
  })
  const modalBatchQuery = useQuery({
    queryKey: ['batches', formBatchId],
    queryFn: () => batchesApi.getById(formBatchId),
    enabled: modal?.type === 'inspection' && !!formBatchId,
    staleTime: 60_000,
  })

  useEffect(() => {
    if (!modal) return
    form.resetFields()
    form.setFieldsValue(modal.initial)
  }, [modal, form])

  const openModal = (type, initial = {}, target = null) => {
    stopCamera()
    saveMutation.reset()
    uploadMutation.reset()
    aiQcMutation.reset()
    setUploadError(null)
    setAiQc(null)
    setAiQcError(null)
    setModal({ type, initial, target })
  }

  const followUp = (created, v) => {
    if (v.result === 'PASS' && can(role, 'certificates.create')) {
      Modal.confirm({
        title: 'Kiểm định đạt',
        content: 'Cấp chứng nhận cho lô này ngay bây giờ?',
        okText: 'Cấp chứng nhận',
        cancelText: 'Để sau',
        onOk: () => openModal('certificate', { batchId: v.batchId, inspectionId: created?.inspectionId }),
      })
    } else if (v.result === 'FAIL' && can(role, 'recalls.manage')) {
      Modal.confirm({
        title: 'Kiểm định không đạt',
        content: 'Tạo lệnh thu hồi cho lô này?',
        okText: 'Tạo lệnh thu hồi',
        okButtonProps: { danger: true },
        cancelText: 'Để sau',
        onOk: () => openModal('recall', { batchId: v.batchId, severity: 'HIGH', reason: v.notes?.trim() || 'Kiểm định không đạt' }),
      })
    }
  }

  const saveMutation = useMutation({
    mutationFn: ({ type, v, target }) => {
      if (type === 'inspection') return inspectionsApi.create(v.batchId, { result: v.result, notes: v.notes?.trim() || null })
      if (type === 'recall') return recallsApi.create({ batchId: v.batchId, severity: v.severity, reason: v.reason.trim() })
      const validity = { effectiveFrom: v.validity[0].startOf('day').toISOString(), expiresAt: v.validity[1].endOf('day').toISOString() }
      if (type === 'validity') return certificatesApi.update(target.certificateId, validity)
      return certificatesApi.create(v.batchId, {
        inspectionId: v.inspectionId ?? null,
        certificateType: v.certificateType.trim(),
        certificateNumber: v.certificateNumber.trim(),
        fileUrl: v.fileUrl.trim(),
        ...validity,
      })
    },
    onSuccess: (data, { type, v }) => {
      setModal(null)
      if (type === 'inspection') {
        message.success('Đã lưu phiếu kiểm định.')
        qc.invalidateQueries({ queryKey: ['inspections'] })
        qc.invalidateQueries({ queryKey: ['events', String(v.batchId)] })
        followUp(data, v)
      } else if (type === 'recall') {
        message.success('Đã kích hoạt lệnh thu hồi.')
        qc.invalidateQueries({ queryKey: ['recalls'] })
        qc.invalidateQueries({ queryKey: ['batches'] })
        qc.invalidateQueries({ queryKey: ['inspections', 'pending'] })
      } else {
        message.success(type === 'validity' ? 'Đã cập nhật thời hạn hiệu lực.' : 'Đã cấp chứng nhận.')
        qc.invalidateQueries({ queryKey: ['certificates'] })
      }
    },
  })

  const revokeMutation = useMutation({
    mutationFn: (id) => certificatesApi.revoke(id),
    onSuccess: () => {
      message.success('Đã thu hồi chứng nhận.')
      qc.invalidateQueries({ queryKey: ['certificates'] })
    },
  })

  const uploadMutation = useMutation({
    mutationFn: (file) => certificatesApi.uploadFile(file),
    onSuccess: (r) => {
      form.setFieldValue('fileUrl', r.fileUrl)
      message.success('Đã tải tệp chứng nhận lên.')
    },
  })
  const [uploadError, setUploadError] = useState(null)
  const [aiQc, setAiQc] = useState(null)
  const [aiQcError, setAiQcError] = useState(null)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [cameraStarting, setCameraStarting] = useState(false)
  const videoRef = useRef(null)
  const streamRef = useRef(null)

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null
    }
    setCameraOpen(false)
    setCameraStarting(false)
  }, [])

  useEffect(() => () => stopCamera(), [stopCamera])

  useEffect(() => {
    if (cameraOpen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current
      videoRef.current.play().catch(() => { })
    }
  }, [cameraOpen])

  const startCamera = async () => {
    if (!navigator.mediaDevices?.getUserMedia) {
      setAiQcError('Trình duyệt không hỗ trợ mở camera trực tiếp. Vui lòng dùng nút "Tải ảnh lên".')
      return
    }
    setAiQcError(null)
    setCameraStarting(true)
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } },
        audio: false,
      })
      streamRef.current = stream
      setCameraOpen(true)
    } catch (err) {
      const denied = err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError'
      setAiQcError(denied
        ? 'Trình duyệt đã chặn quyền truy cập camera. Hãy cấp quyền camera hoặc dùng nút "Tải ảnh lên".'
        : 'Không thể mở camera trên thiết bị này. Vui lòng kiểm tra thiết bị hoặc dùng nút "Tải ảnh lên".')
    } finally {
      setCameraStarting(false)
    }
  }

  const captureFromCamera = () => {
    const video = videoRef.current
    if (!video || !video.videoWidth || !video.videoHeight) {
      setAiQcError('Camera chưa sẵn sàng, vui lòng chờ 1 giây rồi chụp lại.')
      return
    }
    const canvas = document.createElement('canvas')
    canvas.width = video.videoWidth
    canvas.height = video.videoHeight
    const ctx = canvas.getContext('2d')
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
    canvas.toBlob((blob) => {
      if (!blob) {
        setAiQcError('Không chụp được ảnh từ camera, vui lòng thử lại.')
        return
      }
      stopCamera()
      const file = new File([blob], `qc-${Date.now()}.jpg`, { type: 'image/jpeg' })
      aiQcMutation.mutate(file)
    }, 'image/jpeg', 0.92)
  }

  const formatAiConclusion = (data) => {
    if (!data) return ''
    if (data.suggestedResult === 'PASS') return 'ĐẠT CHUẨN (Đủ điều kiện chuyển sơ chế)'
    return data.conclusion || 'KHÔNG ĐẠT (Yêu cầu phân loại lại)'
  }

  const formatAiNotes = (notes) =>
    String(notes ?? '')
      .replace(/duyệt xuất bán/gi, 'chuyển sang cơ sở sơ chế')
      .trim()

  const applyAiSuggestion = (data) => {
    if (!data) return
    const parts = [
      `Tổng ${data.totalFruits ?? 0} quả (Đạt: ${data.goodFruits ?? 0}, Lỗi: ${data.defectFruits ?? 0}, Tỷ lệ đạt: ${data.passRate ?? 0}%).`,
    ]
    const cleanNotes = formatAiNotes(data.notes)
    if (cleanNotes) parts.push(cleanNotes)
    const patch = { notes: parts.join(' ') }
    if ((data.totalFruits ?? 0) > 0 && data.suggestedResult) {
      patch.result = data.suggestedResult
    }
    form.setFieldsValue(patch)
  }

  const aiQcMutation = useMutation({
    mutationFn: (file) => inspectionsApi.analyzeAiQc(file),
    onSuccess: (data) => {
      const check = checkProductMismatch(modalBatchQuery.data?.productName, data?.fruitCounts)
      if (check.mismatched) {
        setAiQc(null)
        setAiQcError(check.message)
        message.error('Ảnh tải lên không khớp với sản phẩm của lô hàng.')
        return
      }
      setAiQc(data)
      setAiQcError(null)
      applyAiSuggestion(data)
      message.success('AI đã phân tích xong ảnh khay mẫu và điền sẵn gợi ý.')
    },
  })

  const pickAiQcFile = (file) => {
    stopCamera()
    if (!AI_QC_IMAGE_TYPES.includes(file.type)) setAiQcError('Chỉ chấp nhận ảnh JPG, PNG hoặc WEBP.')
    else if (file.size > CERT_FILE_MAX) setAiQcError('Ảnh kiểm định tối đa 10 MB.')
    else {
      setAiQcError(null)
      aiQcMutation.mutate(file)
    }
    return false
  }

  const pickCertFile = (file) => {
    if (!CERT_FILE_TYPES.includes(file.type)) setUploadError('Chỉ chấp nhận tệp PDF, JPG hoặc PNG.')
    else if (file.size > CERT_FILE_MAX) setUploadError('Tệp chứng nhận tối đa 10 MB.')
    else {
      setUploadError(null)
      uploadMutation.mutate(file)
    }
    return false
  }

  const changeBatch = (v) => {
    setBatchId(v ?? null)
    setInspPage(1)
    setCertPage(1)
  }

  const pendingTotal = pendingQuery.data?.totalCount ?? 0
  const inspTotal = inspQuery.data?.totalCount ?? 0
  const certTotal = certQuery.data?.totalCount ?? 0

  const batchColumn = {
    title: 'Lô hàng',
    dataIndex: 'batchId',
    width: 170,
    render: (id, row) => <Link to={`/batches/${id}`} style={{ fontWeight: 500 }}>{row.batchCode ?? `#${id}`}</Link>,
  }
  const productColumn = { title: 'Sản phẩm', dataIndex: 'productName', render: (v) => v || '—' }
  const orgColumn = { title: 'Tổ chức', dataIndex: 'organizationName', render: (v) => v || '—' }

  const inspColumns = [
    {
      title: 'Mã phiếu',
      dataIndex: 'inspectionId',
      width: 155,
      render: (id, r) => (
        <Typography.Text strong style={{ fontFamily: 'monospace', fontSize: 12 }}>
          {formatInspectionCode(id, r.createdAt)}
        </Typography.Text>
      ),
    },
    batchColumn,
    productColumn,
    orgColumn,
    {
      title: 'Kết quả',
      dataIndex: 'result',
      width: 120,
      render: (r) => <Tag color={RESULT_COLOR[r]}>{RESULT_LABEL[r] ?? r}</Tag>,
    },
    {
      title: 'Ghi chú',
      dataIndex: 'notes',
      ellipsis: { showTitle: false },
      render: (notes) =>
        notes ? (
          <Tooltip placement="topLeft" title={notes}>
            <span>{notes}</span>
          </Tooltip>
        ) : '—',
    },
    { title: 'Kiểm định viên', dataIndex: 'inspectorName', width: 150 },
    { title: 'Ngày', dataIndex: 'createdAt', width: 140, render: fmtDateTime },
    {
      title: 'Thao tác',
      width: 210,
      render: (_, r) => (
        <Space size="small">
          <Button size="small" onClick={() => setDetail(r)}>Chi tiết</Button>
          {r.result === 'PASS' && can(role, 'certificates.create') && (
            <Button size="small" type="primary" ghost onClick={() => openModal('certificate', { batchId: r.batchId, inspectionId: r.inspectionId })}>
              Cấp Chứng Nhận
            </Button>
          )}
          {r.result === 'FAIL' && can(role, 'recalls.manage') && (
            <Button
              size="small"
              danger
              onClick={() => openModal('recall', { batchId: r.batchId, severity: 'HIGH', reason: r.notes?.trim() || `Phiếu kiểm định ${formatInspectionCode(r.inspectionId, r.createdAt)} không đạt` })}
            >
              Thu hồi
            </Button>
          )}
        </Space>
      ),
    },
  ]

  const certColumns = [
    { title: 'Số chứng nhận', dataIndex: 'certificateNumber', width: 150, render: (v) => <Typography.Text strong>{v}</Typography.Text> },
    batchColumn,
    productColumn,
    orgColumn,
    { title: 'Loại', dataIndex: 'certificateType', width: 110, render: (v) => <Tag color="blue">{v}</Tag> },
    { title: 'Phiếu kiểm định', dataIndex: 'inspectionId', width: 120, render: (id) => (id ? formatInspectionCode(id) : '—') },
    {
      title: 'Trạng thái',
      dataIndex: 'status',
      width: 140,
      render: (s, c) => {
        const left = s === 'ACTIVE' ? daysUntil(c.expiresAt) : null
        return (
          <Space size={4} wrap>
            <Tag color={CERT_STATUS[s]?.color} style={{ marginInlineEnd: 0 }}>{CERT_STATUS[s]?.label ?? s}</Tag>
            {left != null && left >= 0 && left <= 30 && (
              <Tag color="orange" style={{ marginInlineEnd: 0 }}>Còn {left} ngày</Tag>
            )}
          </Space>
        )
      },
    },
    { title: 'Hiệu lực', width: 185, render: (_, c) => `${fmtDate(c.effectiveFrom)} – ${fmtDate(c.expiresAt)}` },
    { title: 'File', dataIndex: 'fileUrl', width: 70, render: (u) => (u ? <a href={assetUrl(u)} target="_blank" rel="noreferrer">Xem</a> : '—') },
    {
      title: 'Thao tác',
      width: 190,
      render: (_, c) =>
        c.status !== 'REVOKED' && can(role, 'certificates.manage') ? (
          <Space size="small">
            <Button size="small" onClick={() => openModal('validity', { validity: [dayjs(c.effectiveFrom), dayjs(c.expiresAt)] }, c)}>Sửa hiệu lực</Button>
            <Popconfirm
              title="Thu hồi chứng nhận này?"
              description="Không thể hoàn tác."
              okText="Thu hồi"
              okButtonProps={{ danger: true }}
              cancelText="Hủy"
              onConfirm={() => revokeMutation.mutateAsync(c.certificateId)}
            >
              <Button size="small" danger loading={revokeMutation.isPending && revokeMutation.variables === c.certificateId}>Thu hồi</Button>
            </Popconfirm>
          </Space>
        ) : null,
    },
  ]

  const pendingColumns = [
    {
      title: 'Lô hàng',
      dataIndex: 'batchCode',
      width: 170,
      render: (code, r) => <Link to={`/batches/${r.batchId}`} style={{ fontWeight: 500 }}>{code}</Link>,
    },
    productColumn,
    orgColumn,
    {
      title: 'Số lượng',
      dataIndex: 'quantity',
      align: 'right',
      width: 120,
      render: (q, r) => `${Number(q ?? 0).toLocaleString('vi-VN')} ${r.productUnit ?? 'kg'}`,
    },
    {
      title: 'Mùa vụ',
      dataIndex: 'seasonCode',
      width: 135,
      render: (code, r) => (r.seasonId ? <Link to={`/seasons/${r.seasonId}`}>{code ?? `#${r.seasonId}`}</Link> : '—'),
    },
    { title: 'Ngày tạo', dataIndex: 'createdAt', width: 140, render: fmtDateTime },
    {
      title: 'Trạng thái',
      dataIndex: 'status',
      width: 135,
      render: (s) => <Tag color={PENDING_STATUS[s]?.color}>{PENDING_STATUS[s]?.label ?? s}</Tag>,
    },
    {
      title: 'Thao tác',
      width: 110,
      render: (_, r) =>
        canInspect ? (
          <Button size="small" type="primary" onClick={() => openModal('inspection', { batchId: r.batchId })}>
            Kiểm định
          </Button>
        ) : null,
    },
  ]

  const pagination = (query, page, setPage, unit) => ({
    current: page,
    pageSize: PAGE_SIZE,
    total: query.data?.totalCount ?? 0,
    showSizeChanger: false,
    showTotal: (t) => `Tổng ${t} ${unit}`,
    onChange: setPage,
  })

  const type = modal?.type

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Space style={{ justifyContent: 'space-between', width: '100%' }} wrap>
        <Typography.Title level={4} style={{ margin: 0 }}>Kiểm định &amp; Chứng nhận</Typography.Title>
        <Space wrap size="small">
          <PermissionGate permission="inspections.create">
            <Button type="primary" onClick={() => openModal('inspection', { batchId: batchId ?? undefined })}>
              Tạo kiểm định
            </Button>
          </PermissionGate>
          <PermissionGate permission="certificates.create">
            <Button onClick={() => openModal('certificate', { batchId: batchId ?? undefined })}>
              Cấp chứng nhận
            </Button>
          </PermissionGate>
        </Space>
      </Space>

      <Row gutter={[12, 12]}>
        <Col xs={24} sm={8}>
          <Card size="small" hoverable onClick={() => setTab('pending')}>
            <Statistic
              title="Lô chờ kiểm định"
              value={pendingTotal}
              valueStyle={{ color: pendingTotal > 0 ? '#d97706' : '#15803d' }}
            />
          </Card>
        </Col>
        <Col xs={12} sm={8}>
          <Card size="small" hoverable onClick={() => setTab('inspections')}>
            <Statistic title="Tổng phiếu kiểm định" value={inspTotal} />
          </Card>
        </Col>
        <Col xs={12} sm={8}>
          <Card size="small" hoverable onClick={() => setTab('certificates')}>
            <Statistic title="Tổng chứng nhận" value={certTotal} valueStyle={{ color: '#2563eb' }} />
          </Card>
        </Col>
      </Row>

      <Card size="small">
        <Space wrap>
          {tab === 'pending' ? (
            <Input.Search
              allowClear
              placeholder="Tìm theo mã lô"
              style={{ width: 320 }}
              onSearch={(v) => { setPendingCode(v.trim()); setPendingPage(1) }}
            />
          ) : (
            <BatchSelect allowClear placeholder="Tất cả lô hàng (gõ mã để tìm)" style={{ width: 320 }} value={batchId} onChange={changeBatch} />
          )}
          {tab === 'inspections' && (
            <>
              <Select
                allowClear
                placeholder="Kết quả"
                style={{ width: 160 }}
                value={result}
                options={RESULT_OPTIONS}
                onChange={(v) => { setResult(v ?? null); setInspPage(1) }}
              />
              <DatePicker.RangePicker
                placeholder={['Từ ngày', 'Đến ngày']}
                format="DD/MM/YYYY"
                value={range}
                onChange={(v) => { setRange(v); setInspPage(1) }}
              />
            </>
          )}
          {tab === 'certificates' && (
            <Select
              allowClear
              placeholder="Trạng thái"
              style={{ width: 180 }}
              value={status}
              options={Object.entries(CERT_STATUS).map(([value, s]) => ({ value, label: s.label }))}
              onChange={(v) => { setStatus(v ?? null); setCertPage(1) }}
            />
          )}
        </Space>
      </Card>

      <Card size="small">
        <Tabs
          activeKey={tab}
          onChange={setTab}
          items={[
            {
              key: 'pending',
              label: (
                <Space size={6}>
                  <span>Chờ kiểm định</span>
                  {pendingTotal > 0 && <Badge count={pendingTotal} overflowCount={999} size="small" />}
                </Space>
              ),
              children: (
                <>
                  <ErrorAlert error={pendingQuery.error} />
                  <Table
                    rowKey="batchId"
                    size="small"
                    loading={pendingQuery.isFetching}
                    dataSource={pendingQuery.data?.items ?? []}
                    columns={pendingColumns}
                    scroll={{ x: 960 }}
                    locale={{ emptyText: 'Không có lô hàng nào đang chờ kiểm định' }}
                    pagination={pagination(pendingQuery, pendingPage, setPendingPage, 'lô')}
                  />
                </>
              ),
            },
            {
              key: 'inspections',
              label: `Kiểm định (${inspTotal})`,
              children: (
                <>
                  <ErrorAlert error={inspQuery.error} />
                  <Table
                    rowKey="inspectionId"
                    size="small"
                    loading={inspQuery.isFetching}
                    dataSource={inspQuery.data?.items ?? []}
                    columns={inspColumns}
                    scroll={{ x: 1050 }}
                    locale={{ emptyText: 'Chưa có phiếu kiểm định nào' }}
                    pagination={pagination(inspQuery, inspPage, setInspPage, 'phiếu')}
                  />
                </>
              ),
            },
            {
              key: 'certificates',
              label: `Chứng nhận (${certTotal})`,
              children: (
                <>
                  <ErrorAlert error={certQuery.error || revokeMutation.error} />
                  <Table
                    rowKey="certificateId"
                    size="small"
                    loading={certQuery.isFetching}
                    dataSource={certQuery.data?.items ?? []}
                    columns={certColumns}
                    scroll={{ x: 1180 }}
                    locale={{ emptyText: 'Chưa có chứng nhận nào' }}
                    pagination={pagination(certQuery, certPage, setCertPage, 'chứng nhận')}
                  />
                </>
              ),
            },
          ]}
        />
      </Card>

      <Drawer
        title={detail ? `Chi tiết phiếu kiểm định ${formatInspectionCode(detail.inspectionId, detail.createdAt)}` : 'Chi tiết kiểm định'}
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        width={480}
      >
        {detail && (
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <Descriptions bordered column={1} size="small">
              <Descriptions.Item label="Lô hàng">
                <Link to={`/batches/${detail.batchId}`} style={{ fontWeight: 500 }}>
                  {detail.batchCode ?? `#${detail.batchId}`}
                </Link>
              </Descriptions.Item>
              <Descriptions.Item label="Sản phẩm">{detail.productName || '—'}</Descriptions.Item>
              <Descriptions.Item label="Tổ chức">{detail.organizationName || '—'}</Descriptions.Item>
              <Descriptions.Item label="Kết quả">
                <Tag color={RESULT_COLOR[detail.result]}>{RESULT_LABEL[detail.result] ?? detail.result}</Tag>
              </Descriptions.Item>
              <Descriptions.Item label="Kiểm định viên">{detail.inspectorName || '—'}</Descriptions.Item>
              <Descriptions.Item label="Thời gian">{fmtDateTime(detail.createdAt)}</Descriptions.Item>
              <Descriptions.Item label="Ghi chú">
                <Typography.Paragraph style={{ marginBottom: 0, whiteSpace: 'pre-wrap' }}>
                  {detail.notes || '—'}
                </Typography.Paragraph>
              </Descriptions.Item>
            </Descriptions>
            <Space wrap>
              <Link to={`/batches/${detail.batchId}`}>
                <Button>Xem chi tiết lô hàng</Button>
              </Link>
              {detail.result === 'PASS' && can(role, 'certificates.create') && (
                <Button
                  type="primary"
                  onClick={() => {
                    const d = detail
                    setDetail(null)
                    openModal('certificate', { batchId: d.batchId, inspectionId: d.inspectionId })
                  }}
                >
                  Cấp chứng nhận
                </Button>
              )}
              {detail.result === 'FAIL' && can(role, 'recalls.manage') && (
                <Button
                  danger
                  onClick={() => {
                    const d = detail
                    setDetail(null)
                    openModal('recall', { batchId: d.batchId, severity: 'HIGH', reason: d.notes?.trim() || `Phiếu kiểm định ${formatInspectionCode(d.inspectionId, d.createdAt)} không đạt` })
                  }}
                >
                  Tạo lệnh thu hồi
                </Button>
              )}
            </Space>
          </Space>
        )}
      </Drawer>

      <Modal
        title={MODAL_TITLE[type]}
        open={modal !== null}
        onCancel={() => { stopCamera(); setModal(null); setAiQc(null); setAiQcError(null) }}
        onOk={() => form.submit()}
        okText={MODAL_OK_TEXT[type] ?? 'Lưu'}
        okButtonProps={{ danger: type === 'recall', disabled: aiQcMutation.isPending }}
        cancelText="Hủy"
        confirmLoading={saveMutation.isPending}
        width={type === 'inspection' ? 680 : 560}
        destroyOnHidden
      >
        <ErrorAlert error={saveMutation.error} />
        <Form
          form={form}
          layout="vertical"
          onValuesChange={(changed) => {
            if ('batchId' in changed) {
              form.setFieldValue('inspectionId', undefined)
              setAiQc(null)
              setAiQcError(null)
            }
          }}
          onFinish={(v) => saveMutation.mutate({ type, v, target: modal?.target })}
        >
          {type === 'validity' ? (
            <Typography.Paragraph>Chứng nhận <b>{modal.target?.certificateNumber}</b> · lô {modal.target?.batchCode ?? `#${modal.target?.batchId}`}</Typography.Paragraph>
          ) : (
            <Form.Item name="batchId" label="Lô hàng" rules={[{ required: true, message: 'Vui lòng chọn lô hàng' }]}>
              <BatchSelect placeholder="Gõ mã lô để tìm" />
            </Form.Item>
          )}

          {type === 'inspection' && (
            <>
              <BatchSummary batchId={formBatchId} />

              <Card
                size="small"
                className="mb-4"
                style={{ background: '#f6ffed', borderColor: '#b7eb8f' }}
                title={
                  <Space size={6}>
                    <RobotOutlined style={{ color: '#15803d' }} />
                    <span>Kiểm định ngoại quan bằng AI (tùy chọn)</span>
                  </Space>
                }
                extra={
                  <Space size={6} wrap>
                    <Button
                      size="small"
                      type="primary"
                      ghost
                      icon={<CameraOutlined />}
                      loading={cameraStarting}
                      disabled={aiQcMutation.isPending}
                      onClick={cameraOpen ? stopCamera : startCamera}
                    >
                      {cameraOpen ? 'Đóng camera' : 'Chụp ảnh'}
                    </Button>
                    <Upload accept=".jpg,.jpeg,.png,.webp" showUploadList={false} beforeUpload={pickAiQcFile} disabled={aiQcMutation.isPending}>
                      <Button size="small" icon={<UploadOutlined />} loading={aiQcMutation.isPending}>
                        Tải ảnh lên
                      </Button>
                    </Upload>
                  </Space>
                }
              >
                {!aiQc && !cameraOpen && !aiQcMutation.isPending && !aiQcError && !aiQcMutation.error && (
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    Chụp ảnh trực tiếp hoặc tải ảnh khay quả mẫu (JPG/PNG/WEBP, tối đa 10 MB). AI sẽ đếm số quả đạt/lỗi, khoanh vùng quả hỏng và đề xuất kết luận kiểm định.
                  </Typography.Text>
                )}

                {cameraOpen && (
                  <div className="mb-3">
                    <div style={{ position: 'relative', borderRadius: 8, overflow: 'hidden', background: '#000', textAlign: 'center' }}>
                      <video
                        ref={videoRef}
                        autoPlay
                        playsInline
                        muted
                        style={{ width: '100%', maxHeight: 300, objectFit: 'contain', display: 'block' }}
                      />
                    </div>
                    <div className="mt-2 flex justify-center gap-2">
                      <Button type="primary" icon={<CameraOutlined />} onClick={captureFromCamera}>
                        Chụp &amp; phân tích
                      </Button>
                      <Button onClick={stopCamera}>Hủy camera</Button>
                    </div>
                  </div>
                )}

                {aiQcMutation.isPending && (
                  <div className="py-4 text-center">
                    <Spin />
                    <div className="mt-2 text-xs text-gray-600">AI đang nhận diện và phân tích ảnh khay mẫu...</div>
                  </div>
                )}

                {aiQcError && <Alert className="mt-2" type="error" showIcon message={aiQcError} />}
                {aiQcMutation.error && <Alert className="mt-2" type="error" showIcon message={parseError(aiQcMutation.error).messages.join(' | ')} />}

                {aiQc && !aiQcMutation.isPending && (
                  <Space direction="vertical" size="small" style={{ width: '100%' }}>
                    <Alert
                      type={aiQc.suggestedResult === 'PASS' ? 'success' : 'error'}
                      showIcon
                      message={
                        <strong>{formatAiConclusion(aiQc)}</strong>
                      }
                      description="Kết quả AI chỉ mang tính đề xuất — Kiểm định viên xem lại ảnh khoanh vùng và điều chỉnh kết quả/ghi chú bên dưới trước khi lưu."
                    />

                    <Row gutter={[8, 8]}>
                      <Col span={6}>
                        <Card size="small" styles={{ body: { padding: '8px 10px' } }}>
                          <Statistic title="Tổng mẫu" value={aiQc.totalFruits ?? 0} valueStyle={{ fontSize: 18 }} />
                        </Card>
                      </Col>
                      <Col span={6}>
                        <Card size="small" styles={{ body: { padding: '8px 10px' } }}>
                          <Statistic title="Đạt chuẩn" value={aiQc.goodFruits ?? 0} valueStyle={{ fontSize: 18, color: '#15803d' }} />
                        </Card>
                      </Col>
                      <Col span={6}>
                        <Card size="small" styles={{ body: { padding: '8px 10px' } }}>
                          <Statistic title="Quả lỗi" value={aiQc.defectFruits ?? 0} valueStyle={{ fontSize: 18, color: '#cf1322' }} />
                        </Card>
                      </Col>
                      <Col span={6}>
                        <Card size="small" styles={{ body: { padding: '8px 10px' } }}>
                          <Statistic
                            title="Tỷ lệ đạt"
                            value={aiQc.passRate ?? 0}
                            suffix="%"
                            valueStyle={{ fontSize: 18, color: aiQc.suggestedResult === 'PASS' ? '#15803d' : '#cf1322' }}
                          />
                        </Card>
                      </Col>
                    </Row>

                    {(Object.keys(aiQc.fruitCounts ?? {}).length > 0 || Object.keys(aiQc.defectCounts ?? {}).length > 0) && (
                      <Space wrap size={[4, 4]}>
                        {Object.entries(aiQc.fruitCounts ?? {}).map(([name, cnt]) => (
                          <Tag key={`f-${name}`} color="blue">{name}: {cnt} quả</Tag>
                        ))}
                        {Object.entries(aiQc.defectCounts ?? {}).map(([name, cnt]) => (
                          <Tag key={`d-${name}`} color="red">Lỗi {name}: {cnt} quả</Tag>
                        ))}
                      </Space>
                    )}

                    {(aiQc.annotatedImageBase64 || aiQc.annotatedImageUrl) && (
                      <div className="text-center">
                        <Image
                          src={aiQc.annotatedImageBase64 ? `data:image/jpeg;base64,${aiQc.annotatedImageBase64}` : assetUrl(aiQc.annotatedImageUrl)}
                          alt="Ảnh biên bản kiểm định AI"
                          style={{ maxHeight: 280, objectFit: 'contain', borderRadius: 6, border: '1px solid #d9d9d9' }}
                        />
                      </div>
                    )}

                    <Space wrap>
                      <Button size="small" onClick={() => applyAiSuggestion(aiQc)}>Áp dụng lại gợi ý AI</Button>
                      <Button size="small" type="text" danger onClick={() => { setAiQc(null); aiQcMutation.reset() }}>Xóa kết quả AI</Button>
                    </Space>
                  </Space>
                )}
              </Card>

              <Form.Item name="result" label="Kết quả kiểm định" rules={[{ required: true, message: 'Vui lòng chọn kết quả' }]}>
                <Select placeholder="Chọn kết quả" options={RESULT_OPTIONS} />
              </Form.Item>
              <Form.Item name="notes" label="Ghi chú kiểm định">
                <Input.TextArea rows={3} placeholder="VD: Mẫu đạt tiêu chuẩn VietGAP, không phát hiện dư lượng thuốc BVTV..." />
              </Form.Item>
            </>
          )}

          {type === 'recall' && (
            <>
              <Form.Item name="severity" label="Mức độ nghiêm trọng" rules={[{ required: true, message: 'Vui lòng chọn mức độ' }]}>
                <Select placeholder="Chọn mức độ" options={SEVERITIES} />
              </Form.Item>
              <Form.Item name="reason" label="Lý do thu hồi" rules={[{ required: true, whitespace: true, message: 'Vui lòng nhập lý do' }]}>
                <Input.TextArea rows={3} placeholder="Nhập lý do thu hồi..." />
              </Form.Item>
            </>
          )}

          {type === 'certificate' && (
            <>
              <Form.Item name="inspectionId" label="Kiểm định liên quan">
                <Select
                  allowClear
                  placeholder="Chọn phiếu kiểm định (tùy chọn)"
                  disabled={!formBatchId}
                  loading={modalInspQuery.isLoading}
                  options={(modalInspQuery.data?.items ?? []).map((i) => ({
                    value: i.inspectionId,
                    label: `${formatInspectionCode(i.inspectionId, i.createdAt)} · ${RESULT_LABEL[i.result] ?? i.result} · ${fmtDate(i.createdAt)}`,
                  }))}
                />
              </Form.Item>
              <Form.Item name="certificateType" label="Loại chứng nhận" rules={[{ required: true, whitespace: true, message: 'Nhập loại chứng nhận' }, { max: 100 }]}>
                <AutoComplete placeholder="VietGAP, GlobalGAP, Organic..." options={CERT_TYPES} />
              </Form.Item>
              <Form.Item name="certificateNumber" label="Số chứng nhận" rules={[{ required: true, whitespace: true, message: 'Nhập số chứng nhận' }, { max: 100 }]}>
                <Input placeholder="VD: VG-2026-001" />
              </Form.Item>
            </>
          )}

          {(type === 'certificate' || type === 'validity') && (
            <Form.Item name="validity" label="Thời hạn hiệu lực" rules={[{ required: true, message: 'Chọn thời hạn hiệu lực' }]}>
              <DatePicker.RangePicker placeholder={['Ngày hiệu lực', 'Ngày hết hạn']} format="DD/MM/YYYY" style={{ width: '100%' }} />
            </Form.Item>
          )}

          {type === 'certificate' && (
            <Form.Item label="File chứng nhận" required>
              <Space.Compact style={{ width: '100%' }}>
                <Form.Item name="fileUrl" noStyle rules={[{ required: true, whitespace: true, message: 'Tải tệp lên hoặc nhập URL' }, fileUrlRule, { max: 500 }]}>
                  <Input placeholder="Tải tệp lên hoặc dán URL https://..." />
                </Form.Item>
                <Upload accept=".pdf,.jpg,.jpeg,.png" showUploadList={false} beforeUpload={pickCertFile}>
                  <Button loading={uploadMutation.isPending}>Tải lên</Button>
                </Upload>
              </Space.Compact>
              <Typography.Text type="secondary" style={{ fontSize: 12 }}>PDF, JPG hoặc PNG, tối đa 10 MB</Typography.Text>
              {uploadError && <Alert style={{ marginTop: 8 }} type="error" showIcon message={uploadError} />}
              {uploadMutation.error && <Alert style={{ marginTop: 8 }} type="error" showIcon message={parseError(uploadMutation.error).messages.join(' | ')} />}
            </Form.Item>
          )}
        </Form>
      </Modal>
    </Space>
  )
}
