import { useCallback, useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert, App as AntApp, Button, Card, DatePicker, Descriptions, Empty, Form, Image, Input, InputNumber, Modal, Select, Space, Spin, Steps,
  Table, Tabs, Tag, Timeline, Typography, Upload,
} from 'antd'
import { AudioOutlined, RobotOutlined, StopOutlined } from '@ant-design/icons'
import dayjs from 'dayjs'
import { useSelector } from 'react-redux'
import { Link, useParams } from 'react-router-dom'
import { can, canCreateBatch } from '../../config/permissions'
import { parseError } from '../../utils/errorHandler'
import { batchesApi } from '../batches/api'
import { fmtDateOnly, gradeInfo } from '../batches/qualityGrade'
import { seasonsApi } from './api'
import SeasonFormModal from './SeasonFormModal'
import {
  ACTIVITY_TYPES, EDITABLE_STATUSES, LOGGABLE_STATUSES, MATERIAL_ACTIVITIES, NEXT_STATUSES, OPEN_STATUSES, SEASON_STATUS,
  activityLabel, activityOptions, blank, fmtDate, statusLabel, toDateStr,
} from './constants'

const DATE_FORMAT = 'DD/MM/YYYY'
const MAX_IMAGE_BYTES = 5 * 1024 * 1024
const LIFECYCLE_STEPS = ['PLANNED', 'GROWING', 'HARVESTED', 'CLOSED']

function ErrorAlert({ error }) {
  if (!error) return null
  return <Alert className="mb-4" type="error" showIcon message={parseError(error).messages.join(' | ')} />
}

function StatusModal({ season, logs = [], target, loading, error, onCancel, onSubmit }) {
  const [form] = Form.useForm()
  const isHarvest = target === 'HARVESTED'

  const harvestLogDate = logs
    .filter((l) => l.activityType === 'HARVESTING' && l.activityDate)
    .reduce((max, l) => {
      const d = dayjs(l.activityDate)
      return !max || d.isAfter(max, 'day') ? d : max
    }, null)

  const minHarvestDate = (() => {
    const start = season?.startDate ? dayjs(season.startDate) : null
    if (harvestLogDate && start) return harvestLogDate.isAfter(start, 'day') ? harvestLogDate : start
    return harvestLogDate || start
  })()

  useEffect(() => {
    if (!target) return
    form.resetFields()
    if (target === 'HARVESTED') {
      form.setFieldsValue({ actualHarvestDate: harvestLogDate ?? dayjs() })
    }
  }, [target, form, harvestLogDate])

  const handleOk = async () => {
    const v = await form.validateFields()
    onSubmit({
      status: target,
      actualHarvestDate: isHarvest ? toDateStr(v.actualHarvestDate) : undefined,
      actualYieldKg: isHarvest ? v.actualYieldKg ?? undefined : undefined,
    })
  }

  return (
    <Modal
      open={Boolean(target)}
      title={`Chuyển sang "${statusLabel(target)}"`}
      okText="Xác nhận"
      cancelText="Hủy"
      okButtonProps={{ danger: target === 'CANCELLED' }}
      confirmLoading={loading}
      onOk={handleOk}
      onCancel={onCancel}
      destroyOnHidden
    >
      <ErrorAlert error={error} />
      {target === 'GROWING' && (
        <Alert
          type="info"
          showIcon
          message="Bắt đầu canh tác mùa vụ"
          description="Sau khi chuyển sang Đang canh tác, bạn sẽ không thể thay đổi ngày bắt đầu mùa vụ."
        />
      )}
      {target === 'CANCELLED' && (
        <Alert
          type="error"
          showIcon
          message="Xác nhận hủy mùa vụ?"
          description="Mùa vụ đã hủy sẽ không thể ghi thêm nhật ký hoặc chuyển trạng thái nữa."
        />
      )}
      {target === 'CLOSED' && (
        <Alert
          type="warning"
          showIcon
          message="Xác nhận đóng mùa vụ?"
          description="Mùa vụ đã đóng sẽ không thể ghi thêm nhật ký và không thể tạo thêm lô hàng mới từ mùa vụ này."
        />
      )}
      {isHarvest && (
        <Form form={form} layout="vertical" initialValues={{ actualHarvestDate: dayjs() }}>
          {season?.safeHarvestDate && (
            <Alert
              className="mb-4"
              type="warning"
              showIcon
              message={`Thời gian cách ly thuốc BVTV: chỉ được thu hoạch từ ngày ${fmtDate(season.safeHarvestDate)}.`}
            />
          )}
          <Form.Item
            name="actualHarvestDate"
            label="Ngày thu hoạch thực tế"
            extra={harvestLogDate ? `Phải từ ngày sự kiện Thu hoạch (${harvestLogDate.format(DATE_FORMAT)}) trở đi.` : undefined}
            rules={[
              { required: true, message: 'Vui lòng chọn ngày thu hoạch' },
              {
                validator: (_, value) => {
                  if (!value || !minHarvestDate || !value.isBefore(minHarvestDate, 'day')) return Promise.resolve()
                  return Promise.reject(new Error(`Ngày thu hoạch thực tế phải từ ${minHarvestDate.format(DATE_FORMAT)} trở đi`))
                },
              },
            ]}
          >
            <DatePicker
              style={{ width: '100%' }}
              format={DATE_FORMAT}
              placeholder="Chọn ngày"
              disabledDate={(d) => Boolean(d && minHarvestDate && d.isBefore(minHarvestDate, 'day'))}
            />
          </Form.Item>
          <Form.Item
            name="actualYieldKg"
            label="Sản lượng thực tế (kg)"
            extra={season?.expectedYieldKg != null ? `Sản lượng dự kiến ban đầu: ${Number(season.expectedYieldKg).toLocaleString('vi-VN')} kg.` : undefined}
          >
            <InputNumber
              style={{ width: '100%' }}
              min={0}
              max={1000000000}
              parser={(v) => (v ? v.replace(/,/g, '.') : '')}
              placeholder="Nhập sản lượng thu hoạch thực tế"
            />
          </Form.Item>
        </Form>
      )}
    </Modal>
  )
}

