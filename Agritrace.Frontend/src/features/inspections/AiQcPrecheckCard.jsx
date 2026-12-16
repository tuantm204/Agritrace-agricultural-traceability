import { useCallback, useEffect, useRef, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Alert, App as AntApp, Button, Card, Col, Image, Row, Space, Spin, Statistic, Tag, Typography, Upload } from 'antd'
import { CameraOutlined, RobotOutlined, UploadOutlined } from '@ant-design/icons'
import { checkProductMismatch, inspectionsApi } from './api'
import { assetUrl } from '../../utils/assetUrl'
import { parseError } from '../../utils/errorHandler'

const AI_QC_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']
const AI_QC_MAX_BYTES = 10 * 1024 * 1024

export default function AiQcPrecheckCard({ open = true, expectedProductName, hint, onApplyNote }) {
  const { message } = AntApp.useApp()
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

  const aiQcMutation = useMutation({
    mutationFn: (file) => inspectionsApi.analyzeAiQc(file),
    onSuccess: (data) => {
      const check = checkProductMismatch(expectedProductName, data?.fruitCounts)
      if (check.mismatched) {
        setAiQc(null)
        setAiQcError(check.message)
        message.error('Ảnh tải lên không khớp với sản phẩm của lô hàng.')
        return
      }
      setAiQc(data)
      setAiQcError(null)
      message.success('AI đã hoàn tất kiểm tra sơ bộ ảnh khay mẫu.')
    },
  })

  useEffect(() => () => stopCamera(), [stopCamera])

  useEffect(() => {
    if (!open) {
      stopCamera()
      setAiQc(null)
      setAiQcError(null)
      aiQcMutation.reset()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, stopCamera])

  useEffect(() => {
    if (cameraOpen && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current
      videoRef.current.play().catch(() => {})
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
      const file = new File([blob], `precheck-${Date.now()}.jpg`, { type: 'image/jpeg' })
      aiQcMutation.mutate(file)
    }, 'image/jpeg', 0.92)
  }

  const pickFile = (file) => {
    stopCamera()
    if (!AI_QC_IMAGE_TYPES.includes(file.type)) setAiQcError('Chỉ chấp nhận ảnh JPG, PNG hoặc WEBP.')
    else if (file.size > AI_QC_MAX_BYTES) setAiQcError('Ảnh kiểm tra tối đa 10 MB.')
    else {
      setAiQcError(null)
      aiQcMutation.mutate(file)
    }
    return false
  }

  const isPass = aiQc?.suggestedResult === 'PASS'

  return (
    <Card
      size="small"
      className="mb-4"
      style={{ background: '#f6ffed', borderColor: '#b7eb8f' }}
      title={
        <Space size={6}>
          <RobotOutlined style={{ color: '#15803d' }} />
          <span>Kiểm tra sơ bộ bằng AI (tham khảo)</span>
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
          <Upload accept=".jpg,.jpeg,.png,.webp" showUploadList={false} beforeUpload={pickFile} disabled={aiQcMutation.isPending}>
            <Button size="small" icon={<UploadOutlined />} loading={aiQcMutation.isPending}>
              Tải ảnh lên
            </Button>
          </Upload>
        </Space>
      }
    >
      {!aiQc && !cameraOpen && !aiQcMutation.isPending && !aiQcError && !aiQcMutation.error && (
        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
          {hint || 'Chụp ảnh trực tiếp hoặc tải ảnh khay quả mẫu để tự kiểm tra tỷ lệ đạt trước khi gửi kiểm định (không thay thế phiếu kiểm định chính thức).'}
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
              style={{ width: '100%', maxHeight: 280, objectFit: 'contain', display: 'block' }}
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
          <div className="mt-2 text-xs text-gray-600">AI đang kiểm tra sơ bộ ảnh khay mẫu...</div>
        </div>
      )}

      {aiQcError && <Alert className="mt-2" type="error" showIcon message={aiQcError} />}
      {aiQcMutation.error && <Alert className="mt-2" type="error" showIcon message={parseError(aiQcMutation.error).messages.join(' | ')} />}

      {aiQc && !aiQcMutation.isPending && (
        <Space direction="vertical" size="small" style={{ width: '100%' }}>
          <Alert
            type={isPass ? 'success' : 'warning'}
            showIcon
            message={
              <strong>
                {isPass
                  ? `Sơ kiểm đạt ${aiQc.passRate ?? 0}% (≥ 90%) — Đủ điều kiện gửi kiểm định`
                  : `Sơ kiểm đạt ${aiQc.passRate ?? 0}% (< 90%) — Nên lọc lại quả lỗi trước khi gửi kiểm định`}
              </strong>
            }
            description="Kết quả sơ kiểm chỉ mang tính tham khảo, không tự đánh dấu lô Đạt kiểm định. Lô hàng vẫn cần Kiểm định viên đánh giá chính thức."
          />

          <Row gutter={[8, 8]}>
            <Col span={6}>
              <Card size="small" styles={{ body: { padding: '8px 10px' } }}>
                <Statistic title="Tổng mẫu" value={aiQc.totalFruits ?? 0} valueStyle={{ fontSize: 17 }} />
              </Card>
            </Col>
            <Col span={6}>
              <Card size="small" styles={{ body: { padding: '8px 10px' } }}>
                <Statistic title="Đạt chuẩn" value={aiQc.goodFruits ?? 0} valueStyle={{ fontSize: 17, color: '#15803d' }} />
              </Card>
            </Col>
            <Col span={6}>
              <Card size="small" styles={{ body: { padding: '8px 10px' } }}>
                <Statistic title="Quả lỗi" value={aiQc.defectFruits ?? 0} valueStyle={{ fontSize: 17, color: '#cf1322' }} />
              </Card>
            </Col>
            <Col span={6}>
              <Card size="small" styles={{ body: { padding: '8px 10px' } }}>
                <Statistic
                  title="Tỷ lệ đạt"
                  value={aiQc.passRate ?? 0}
                  suffix="%"
                  valueStyle={{ fontSize: 17, color: isPass ? '#15803d' : '#d97706' }}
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

          {aiQc.notes && (
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              {String(aiQc.notes).replace(/duyệt xuất bán/gi, 'chuyển sang cơ sở sơ chế')}
            </Typography.Text>
          )}

          {(aiQc.annotatedImageBase64 || aiQc.annotatedImageUrl) && (
            <div className="text-center">
              <Image
                src={aiQc.annotatedImageBase64 ? `data:image/jpeg;base64,${aiQc.annotatedImageBase64}` : assetUrl(aiQc.annotatedImageUrl)}
                alt="Ảnh sơ kiểm bằng AI"
                style={{ maxHeight: 240, objectFit: 'contain', borderRadius: 6, border: '1px solid #d9d9d9' }}
              />
            </div>
          )}

          <Space wrap>
            {onApplyNote && (
              <Button size="small" onClick={() => onApplyNote(aiQc)}>
                Chèn kết quả vào ghi chú
              </Button>
            )}
            <Button size="small" type="text" danger onClick={() => { setAiQc(null); aiQcMutation.reset() }}>
              Xóa kết quả
            </Button>
          </Space>
        </Space>
      )}
    </Card>
  )
}
