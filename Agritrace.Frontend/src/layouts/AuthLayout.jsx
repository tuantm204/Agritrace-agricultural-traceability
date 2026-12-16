import { CheckOutlined } from '@ant-design/icons'
import { Link, Outlet } from 'react-router-dom'

const HIGHLIGHTS = [
  'Chuỗi cung ứng bất biến',
  'Truy xuất QR tức thì',
  'Kiểm định đạt chuẩn',
]

const STATS = [
  { value: '1.240+', label: 'Nông trại' },
  { value: '85.420+', label: 'Lô hàng' },
  { value: '100%', label: 'Minh bạch' },
]

export default function AuthLayout() {
  return (
    <div className="min-h-screen grid grid-cols-1 lg:grid-cols-2 bg-white">
      {/* Cột trái: Ảnh nông trại + thương hiệu + thông điệp */}
      <div
        className="relative hidden lg:flex flex-col justify-between p-10 xl:p-14 text-white overflow-hidden"
        style={{
          backgroundImage: 'url(/images/hero-farm.jpg)',
          backgroundSize: 'cover',
          backgroundPosition: 'center',
        }}
      >
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(180deg, rgba(15, 81, 50, 0.58) 0%, rgba(15, 65, 40, 0.38) 38%, rgba(13, 74, 43, 0.88) 70%, rgba(11, 66, 38, 0.97) 100%)',
          }}
        />

        {/* Thương hiệu góc trên trái */}
        <Link to="/" className="relative z-10 inline-flex items-center gap-3 w-fit">
          <div
            style={{
              width: 44,
              height: 44,
              borderRadius: '50%',
              overflow: 'hidden',
              background: '#ffffff',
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
          <span className="text-xl font-bold tracking-tight text-white">AgriTrace</span>
        </Link>

        {/* Nội dung chính phía dưới */}
        <div className="relative z-10 max-w-xl">
          <h2 className="text-3xl xl:text-4xl font-bold leading-tight text-white mb-4">
            Minh bạch nguồn gốc nông sản
            <br />
            từ nông trại đến bàn ăn
          </h2>
          <p className="text-base text-green-50/90 leading-relaxed mb-6">
            Hệ thống quản lý truy xuất nguồn gốc nông sản thông minh, minh bạch và an toàn theo chuẩn Clean Architecture.
          </p>

          <div className="flex flex-wrap gap-2.5 mb-8">
            {HIGHLIGHTS.map((item) => (
              <span
                key={item}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-white"
                style={{
                  background: 'rgba(255, 255, 255, 0.14)',
                  border: '1px solid rgba(255, 255, 255, 0.22)',
                  backdropFilter: 'blur(6px)',
                }}
              >
                <CheckOutlined style={{ fontSize: 11, color: '#86efac' }} />
                {item}
              </span>
            ))}
          </div>

          <div className="flex flex-wrap gap-10 pt-5 border-t border-white/15">
            {STATS.map((s) => (
              <div key={s.label}>
                <div className="text-2xl font-bold text-white leading-tight">{s.value}</div>
                <div className="text-xs text-green-100/80 mt-0.5">{s.label}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Cột phải: Form đăng nhập */}
      <div className="flex items-center justify-center bg-white px-6 py-10 sm:px-12">
        <div className="w-full max-w-[400px]">
          <Outlet />
        </div>
      </div>
    </div>
  )
}