function pickRecorderMime() {
  if (typeof MediaRecorder === 'undefined' || !MediaRecorder.isTypeSupported) return { mimeType: '', ext: '.webm' }
  const candidates = [
    { mimeType: 'audio/webm;codecs=opus', ext: '.webm' },
    { mimeType: 'audio/webm', ext: '.webm' },
    { mimeType: 'audio/mp4', ext: '.m4a' },
    { mimeType: 'audio/ogg;codecs=opus', ext: '.ogg' },
  ]
  return candidates.find((c) => MediaRecorder.isTypeSupported(c.mimeType)) ?? { mimeType: '', ext: '.webm' }
}

function inferDateFromTimeText(timeText) {
  if (!timeText) return null
  const lower = timeText.toLowerCase()
  if (lower.includes('hôm kia')) return dayjs().subtract(2, 'day')
  if (lower.includes('hôm qua')) return dayjs().subtract(1, 'day')
  if (/(hôm nay|sáng nay|trưa nay|chiều nay|tối nay)/.test(lower)) return dayjs()
  const m = lower.match(/(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?/)
  if (m) {
    const day = Number(m[1])
    const month = Number(m[2]) - 1
    const year = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : dayjs().year()
    const parsed = dayjs(new Date(year, month, day))
    if (parsed.isValid() && parsed.date() === day && parsed.month() === month) return parsed
  }
  return null
}

function formatDuration(sec) {
  const m = String(Math.floor(sec / 60)).padStart(2, '0')
  const s = String(sec % 60).padStart(2, '0')
  return `${m}:${s}`
}

function LogModal({ open, logs = [], loading, error, onCancel, onSubmit }) {
  const { message } = AntApp.useApp()
  const [form] = Form.useForm()
  const activityType = Form.useWatch('activityType', form)
  const hasMaterial = MATERIAL_ACTIVITIES.includes(activityType)

  const latestOtherDate = logs
    .filter((l) => l.activityType !== 'HARVESTING' && l.activityDate)
    .reduce((max, l) => {
      const d = dayjs(l.activityDate)
      return !max || d.isAfter(max, 'day') ? d : max
    }, null)

  const earliestHarvestDate = logs
    .filter((l) => l.activityType === 'HARVESTING' && l.activityDate)
    .reduce((min, l) => {
      const d = dayjs(l.activityDate)
      return !min || d.isBefore(min, 'day') ? d : min
    }, null)

  const [aiText, setAiText] = useState('')
  const [aiResult, setAiResult] = useState(null)
  const [aiError, setAiError] = useState(null)
  const [recording, setRecording] = useState(false)
  const [recordSeconds, setRecordSeconds] = useState(0)

  const recorderRef = useRef(null)
  const streamRef = useRef(null)
  const chunksRef = useRef([])
  const timerRef = useRef(null)
  const shouldAnalyzeRef = useRef(false)

  const cleanupRecorder = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = null
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop())
      streamRef.current = null
    }
    recorderRef.current = null
    setRecording(false)
    setRecordSeconds(0)
  }, [])

  const cancelRecording = useCallback(() => {
    shouldAnalyzeRef.current = false
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try { recorderRef.current.stop() } catch { /* ignore */ }
    }
    cleanupRecorder()
  }, [cleanupRecorder])

  const applyAiResult = useCallback((data) => {
    if (!data) return
    const patch = {}
    if (data.activityType && ACTIVITY_TYPES[data.activityType]) {
      patch.activityType = data.activityType
    }
    const baseDesc = (data.summary || data.normalizedText || data.transcript || '').trim()
    if (baseDesc) {
      const hasLoc = data.location && !baseDesc.toLowerCase().includes(data.location.toLowerCase())
      patch.description = hasLoc ? `${baseDesc} (${data.location})` : baseDesc
    }
    const inferredDate = inferDateFromTimeText(data.timeText)
    if (inferredDate) {
      patch.activityDate = inferredDate
    }
    if (MATERIAL_ACTIVITIES.includes(data.activityType)) {
      if (data.materialName) patch.materialName = data.materialName
      if (data.materialQuantity != null) patch.materialQuantity = data.materialQuantity
      if (data.materialUnit) patch.materialUnit = data.materialUnit
    }
    form.setFieldsValue(patch)
  }, [form])

  const aiDiaryMutation = useMutation({
    mutationFn: ({ mode, text, file, filename }) =>
      mode === 'voice' ? seasonsApi.aiDiaryVoice(file, filename) : seasonsApi.aiDiaryText(text),
    onSuccess: (data) => {
      setAiResult(data)
      setAiError(null)
      applyAiResult(data)
      message.success('AI đã trích xuất và điền sẵn nhật ký — vui lòng kiểm tra trước khi lưu.')
    },
  })

  useEffect(() => {
    if (open) {
      form.resetFields()
      setAiText('')
      setAiResult(null)
      setAiError(null)
      aiDiaryMutation.reset()
    } else {
      cancelRecording()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, form, cancelRecording])

  useEffect(() => () => cancelRecording(), [cancelRecording])

  const startRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setAiError('Trình duyệt không hỗ trợ ghi âm trực tiếp. Vui lòng nhập văn bản bên dưới.')
      return
    }
    setAiError(null)
    aiDiaryMutation.reset()
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const { mimeType, ext } = pickRecorderMime()
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream)
      streamRef.current = stream
      recorderRef.current = recorder
      chunksRef.current = []
      shouldAnalyzeRef.current = false

      recorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data)
      }
      recorder.onstop = () => {
        const shouldSend = shouldAnalyzeRef.current
        const blobType = recorder.mimeType || mimeType || 'audio/webm'
        const chunks = chunksRef.current
        chunksRef.current = []
        cleanupRecorder()
        if (!shouldSend || !chunks.length) return
        const blob = new Blob(chunks, { type: blobType })
        if (blob.size === 0) {
          setAiError('Không thu được âm thanh. Vui lòng thử ghi âm lại.')
          return
        }
        const filename = `diary-${Date.now()}${ext}`
        aiDiaryMutation.mutate({ mode: 'voice', file: blob, filename })
      }

      recorder.start(250)
      setRecording(true)
      setRecordSeconds(0)
      timerRef.current = setInterval(() => setRecordSeconds((s) => s + 1), 1000)
    } catch (err) {
      cleanupRecorder()
      const denied = err?.name === 'NotAllowedError' || err?.name === 'PermissionDeniedError'
      setAiError(denied
        ? 'Trình duyệt đã chặn quyền micro. Hãy cấp quyền micro hoặc nhập văn bản bên dưới.'
        : 'Không thể mở micro trên thiết bị này. Vui lòng kiểm tra thiết bị hoặc nhập văn bản.')
    }
  }

  const stopAndAnalyze = () => {
    shouldAnalyzeRef.current = true
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop()
    } else {
      cleanupRecorder()
    }
  }

  const handleAnalyzeText = () => {
    const trimmed = aiText.trim()
    if (!trimmed) {
      setAiError('Vui lòng nhập câu mô tả công việc để AI phân tích.')
      return
    }
    setAiError(null)
    aiDiaryMutation.mutate({ mode: 'text', text: trimmed })
  }

  const handleClose = () => {
    cancelRecording()
    onCancel()
  }

  const handleOk = async () => {
    const v = await form.validateFields()
    onSubmit({
      activityType: v.activityType,
      activityDate: toDateStr(v.activityDate),
      description: v.description.trim(),
      materialName: hasMaterial ? blank(v.materialName) : undefined,
      materialQuantity: hasMaterial ? v.materialQuantity : undefined,
      materialUnit: hasMaterial ? blank(v.materialUnit) : undefined,
      preHarvestIntervalDays: activityType === 'PEST_CONTROL' ? v.preHarvestIntervalDays : undefined,
      image: v.image?.[0]?.originFileObj,
    })
  }

  return (
    <Modal
      open={open}
      title="Ghi nhật ký canh tác"
      okText="Lưu nhật ký"
      cancelText="Hủy"
      okButtonProps={{ disabled: aiDiaryMutation.isPending || recording }}
      confirmLoading={loading}
      onOk={handleOk}
      onCancel={handleClose}
      width={680}
      destroyOnHidden
    >
      <ErrorAlert error={error} />

      <Card
        size="small"
        className="mb-4"
        style={{ background: '#f6ffed', borderColor: '#b7eb8f' }}
        title={
          <Space size={6}>
            <RobotOutlined style={{ color: '#15803d' }} />
            <span>Ghi nhanh bằng AI (Giọng nói / Văn bản)</span>
          </Space>
        }
        extra={
          <Space size={6} wrap>
            {recording ? (
              <>
                <Button size="small" type="primary" danger icon={<StopOutlined />} onClick={stopAndAnalyze}>
                  Dừng &amp; phân tích ({formatDuration(recordSeconds)})
                </Button>
                <Button size="small" onClick={cancelRecording}>Hủy ghi</Button>
              </>
            ) : (
              <Button
                size="small"
                type="primary"
                ghost
                icon={<AudioOutlined />}
                disabled={aiDiaryMutation.isPending}
                onClick={startRecording}
              >
                Ghi âm
              </Button>
            )}
          </Space>
        }
      >
        {recording && (
          <Alert
            className="mb-2"
            type="error"
            showIcon
            message={`Đang ghi âm (${formatDuration(recordSeconds)})... Hãy nói rõ công việc, vật tư, liều lượng rồi bấm "Dừng & phân tích".`}
          />
        )}

        <Space.Compact style={{ width: '100%' }}>
          <Input
            value={aiText}
            onChange={(e) => setAiText(e.target.value)}
            onPressEnter={handleAnalyzeText}
            disabled={recording || aiDiaryMutation.isPending}
            placeholder="Hoặc nhập tự nhiên: VD: Sáng nay phun 2 bình thuốc sâu sinh học cho luống cà chua A6..."
          />
          <Button
            type="primary"
            icon={<RobotOutlined />}
            loading={aiDiaryMutation.isPending}
            disabled={recording}
            onClick={handleAnalyzeText}
          >
            Phân tích AI
          </Button>
        </Space.Compact>

        {aiDiaryMutation.isPending && (
          <div className="py-3 text-center">
            <Spin size="small" />
            <span className="ml-2 text-xs text-gray-600">AI đang nhận dạng và bóc tách thông tin nhật ký...</span>
          </div>
        )}

        {aiError && <Alert className="mt-2" type="error" showIcon message={aiError} />}
        {aiDiaryMutation.error && (
          <Alert className="mt-2" type="error" showIcon message={parseError(aiDiaryMutation.error).messages.join(' | ')} />
        )}

        {aiResult && !aiDiaryMutation.isPending && (
          <div className="mt-2 pt-2" style={{ borderTop: '1px dashed #b7eb8f' }}>
            {aiResult.transcript && (
              <Typography.Paragraph style={{ marginBottom: 6, fontSize: 12 }} type="secondary">
                <strong>Nội dung ghi âm:</strong> “{aiResult.transcript}”
              </Typography.Paragraph>
            )}
            <Space wrap size={[4, 4]}>
              <Tag color={ACTIVITY_TYPES[aiResult.activityType]?.color || 'green'}>
                {activityLabel(aiResult.activityType)}
              </Tag>
              {aiResult.materialName && <Tag color="blue">Vật tư: {aiResult.materialName}</Tag>}
              {aiResult.dosage && <Tag color="purple">Liều lượng: {aiResult.dosage}</Tag>}
              {aiResult.location && <Tag>Vị trí: {aiResult.location}</Tag>}
              {aiResult.timeText && <Tag>Thời gian: {aiResult.timeText}</Tag>}
            </Space>
            {aiResult.activityType === 'PEST_CONTROL' && (
              <Typography.Text type="warning" style={{ display: 'block', fontSize: 12, marginTop: 6 }}>
                Vui lòng kiểm tra và nhập thêm <strong>Thời gian cách ly (ngày)</strong> bên dưới trước khi lưu.
              </Typography.Text>
            )}
          </div>
        )}
      </Card>

      <Form form={form} layout="vertical" initialValues={{ activityDate: dayjs() }}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4">
          <Form.Item name="activityType" label="Hoạt động" rules={[{ required: true, message: 'Vui lòng chọn hoạt động' }]}>
            <Select placeholder="Chọn loại hoạt động" options={activityOptions} />
          </Form.Item>
          <Form.Item
            name="activityDate"
            label="Ngày thực hiện"
            rules={[
              { required: true, message: 'Vui lòng chọn ngày' },
              {
                validator: (_, value) => {
                  if (!value) return Promise.resolve()
                  if (activityType === 'HARVESTING' && latestOtherDate && value.isBefore(latestOtherDate, 'day')) {
                    return Promise.reject(new Error(`Ngày thu hoạch phải từ ${latestOtherDate.format(DATE_FORMAT)} trở đi (sau các hoạt động khác)`))
                  }
                  if (activityType && activityType !== 'HARVESTING' && earliestHarvestDate && value.isAfter(earliestHarvestDate, 'day')) {
                    return Promise.reject(new Error(`Không thể ghi hoạt động khác sau ngày thu hoạch (${earliestHarvestDate.format(DATE_FORMAT)})`))
                  }
                  return Promise.resolve()
                },
              },
            ]}
          >
            <DatePicker
              style={{ width: '100%' }}
              format={DATE_FORMAT}
              placeholder="Chọn ngày"
              disabledDate={(d) => {
                if (!d) return false
                if (activityType === 'HARVESTING' && latestOtherDate) return d.isBefore(latestOtherDate, 'day')
                if (activityType && activityType !== 'HARVESTING' && earliestHarvestDate) return d.isAfter(earliestHarvestDate, 'day')
                return false
              }}
            />
          </Form.Item>
        </div>
        <Form.Item
          name="description"
          label="Mô tả công việc"
          rules={[{ required: true, whitespace: true, message: 'Vui lòng nhập mô tả hoạt động' }]}
        >
          <Input.TextArea rows={3} placeholder="VD: Bón thúc đợt 1 quanh tán cây, tưới giữ ẩm sau khi bón..." />
        </Form.Item>
        {hasMaterial && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-x-4">
            <Form.Item
              name="materialName"
              label="Tên vật tư"
              rules={[{ required: true, whitespace: true, message: 'Nhập tên vật tư' }]}
            >
              <Input placeholder="VD: Phân hữu cơ NPK" />
            </Form.Item>
            <Form.Item name="materialQuantity" label="Số lượng">
              <InputNumber
                style={{ width: '100%' }}
                min={0}
                parser={(v) => (v ? v.replace(/,/g, '.') : '')}
                placeholder="VD: 20"
              />
            </Form.Item>
            <Form.Item name="materialUnit" label="Đơn vị">
              <Input placeholder="kg, lít, gói..." />
            </Form.Item>
          </div>
        )}
        {activityType === 'PEST_CONTROL' && (
          <Form.Item
            name="preHarvestIntervalDays"
            label="Thời gian cách ly (ngày)"
            extra="Hệ thống sẽ chặn thu hoạch trước khi hết thời gian cách ly."
            rules={[{ required: true, message: 'Vui lòng nhập số ngày cách ly' }]}
          >
            <InputNumber style={{ width: '100%' }} min={0} max={365} precision={0} placeholder="VD: 14" />
          </Form.Item>
        )}
        <Form.Item
          name="image"
          label="Ảnh minh chứng (JPG/PNG, tối đa 5 MB)"
          valuePropName="fileList"
          getValueFromEvent={(e) => e?.fileList}
          rules={[
            {
              validator: (_, list) => {
                const f = list?.[0]?.originFileObj
                if (!f) return Promise.resolve()
                if (!['image/jpeg', 'image/png'].includes(f.type)) return Promise.reject(new Error('Chỉ chấp nhận JPG hoặc PNG'))
                if (f.size > MAX_IMAGE_BYTES) return Promise.reject(new Error('Ảnh vượt quá 5 MB'))
                return Promise.resolve()
              },
            },
          ]}
        >
          <Upload beforeUpload={() => false} maxCount={1} accept=".jpg,.jpeg,.png" listType="picture">
            <Button>Chọn ảnh</Button>
          </Upload>
        </Form.Item>
      </Form>
    </Modal>
  )
}

