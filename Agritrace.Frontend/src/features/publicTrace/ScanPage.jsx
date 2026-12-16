import { useEffect, useRef, useState } from 'react'
import { Html5Qrcode } from 'html5-qrcode'
import { Alert, App as AntApp, Button, Card, Divider, Input, Segmented, Space, Spin, Typography, Upload } from 'antd'
import { CameraOutlined, InboxOutlined, QrcodeOutlined, SearchOutlined, UploadOutlined } from '@ant-design/icons'
import { useNavigate } from 'react-router-dom'
import { extractBatchId } from './api'

const CAMERA_READER_ID = 'qr-reader-camera'
const FILE_READER_ID = 'qr-reader-file'

export default function ScanPage() {
  const navigate = useNavigate()
  const { message } = AntApp.useApp()
  const scannerRef = useRef(null)
  const [mode, setMode] = useState('camera')
  const [error, setError] = useState('')
  const [manual, setManual] = useState('')
  const [scanningFile, setScanningFile] = useState(false)
  const [previewUrl, setPreviewUrl] = useState(null)

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  useEffect(() => {
    if (mode !== 'camera') return undefined
    setError('')
    const scanner = new Html5Qrcode(CAMERA_READER_ID)
    scannerRef.current = scanner
    let started = false
    let cancelled = false

    scanner
      .start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (text) => {
          const id = extractBatchId(text)
          if (id) {
            message.success('Đã nhận diện mã QR thành công.')
            navigate(`/trace/${id}`)
          } else {
            setError('Mã QR không phải mã truy xuất AgriTrace.')
          }
        },
        () => {},
      )
      .then(() => {
        started = true
        if (cancelled) scanner.stop().then(() => scanner.clear()).catch(() => {})
      })
      .catch(() => {
        if (!cancelled) {
          setError('Không mở được máy ảnh. Bạn có thể chuyển sang tab "Tải ảnh QR" hoặc nhập mã số lô bên dưới.')
        }
      })

    return () => {
      cancelled = true
      if (started) scanner.stop().then(() => scanner.clear()).catch(() => {})
    }
  }, [mode, navigate, message])

  const handleUploadQr = async (file) => {
    setError('')
    setScanningFile(true)
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setPreviewUrl(URL.createObjectURL(file))

    const fileScanner = new Html5Qrcode(FILE_READER_ID)
    try {
      const decodedText = await fileScanner.scanFile(file, false)
      const id = extractBatchId(decodedText)
      if (id) {
        message.success('Đã quét mã QR từ ảnh thành công.')
        navigate(`/trace/${id}`)
      } else {
        setError('Mã QR trong ảnh không phải mã truy xuất AgriTrace.')
      }
    } catch {
      setError('Không tìm thấy mã QR hợp lệ trong ảnh. Vui lòng chọn ảnh QR rõ nét hơn (PNG, JPG, WEBP).')
    } finally {
      try {
        fileScanner.clear()
      } catch {
        // Bỏ qua lỗi dọn dẹp nếu scanner chưa render
      }
      setScanningFile(false)
    }
    return Upload.LIST_IGNORE
  }

  const goManual = () => {
    const id = extractBatchId(manual)
    if (id) {
      setError('')
      navigate(`/trace/${id}`)
    } else {
      setError('Vui lòng nhập mã số lô dạng số (VD: 12) hoặc đường dẫn dạng .../trace/12.')
    }
  }

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <div style={{ textAlign: 'center' }}>
        <Typography.Title level={4} style={{ margin: '0 0 4px', color: '#14532d' }}>
          <QrcodeOutlined style={{ marginRight: 8 }} />
          Tra cứu &amp; Quét mã QR
        </Typography.Title>
        <Typography.Text type="secondary" style={{ fontSize: 13 }}>
          Quét trực tiếp bằng máy ảnh, tải ảnh mã QR từ thiết bị hoặc nhập mã số lô hàng.
        </Typography.Text>
      </div>

      <Segmented
        block
        size="large"
        value={mode}
        onChange={(next) => {
          setError('')
          setMode(next)
        }}
        options={[
          { value: 'camera', label: 'Quét bằng máy ảnh', icon: <CameraOutlined /> },
          { value: 'upload', label: 'Tải ảnh QR lên', icon: <UploadOutlined /> },
        ]}
      />

      {mode === 'camera' ? (
        <Card size="small" style={{ borderRadius: 12, overflow: 'hidden' }}>
          <div id={CAMERA_READER_ID} style={{ width: '100%' }} />
        </Card>
      ) : (
        <Card size="small" style={{ borderRadius: 12 }}>
          <Upload.Dragger
            accept="image/png,image/jpeg,image/webp,image/gif"
            multiple={false}
            showUploadList={false}
            disabled={scanningFile}
            beforeUpload={handleUploadQr}
            style={{ padding: '16px 12px', background: '#f8faf9' }}
          >
            {scanningFile ? (
              <div style={{ padding: '18px 0' }}>
                <Spin />
                <div style={{ marginTop: 10, color: '#15803d', fontWeight: 500 }}>Đang đọc mã QR từ ảnh...</div>
              </div>
            ) : (
              <>
                <p className="ant-upload-drag-icon" style={{ marginBottom: 8 }}>
                  <InboxOutlined style={{ color: '#15803d', fontSize: 42 }} />
                </p>
                <p className="ant-upload-text" style={{ fontWeight: 600, marginBottom: 4 }}>
                  Bấm để chọn ảnh hoặc kéo thả ảnh QR vào đây
                </p>
                <p className="ant-upload-hint" style={{ fontSize: 12 }}>
                  Hỗ trợ ảnh PNG, JPG, WEBP (bao gồm file QR PNG tải về từ hệ thống)
                </p>
              </>
            )}
          </Upload.Dragger>

          {previewUrl && !scanningFile && (
            <div style={{ textAlign: 'center', marginTop: 12 }}>
              <img
                src={previewUrl}
                alt="Ảnh QR đã tải lên"
                style={{ maxHeight: 180, maxWidth: '100%', borderRadius: 8, border: '1px solid #e5e7eb' }}
              />
            </div>
          )}
        </Card>
      )}

      {/* Vùng ẩn dùng riêng cho Html5Qrcode.scanFile */}
      <div id={FILE_READER_ID} style={{ display: 'none' }} />

      {error && <Alert type="warning" showIcon message={error} />}

      <Divider style={{ margin: '4px 0', fontSize: 12, color: '#6b7280' }}>Hoặc nhập thủ công</Divider>

      <Space.Compact style={{ width: '100%' }}>
        <Input
          size="large"
          prefix={<SearchOutlined style={{ color: '#9ca3af' }} />}
          placeholder="Nhập mã số lô (VD: 12) hoặc đường dẫn QR..."
          value={manual}
          onChange={(e) => {
            setManual(e.target.value)
            if (error) setError('')
          }}
          onPressEnter={goManual}
          allowClear
        />
        <Button size="large" type="primary" onClick={goManual}>
          Tra cứu
        </Button>
      </Space.Compact>
    </Space>
  )
}
