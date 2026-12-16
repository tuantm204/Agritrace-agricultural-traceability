import { useEffect, useId, useRef, useState } from 'react'
import { Html5Qrcode } from 'html5-qrcode'
import { Alert, App as AntApp, Button, Input, Modal, Segmented, Space, Spin, Upload } from 'antd'
import { CameraOutlined, InboxOutlined, QrcodeOutlined, SearchOutlined, UploadOutlined } from '@ant-design/icons'
import { useNavigate } from 'react-router-dom'
import { extractBatchId } from './api'

export default function QrScannerModal({ open, onClose, onDetected }) {
  const navigate = useNavigate()
  const { message } = AntApp.useApp()
  const uid = useId().replace(/:/g, '')
  const cameraId = `qr-modal-cam-${uid}`
  const fileId = `qr-modal-file-${uid}`

  const scannerRef = useRef(null)
  const onDetectedRef = useRef(onDetected)
  useEffect(() => {
    onDetectedRef.current = onDetected
  }, [onDetected])
  const [mode, setMode] = useState('camera')
  const [cameraReady, setCameraReady] = useState(false)
  const [error, setError] = useState('')
  const [scanningFile, setScanningFile] = useState(false)
  const [previewUrl, setPreviewUrl] = useState(null)
  const [manualOpen, setManualOpen] = useState(false)
  const [manualCode, setManualCode] = useState('')

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
  }, [previewUrl])

  useEffect(() => {
    if (!open) {
      setError('')
      setCameraReady(false)
      setManualOpen(false)
      setManualCode('')
      setMode('camera')
      return
    }
  }, [open])

  useEffect(() => {
    if (!open || mode !== 'camera') return undefined
    setError('')
    setCameraReady(false)

    let scanner = null
    let started = false
    let cancelled = false

    const timer = setTimeout(() => {
      if (cancelled) return
      const el = document.getElementById(cameraId)
      if (!el) return
      scanner = new Html5Qrcode(cameraId)
      scannerRef.current = scanner

      scanner
        .start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 200, height: 200 } },
          (text) => {
            const id = extractBatchId(text)
            if (id) {
              message.success('Đã nhận diện mã QR thành công.')
              onClose?.()
              if (onDetectedRef.current) onDetectedRef.current(id)
              else navigate(`/trace/${id}`)
            } else {
              setError('Mã QR không phải mã truy xuất AgriTrace.')
            }
          },
          () => {},
        )
        .then(() => {
          started = true
          if (cancelled) {
            scanner.stop().then(() => scanner.clear()).catch(() => {})
          } else {
            setCameraReady(true)
          }
        })
        .catch(() => {
          if (!cancelled) {
            setError('Không mở được camera. Bạn có thể chọn "Tải ảnh mã QR lên" hoặc bấm "Nhập mã bằng tay".')
          }
        })
    }, 120)

    return () => {
      cancelled = true
      clearTimeout(timer)
      if (scanner && started) {
        scanner.stop().then(() => scanner.clear()).catch(() => {})
      }
      scannerRef.current = null
    }
  }, [open, mode, cameraId, navigate, message, onClose])

  const handleUploadQr = async (file) => {
    setError('')
    setScanningFile(true)
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    setPreviewUrl(URL.createObjectURL(file))

    const fileScanner = new Html5Qrcode(fileId)
    try {
      const decodedText = await fileScanner.scanFile(file, false)
      const id = extractBatchId(decodedText)
      if (id) {
        message.success('Đã quét mã QR từ ảnh thành công.')
        onClose?.()
        if (onDetected) onDetected(id)
        else navigate(`/trace/${id}`)
      } else {
        setError('Mã QR trong ảnh không phải mã truy xuất AgriTrace.')
      }
    } catch {
      setError('Không tìm thấy mã QR hợp lệ trong ảnh. Vui lòng chọn ảnh QR rõ nét hơn (PNG, JPG, WEBP).')
    } finally {
      try {
        fileScanner.clear()
      } catch {
        // Bỏ qua lỗi dọn dẹp
      }
      setScanningFile(false)
    }
    return Upload.LIST_IGNORE
  }

  const handleManualSubmit = () => {
    const id = extractBatchId(manualCode)
    if (id) {
      setError('')
      onClose?.()
      if (onDetected) onDetected(id)
      else navigate(`/trace/${id}`)
    } else {
      setError('Vui lòng nhập mã số lô dạng số (VD: 36) hoặc đường dẫn dạng .../trace/36.')
    }
  }

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      centered
      destroyOnHidden
      width={500}
      title={
        <div className="flex items-center gap-2 text-base font-bold text-gray-900">
          <QrcodeOutlined style={{ color: '#15803d', fontSize: 18 }} />
          <span>Quét mã QR truy xuất nguồn gốc</span>
        </div>
      }
      styles={{ body: { paddingTop: 12 } }}
    >
      <style>{`
        .qr-modal-cam-wrap video {
          width: 100% !important;
          height: 290px !important;
          object-fit: cover !important;
          display: block;
        }
        .qr-modal-cam-wrap #qr-shaded-region {
          display: none !important;
        }
        @keyframes qrLaserSweep {
          0% { top: 8%; opacity: 0.7; }
          50% { top: 88%; opacity: 1; }
          100% { top: 8%; opacity: 0.7; }
        }
      `}</style>

      <div className="space-y-3.5">
        <Segmented
          block
          size="middle"
          value={mode}
          onChange={(next) => {
            setError('')
            setMode(next)
          }}
          options={[
            { value: 'camera', label: 'Quét bằng Camera', icon: <CameraOutlined /> },
            { value: 'upload', label: 'Tải ảnh mã QR lên', icon: <UploadOutlined /> },
          ]}
        />

        {mode === 'camera' ? (
          <>
            <div
              className="qr-modal-cam-wrap relative rounded-xl overflow-hidden bg-slate-900"
              style={{ height: 290 }}
            >
              <div id={cameraId} style={{ width: '100%', height: '100%' }} />

              {/* Lớp khung quét laser xanh nổi bật giống ảnh mẫu */}
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <div
                  className="mb-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-semibold tracking-wide text-green-300"
                  style={{
                    background: 'rgba(15, 23, 42, 0.72)',
                    border: '1px solid rgba(74, 222, 128, 0.35)',
                  }}
                >
                  <span
                    className="inline-block w-2 h-2 rounded-full bg-green-400"
                    style={{ boxShadow: '0 0 8px #4ade80' }}
                  />
                  {cameraReady ? 'ĐANG QUÉT...' : 'ĐANG MỞ CAMERA...'}
                </div>

                <div className="relative" style={{ width: 176, height: 176 }}>
                  {/* 4 góc khung xanh phát sáng */}
                  <span
                    className="absolute top-0 left-0 w-7 h-7 border-t-4 border-l-4 border-green-400 rounded-tl-xl"
                    style={{ filter: 'drop-shadow(0 0 6px rgba(74, 222, 128, 0.85))' }}
                  />
                  <span
                    className="absolute top-0 right-0 w-7 h-7 border-t-4 border-r-4 border-green-400 rounded-tr-xl"
                    style={{ filter: 'drop-shadow(0 0 6px rgba(74, 222, 128, 0.85))' }}
                  />
                  <span
                    className="absolute bottom-0 left-0 w-7 h-7 border-b-4 border-l-4 border-green-400 rounded-bl-xl"
                    style={{ filter: 'drop-shadow(0 0 6px rgba(74, 222, 128, 0.85))' }}
                  />
                  <span
                    className="absolute bottom-0 right-0 w-7 h-7 border-b-4 border-r-4 border-green-400 rounded-br-xl"
                    style={{ filter: 'drop-shadow(0 0 6px rgba(74, 222, 128, 0.85))' }}
                  />
                  {/* Tia quét ngang chuyển động */}
                  <div
                    className="absolute left-2 right-2 h-0.5 rounded-full"
                    style={{
                      background: 'linear-gradient(90deg, transparent 0%, #4ade80 50%, transparent 100%)',
                      boxShadow: '0 0 12px 2px rgba(74, 222, 128, 0.8)',
                      animation: 'qrLaserSweep 2.4s ease-in-out infinite',
                    }}
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-center gap-2 text-xs text-gray-500">
              <span className="inline-block w-2 h-2 rounded-full bg-green-500" />
              <span>Đưa mã QR trên bao bì nông sản vào khung hình để tra cứu tự động</span>
            </div>

            <Upload
              accept="image/png,image/jpeg,image/webp,image/gif"
              multiple={false}
              showUploadList={false}
              disabled={scanningFile}
              beforeUpload={handleUploadQr}
              style={{ display: 'block' }}
            >
              <Button
                block
                icon={<UploadOutlined />}
                loading={scanningFile}
                style={{
                  borderStyle: 'dashed',
                  height: 40,
                  borderRadius: 10,
                  color: '#374151',
                  background: '#f8faf9',
                }}
              >
                Hoặc kéo thả / chọn ảnh mã QR từ thiết bị (PNG, JPG)
              </Button>
            </Upload>
          </>
        ) : (
          <div className="space-y-3">
            <Upload.Dragger
              accept="image/png,image/jpeg,image/webp,image/gif"
              multiple={false}
              showUploadList={false}
              disabled={scanningFile}
              beforeUpload={handleUploadQr}
              style={{ padding: '20px 12px', background: '#f8faf9', borderRadius: 12 }}
            >
              {scanningFile ? (
                <div className="py-5">
                  <Spin />
                  <div className="mt-2.5 text-sm font-medium text-green-700">Đang đọc mã QR từ ảnh...</div>
                </div>
              ) : (
                <>
                  <p className="ant-upload-drag-icon mb-2">
                    <InboxOutlined style={{ color: '#15803d', fontSize: 40 }} />
                  </p>
                  <p className="ant-upload-text font-semibold text-sm mb-1">
                    Bấm để chọn ảnh hoặc kéo thả ảnh mã QR vào đây
                  </p>
                  <p className="ant-upload-hint text-xs">
                    Hỗ trợ ảnh PNG, JPG, WEBP (kể cả file QR PNG tải về từ hệ thống)
                  </p>
                </>
              )}
            </Upload.Dragger>

            {previewUrl && !scanningFile && (
              <div className="text-center">
                <img
                  src={previewUrl}
                  alt="Ảnh QR đã tải lên"
                  style={{ maxHeight: 160, maxWidth: '100%', borderRadius: 8, border: '1px solid #e5e7eb' }}
                />
              </div>
            )}
          </div>
        )}

        <div id={fileId} style={{ display: 'none' }} />

        {error && <Alert type="warning" showIcon message={error} />}

        {manualOpen && (
          <Space.Compact style={{ width: '100%' }}>
            <Input
              prefix={<SearchOutlined className="text-gray-400" />}
              placeholder="Nhập mã số lô (VD: 36) hoặc dán đường dẫn QR..."
              value={manualCode}
              onChange={(e) => {
                setManualCode(e.target.value)
                if (error) setError('')
              }}
              onPressEnter={handleManualSubmit}
              allowClear
            />
            <Button type="primary" onClick={handleManualSubmit}>
              Tra cứu
            </Button>
          </Space.Compact>
        )}

        <div className="flex items-center gap-2 pt-2 border-t border-gray-100">
          <Button onClick={onClose}>Hủy</Button>
          <Button type="text" onClick={() => setManualOpen((v) => !v)}>
            {manualOpen ? 'Ẩn nhập mã tay' : 'Nhập mã bằng tay'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
