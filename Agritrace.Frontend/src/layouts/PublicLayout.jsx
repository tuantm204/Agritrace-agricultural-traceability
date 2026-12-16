import { useState } from 'react'
import { QrcodeOutlined } from '@ant-design/icons'
import { Link, Outlet } from 'react-router-dom'
import QrScannerModal from '../features/publicTrace/QrScannerModal'

export default function PublicLayout() {
  const [scanOpen, setScanOpen] = useState(false)

  return (
    <div className="min-h-screen flex flex-col bg-[#f4f7f5]">
      <header className="bg-[#157347] text-white shadow-sm sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-3 text-white no-underline" style={{ color: '#fff', textDecoration: 'none' }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: '50%',
                overflow: 'hidden',
                background: '#fff',
                border: '2px solid rgba(255, 255, 255, 0.85)',
                flexShrink: 0,
              }}
            >
              <img
                src="/logo.jpg"
                alt="AgriTrace"
                style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scale(1.28)' }}
              />
            </div>
            <div className="leading-tight">
              <div className="font-bold text-base text-white">AgriTrace — Truy xuất nguồn gốc</div>
              <div className="text-xs text-green-100/85 hidden sm:block">Hệ thống truy xuất nguồn gốc nông sản</div>
            </div>
          </Link>

          <nav className="flex items-center gap-4 sm:gap-6">
            <Link to="/" className="text-sm font-medium text-green-50 hover:text-white hidden sm:inline" style={{ textDecoration: 'none' }}>
              Trang chủ
            </Link>
            <button
              type="button"
              onClick={() => setScanOpen(true)}
              className="text-sm font-medium text-green-50 hover:text-white hidden md:inline bg-transparent border-0 p-0 cursor-pointer"
            >
              Tra cứu mã
            </button>
            <Link to="/login" className="text-sm font-medium text-green-50 hover:text-white hidden md:inline" style={{ textDecoration: 'none' }}>
              Đăng nhập
            </Link>
            <button
              type="button"
              onClick={() => setScanOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-sm font-medium text-white transition-colors cursor-pointer"
              style={{
                background: 'rgba(255, 255, 255, 0.16)',
                border: '1px solid rgba(255, 255, 255, 0.25)',
              }}
            >
              <QrcodeOutlined />
              <span>Quét QR Code</span>
            </button>
          </nav>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6">
        <Outlet />
      </main>

      <footer className="py-5 text-center text-xs text-gray-400">
        Dữ liệu được lưu trữ bất biến và xác thực kỹ thuật số bởi AgriTrace.
      </footer>

      <QrScannerModal open={scanOpen} onClose={() => setScanOpen(false)} />
    </div>
  )
}