export default function SeasonDetailPage() {
  const { seasonId } = useParams()
  const qc = useQueryClient()
  const { message } = AntApp.useApp()
  const user = useSelector((s) => s.auth.user)
  const canManage = can(user?.role, 'seasons.manage')
  const [editOpen, setEditOpen] = useState(false)
  const [logOpen, setLogOpen] = useState(false)
  const [target, setTarget] = useState()
  const [activityFilter, setActivityFilter] = useState()

  const seasonQuery = useQuery({ queryKey: ['season', seasonId], queryFn: () => seasonsApi.getById(seasonId) })
  const logsQuery = useQuery({
    queryKey: ['season-logs', seasonId],
    queryFn: () => seasonsApi.listLogs(seasonId),
  })
  const seasonBatchesQuery = useQuery({
    queryKey: ['season-batches', seasonId, seasonQuery.data?.productId],
    queryFn: () => batchesApi.list({ productId: seasonQuery.data.productId, page: 1, pageSize: 100, excludeEmpty: false }),
    enabled: Boolean(seasonQuery.data?.productId),
  })

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['season', seasonId] })
    qc.invalidateQueries({ queryKey: ['season-logs', seasonId] })
    qc.invalidateQueries({ queryKey: ['season-batches', seasonId] })
    qc.invalidateQueries({ queryKey: ['seasons'] })
  }

  const updateMutation = useMutation({
    mutationFn: (payload) => seasonsApi.update(seasonId, payload),
    onSuccess: () => {
      message.success('Cập nhật mùa vụ thành công.')
      setEditOpen(false)
      refresh()
    },
  })
  const statusMutation = useMutation({
    mutationFn: (payload) => seasonsApi.changeStatus(seasonId, payload),
    onSuccess: () => {
      message.success('Đã cập nhật trạng thái mùa vụ.')
      setTarget(undefined)
      refresh()
    },
  })
  const logMutation = useMutation({
    mutationFn: (values) => seasonsApi.addLog(seasonId, values),
    onSuccess: () => {
      message.success('Đã thêm nhật ký mùa vụ thành công.')
      setLogOpen(false)
      refresh()
    },
  })

  if (seasonQuery.isLoading) return <Spin className="block p-10 text-center" />
  if (seasonQuery.error) return <ErrorAlert error={seasonQuery.error} />

  const s = seasonQuery.data
  const logs = logsQuery.data ?? []
  const hasHarvestLog = logs.some((l) => l.activityType === 'HARVESTING')
  const visibleLogs = activityFilter ? logs.filter((l) => l.activityType === activityFilter) : logs
  const seasonBatches = (seasonBatchesQuery.data?.items ?? []).filter((b) => b.seasonId === Number(seasonId))
  const activeBatchTotal = seasonBatches
    .filter((b) => !b.isCancelled && !b.isRecalled)
    .reduce((acc, b) => acc + Number(b.quantity ?? 0), 0)
  const batchUnit = seasonBatches[0]?.productUnit ?? 'kg'
  const nextStatuses = NEXT_STATUSES[s.status] ?? []
  const stepIndex = LIFECYCLE_STEPS.indexOf(s.status)
  const inQuarantine = OPEN_STATUSES.includes(s.status) && s.status !== 'HARVESTED' && s.safeHarvestDate && dayjs(s.safeHarvestDate).isAfter(dayjs(), 'day')

  const batchColumns = [
    {
      title: 'Mã lô',
      dataIndex: 'batchCode',
      render: (code, r) => (
        <Link to={`/batches/${r.batchId}`} className="font-semibold">
          {code}
        </Link>
      ),
    },
    {
      title: 'Hạng',
      dataIndex: 'qualityGrade',
      width: 110,
      render: (g) => {
        const info = gradeInfo(g)
        return info ? <Tag color={info.color}>{info.label}</Tag> : '—'
      },
    },
    {
      title: 'Số lượng',
      dataIndex: 'quantity',
      width: 120,
      render: (q, r) => `${Number(q ?? 0).toLocaleString('vi-VN')} ${r.productUnit ?? ''}`.trim(),
    },
    {
      title: 'Hạn sử dụng',
      dataIndex: 'expiryDate',
      width: 120,
      render: (d) => fmtDateOnly(d),
    },
    {
      title: 'Đơn vị giữ',
      dataIndex: 'currentOrganizationName',
      render: (v) => v || '—',
    },
    {
      title: 'Kiểm định',
      key: 'inspection',
      width: 130,
      render: (_, r) => {
        if (r.latestInspectionResult === 'PASS') return <Tag color="green">Đạt</Tag>
        if (r.latestInspectionResult === 'FAIL') {
          return (
            <Tag color="red">
              Không đạt{r.failedInspectionCount > 1 ? ` (${r.failedInspectionCount})` : ''}
            </Tag>
          )
        }
        return <Tag color="gold">Chờ kiểm định</Tag>
      },
    },
    {
      title: 'Trạng thái',
      key: 'status',
      width: 140,
      render: (_, r) => {
        if (r.isRecalled) return <Tag color="red">Thu hồi</Tag>
        if (r.isCancelled) return <Tag>Đã hủy</Tag>
        if (Number(r.quantity ?? 0) <= 0) return <Tag>Đã xuất hết</Tag>
        if (r.hasPendingTransfer || r.pendingTransferToOrganizationName) return <Tag color="processing">Chờ nhận hàng</Tag>
        if (s.organizationId && r.currentOrganizationId && r.currentOrganizationId !== s.organizationId) {
          return <Tag color="blue">Đã chuyển giao</Tag>
        }
        return <Tag color="green">Đang giữ</Tag>
      },
    },
    {
      title: 'Ngày tạo',
      dataIndex: 'createdAt',
      width: 145,
      render: (d) => (d ? dayjs(d).format('DD/MM/YYYY HH:mm') : '—'),
    },
    {
      title: 'Thao tác',
      key: 'actions',
      width: 96,
      render: (_, r) => (
        <Link to={`/batches/${r.batchId}`}>
          <Button size="small">Chi tiết</Button>
        </Link>
      ),
    },
  ]

  return (
    <Space direction="vertical" size="middle" className="w-full">
      <Card
        size="small"
        title={
          <Space wrap>
            <Link to="/seasons">Mùa vụ</Link>
            <span>/</span>
            <span>{s.seasonCode}</span>
            <Tag color={SEASON_STATUS[s.status]?.color}>{statusLabel(s.status)}</Tag>
          </Space>
        }
        extra={
          canManage && (
            <Space wrap>
              {s.status === 'HARVESTED' && (
                <Link to={`/batches?createForSeason=${s.seasonId}`}>
                  <Button type="primary" ghost>Tạo lô hàng</Button>
                </Link>
              )}
              {EDITABLE_STATUSES.includes(s.status) && (
                <Button onClick={() => { updateMutation.reset(); setEditOpen(true) }}>Sửa</Button>
              )}
              {nextStatuses.map((st) => (
                <Button
                  key={st}
                  danger={st === 'CANCELLED'}
                  type={st === 'CANCELLED' ? 'default' : 'primary'}
                  onClick={() => { statusMutation.reset(); setTarget(st) }}
                >
                  {statusLabel(st)}
                </Button>
              ))}
            </Space>
          )
        }
      >
        {s.status === 'CANCELLED' ? (
          <Alert className="mb-4" type="error" showIcon message="Mùa vụ này đã bị hủy." />
        ) : (
          <Steps
            size="small"
            className="mb-5"
            current={stepIndex >= 0 ? stepIndex : 0}
            items={LIFECYCLE_STEPS.map((st) => ({ title: statusLabel(st) }))}
          />
        )}

        {inQuarantine && (
          <Alert
            className="mb-4"
            type="warning"
            showIcon
            message={`Đang trong thời gian cách ly thuốc BVTV: chỉ được thu hoạch từ ngày ${fmtDate(s.safeHarvestDate)}.`}
          />
        )}

        <Descriptions bordered size="small" column={{ xs: 1, md: 2 }}>
          <Descriptions.Item label="Tên mùa vụ">{s.name}</Descriptions.Item>
          <Descriptions.Item label="Sản phẩm">{s.productName ?? s.productId}</Descriptions.Item>
          <Descriptions.Item label="Tổ chức">{s.organizationName ?? s.organizationId}</Descriptions.Item>
          <Descriptions.Item label="Người trồng">
            {s.createdByName
              ? `${s.createdByName}${s.createdByPhone ? ` (${s.createdByPhone})` : ''}`
              : '—'}
          </Descriptions.Item>
          <Descriptions.Item label="Khu vực / Lô trồng">{s.plotName}</Descriptions.Item>
          <Descriptions.Item label="Vị trí">{s.plotLocation || '—'}</Descriptions.Item>
          <Descriptions.Item label="Diện tích">{Number(s.areaHectares ?? 0).toLocaleString('vi-VN')} ha</Descriptions.Item>
          <Descriptions.Item label="Nguồn giống">{s.seedSource || '—'}</Descriptions.Item>
          <Descriptions.Item label="Sản lượng dự kiến">
            {s.expectedYieldKg != null ? `${Number(s.expectedYieldKg).toLocaleString('vi-VN')} kg` : '—'}
          </Descriptions.Item>
          <Descriptions.Item label="Ngày bắt đầu">{fmtDate(s.startDate)}</Descriptions.Item>
          <Descriptions.Item label="Thu hoạch dự kiến">{fmtDate(s.expectedHarvestDate)}</Descriptions.Item>
          <Descriptions.Item label="Thu hoạch thực tế">{fmtDate(s.actualHarvestDate)}</Descriptions.Item>
          <Descriptions.Item label="Sản lượng thực tế">
            {s.actualYieldKg != null ? `${Number(s.actualYieldKg).toLocaleString('vi-VN')} kg` : '—'}
          </Descriptions.Item>
          <Descriptions.Item label="Ghi chú nội bộ" span={2}>
            <span style={{ whiteSpace: 'pre-line' }}>{s.notes || '—'}</span>
          </Descriptions.Item>
        </Descriptions>
      </Card>

      <Card size="small">
        <Tabs
          defaultActiveKey="logs"
          items={[
            {
              key: 'logs',
              label: `Nhật ký canh tác (${logs.length})`,
              children: (
                <>
                  <div className="flex flex-wrap items-center justify-end gap-2 mb-4">
                    <Select
                      allowClear
                      placeholder="Lọc hoạt động"
                      options={activityOptions}
                      value={activityFilter}
                      onChange={setActivityFilter}
                      style={{ width: 180 }}
                    />
                    {canManage && LOGGABLE_STATUSES.includes(s.status) && !hasHarvestLog && (
                      <Button type="primary" onClick={() => { logMutation.reset(); setLogOpen(true) }}>Ghi nhật ký</Button>
                    )}
                  </div>
                  <ErrorAlert error={logsQuery.error} />
                  {logsQuery.isLoading ? (
                    <div className="text-center py-6"><Spin /></div>
                  ) : visibleLogs.length === 0 ? (
                    <Empty description="Chưa có nhật ký canh tác nào" />
                  ) : (
                    <Timeline
                      items={visibleLogs.map((log) => ({
                        key: log.logId,
                        color: ACTIVITY_TYPES[log.activityType]?.color ?? 'gray',
                        title: fmtDate(log.activityDate),
                        content: (
                          <div>
                            <Space wrap size="small">
                              <Tag color={ACTIVITY_TYPES[log.activityType]?.color}>{activityLabel(log.activityType)}</Tag>
                              <Typography.Text type="secondary" style={{ fontSize: 12 }}>{fmtDate(log.activityDate)}</Typography.Text>
                            </Space>
                            <Typography.Paragraph className="mt-1 mb-1" style={{ whiteSpace: 'pre-line' }}>{log.description}</Typography.Paragraph>
                            {log.materialName && (
                              <div className="text-gray-600 text-sm">
                                Vật tư: <strong>{log.materialName}</strong>
                                {log.materialQuantity != null && ` — ${Number(log.materialQuantity).toLocaleString('vi-VN')} ${log.materialUnit ?? ''}`}
                              </div>
                            )}
                            {log.preHarvestIntervalDays != null && (
                              <div className="text-orange-700 text-sm">
                                Cách ly {log.preHarvestIntervalDays} ngày (thu hoạch từ {fmtDate(log.safeHarvestDate)})
                              </div>
                            )}
                            {log.imageUrl && <Image className="mt-2" src={log.imageUrl} width={140} style={{ borderRadius: 6 }} />}
                          </div>
                        ),
                      }))}
                    />
                  )}
                </>
              ),
            },
            {
              key: 'batches',
              label: `Lô hàng (${seasonBatches.length})`,
              children: (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <Typography.Text type="secondary">
                      Tổng <strong>{seasonBatches.length}</strong> lô hàng
                      {seasonBatches.length > 0 && (
                        <> · Sản lượng hiện có: <strong>{activeBatchTotal.toLocaleString('vi-VN')} {batchUnit}</strong></>
                      )}
                    </Typography.Text>
                    {s.status === 'HARVESTED' && canCreateBatch(user) && (
                      <Link to={`/batches?createForSeason=${s.seasonId}`}>
                        <Button type="primary" size="small">Tạo lô hàng</Button>
                      </Link>
                    )}
                  </div>
                  <ErrorAlert error={seasonBatchesQuery.error} />
                  <Table
                    rowKey="batchId"
                    size="small"
                    loading={seasonBatchesQuery.isLoading}
                    columns={batchColumns}
                    dataSource={seasonBatches}
                    scroll={{ x: 'max-content' }}
                    locale={{ emptyText: <Empty description="Mùa vụ này chưa có lô hàng nào" /> }}
                    pagination={seasonBatches.length > 10 ? { pageSize: 10, showTotal: (t) => `Tổng ${t} lô` } : false}
                  />
                </>
              ),
            },
          ]}
        />
      </Card>

      <SeasonFormModal
        open={editOpen}
        season={s}
        loading={updateMutation.isPending}
        error={updateMutation.error}
        onCancel={() => setEditOpen(false)}
        onSubmit={(payload) => updateMutation.mutate(payload)}
      />
      <StatusModal
        season={s}
        logs={logs}
        target={target}
        loading={statusMutation.isPending}
        error={statusMutation.error}
        onCancel={() => setTarget(undefined)}
        onSubmit={(payload) => statusMutation.mutate(payload)}
      />
      <LogModal
        open={logOpen}
        logs={logs}
        loading={logMutation.isPending}
        error={logMutation.error}
        onCancel={() => setLogOpen(false)}
        onSubmit={(values) => logMutation.mutate(values)}
      />
    </Space>
  )
}
