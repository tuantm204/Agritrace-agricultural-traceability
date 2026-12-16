import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useSelector } from 'react-redux'
import { Alert, Button, Card, Col, Input, Row, Space, Tag, Typography } from 'antd'
import {
  ArrowRightOutlined,
  CheckCircleFilled,
  CheckOutlined,
  EnvironmentOutlined,
  ExperimentOutlined,
  FacebookFilled,
  GlobalOutlined,
  LinkedinFilled,
  LoginOutlined,
  MailOutlined,
  PhoneOutlined,
  QrcodeOutlined,
  SafetyCertificateOutlined,
  SearchOutlined,
  ShopOutlined,
  SunOutlined,
  SyncOutlined,
  YoutubeFilled,
} from '@ant-design/icons'
import { extractBatchId } from './api'
import QrScannerModal from './QrScannerModal'

const STATS = [
  {
    icon: <SafetyCertificateOutlined style={{ fontSize: 24, color: '#15803d' }} />,
    value: '100%',
    label: 'Dữ liệu xác thực chống giả mạo',
  },
  {
    icon: <SunOutlined style={{ fontSize: 24, color: '#15803d' }} />,
    value: 'Minh bạch',
    label: 'Nhật ký mùa vụ & cách ly an toàn',
  },
  {
    icon: <SyncOutlined style={{ fontSize: 24, color: '#15803d' }} />,
    value: 'Khép kín',
    label: 'Quản lý tách lô, gộp lô & chuyển giao',
  },
  {
    icon: <QrcodeOutlined style={{ fontSize: 24, color: '#15803d' }} />,
    value: 'Tức thì',
    label: 'Quét QR không cần cài đặt ứng dụng',
  },
]

const PROCESS_STEPS = [
  {
    step: '01',
    title: 'Canh tác & Thu hoạch tại nông trại',
    desc: 'Nông dân ghi nhật ký mùa vụ, phân bón, thời gian cách ly thuốc BVTV, sản lượng thu hoạch và tạo mã lô truy xuất riêng.',
    image: '/images/hero-farm.jpg',
    tag: 'Nông trại',
  },
  {
    step: '02',
    title: 'Kiểm định & Sơ chế đóng gói',
    desc: 'Kiểm định viên đánh giá chất lượng và cấp chứng nhận. Cơ sở chế biến xác nhận nhận hàng, sơ chế, tách/gộp lô và in tem QR.',
    image: '/images/inspection-facility.jpg',
    tag: 'Kiểm định & Sơ chế',
  },
  {
    step: '03',
    title: 'Quét QR & Xác thực tức thì',
    desc: 'Người tiêu dùng và đối tác dùng camera quét mã QR trên bao bì để kiểm chứng trọn vẹn nguồn gốc, chứng nhận và hành trình lô hàng.',
    image: '/images/consumer-scan.jpg',
    tag: 'Người tiêu dùng',
  },
]

const FLOW_NODES = [
  { icon: <SunOutlined />, title: 'Nông trại', sub: 'HTX Hà Đông', action: 'Thu hoạch' },
  { icon: <SafetyCertificateOutlined />, title: 'Kiểm định', sub: 'Chứng nhận', action: 'Đạt chuẩn' },
  { icon: <ExperimentOutlined />, title: 'Sơ chế', sub: 'Nhà máy sơ chế', action: 'Đóng gói QR' },
  { icon: <ShopOutlined />, title: 'Bàn ăn', sub: 'Quét mã QR', action: 'Xác thực', verified: true },
]

export default function HomePage() {
  const navigate = useNavigate()
  const user = useSelector((s) => s.auth.user)
  const [navSearch, setNavSearch] = useState('')
  const [heroInput, setHeroInput] = useState('')
  const [bottomInput, setBottomInput] = useState('')
  const [error, setError] = useState('')
  const [scanOpen, setScanOpen] = useState(false)

  const handleTrack = (raw) => {
    const id = extractBatchId(raw)
    if (id) {
      setError('')
      navigate(`/trace/${id}`)
    } else {
      setError('Vui lòng nhập mã số lô hàng (VD: 12) hoặc dán đường dẫn QR dạng .../trace/12.')
    }
  }

  return (
    <div style={{ minHeight: '100vh', background: '#f8faf9', color: '#111827' }}>
      {/* Top Navbar */}
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 50,
          background: 'rgba(255, 255, 255, 0.96)',
          backdropFilter: 'blur(8px)',
          borderBottom: '1px solid #e5e7eb',
        }}
      >
        <div
          style={{
            maxWidth: 1200,
            margin: '0 auto',
            padding: '0 24px',
            height: 68,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 16,
          }}
        >
          <Link to="/" style={{ display: 'flex', alignItems: 'center', gap: 10, textDecoration: 'none' }}>
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: '50%',
                overflow: 'hidden',
                border: '1px solid #dcfce7',
                background: '#fff',
                flexShrink: 0,
              }}
            >
              <img
                src="/logo.jpg"
                alt="AgriTrace"
                style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scale(1.28)' }}
              />
            </div>
            <div style={{ lineHeight: 1.15 }}>
              <div style={{ fontSize: 18, fontWeight: 700, color: '#14532d' }}>AgriTrace</div>
              <div style={{ fontSize: 11, color: '#6b7280' }}>Truy xuất nông sản</div>
            </div>
          </Link>

          <nav className="hidden md:flex items-center gap-6" style={{ fontSize: 14, fontWeight: 500 }}>
            <a href="#top" style={{ color: '#15803d', textDecoration: 'none' }}>Trang chủ</a>
            <a href="#trace-section" style={{ color: '#374151', textDecoration: 'none' }}>Truy xuất</a>
            <a href="#process-section" style={{ color: '#374151', textDecoration: 'none' }}>Quy trình</a>
            <a href="#verify-section" style={{ color: '#374151', textDecoration: 'none' }}>Quét QR</a>
          </nav>

          <Space size={10}>
            <div className="hidden lg:block" style={{ width: 200 }}>
              <Input
                prefix={<SearchOutlined style={{ color: '#9ca3af' }} />}
                placeholder="Nhập mã số lô..."
                value={navSearch}
                onChange={(e) => setNavSearch(e.target.value)}
                onPressEnter={() => handleTrack(navSearch)}
                allowClear
              />
            </div>
            {user ? (
              <Link to="/dashboard">
                <Button type="primary">Vào hệ thống</Button>
              </Link>
            ) : (
              <>
                <Link to="/login">
                  <Button type="text" style={{ fontWeight: 500 }}>Đăng nhập</Button>
                </Link>
                <Button type="primary" icon={<QrcodeOutlined />} onClick={() => setScanOpen(true)}>Quét QR</Button>
              </>
            )}
          </Space>
        </div>
      </header>

      {/* Hero Section */}
      <section
        id="top"
        style={{
          background: 'linear-gradient(180deg, #f0fdf4 0%, #f8faf9 100%)',
          padding: '48px 24px 40px',
        }}
      >
        <div id="trace-section" style={{ maxWidth: 1200, margin: '0 auto' }}>
          <Row gutter={[36, 28]} align="middle">
            {/* Left: Headline + Search + Scan QR */}
            <Col xs={24} lg={12}>
              <Tag color="green" style={{ marginBottom: 14, borderRadius: 999, padding: '2px 12px', fontWeight: 500 }}>
                Hệ thống truy xuất nguồn gốc nông sản
              </Tag>
              <Typography.Title
                level={1}
                style={{
                  margin: '0 0 14px',
                  fontSize: 'clamp(30px, 4vw, 44px)',
                  lineHeight: 1.18,
                  color: '#0f172a',
                  fontWeight: 800,
                }}
              >
                Truy xuất minh bạch
                <br />
                <span style={{ color: '#15803d' }}>Từ nông trại đến bàn ăn</span>
              </Typography.Title>
              <Typography.Paragraph style={{ fontSize: 16, color: '#475569', marginBottom: 24, maxWidth: 520 }}>
                Minh bạch hóa hành trình nông sản, kiểm chứng kết quả kiểm định chất lượng và bảo vệ an toàn thực phẩm
                trên từng lô hàng bằng chuỗi mã hóa chống giả mạo.
              </Typography.Paragraph>

              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', maxWidth: 520, marginBottom: 12 }}>
                <Input
                  size="large"
                  prefix={<SearchOutlined style={{ color: '#9ca3af' }} />}
                  placeholder="Nhập mã số lô hàng (VD: 12) hoặc dán đường dẫn QR..."
                  value={heroInput}
                  onChange={(e) => {
                    setHeroInput(e.target.value)
                    if (error) setError('')
                  }}
                  onPressEnter={() => handleTrack(heroInput)}
                  allowClear
                  style={{ flex: '1 1 260px', borderRadius: 10 }}
                />
                <Button
                  type="primary"
                  size="large"
                  onClick={() => handleTrack(heroInput)}
                  style={{ borderRadius: 10, paddingInline: 24, fontWeight: 600 }}
                >
                  Tra cứu lô hàng
                </Button>
              </div>

              {error && (
                <Alert
                  type="warning"
                  showIcon
                  message={error}
                  style={{ maxWidth: 520, marginBottom: 12 }}
                />
              )}

              <Space size={12} wrap>
                <Button
                  size="large"
                  icon={<QrcodeOutlined />}
                  onClick={() => setScanOpen(true)}
                  style={{ borderRadius: 10, background: '#fff', fontWeight: 500 }}
                >
                  Quét mã QR bằng máy ảnh
                </Button>
                {!user && (
                  <Link to="/login">
                    <Button size="large" type="link" icon={<ArrowRightOutlined />} iconPosition="end">
                      Dành cho Nông trại &amp; Cơ sở chế biến
                    </Button>
                  </Link>
                )}
              </Space>
            </Col>

            {/* Right: Hero Farm Visual + Live Trace Chain Preview Card */}
            <Col xs={24} lg={12}>
              <div style={{ position: 'relative' }}>
                <div
                  style={{
                    borderRadius: 20,
                    overflow: 'hidden',
                    boxShadow: '0 20px 45px rgba(21, 128, 61, 0.14)',
                    border: '1px solid #dcfce7',
                    background: '#fff',
                  }}
                >
                  <div style={{ position: 'relative', height: 220, overflow: 'hidden' }}>
                    <img
                      src="/images/hero-farm.jpg"
                      alt="Nông trại canh tác minh bạch AgriTrace"
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                    <div
                      style={{
                        position: 'absolute',
                        inset: 0,
                        background: 'linear-gradient(180deg, rgba(15,23,42,0.05) 35%, rgba(15,23,42,0.55) 100%)',
                      }}
                    />
                    <div
                      style={{
                        position: 'absolute',
                        bottom: 14,
                        left: 16,
                        right: 16,
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: 8,
                      }}
                    >
                      <span style={{ color: '#fff', fontWeight: 700, fontSize: 14 }}>
                        Lô #BTH-20261210 · Xoài cát Loại 1
                      </span>
                      <Tag
                        icon={<CheckCircleFilled />}
                        color="success"
                        style={{ marginInlineEnd: 0, borderRadius: 999, fontWeight: 600 }}
                      >
                        100% Dữ liệu xác thực
                      </Tag>
                    </div>
                  </div>

                  {/* 4-step visual trace chain (inspired by mockup) */}
                  <div style={{ padding: '18px 16px' }}>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(4, minmax(0, 1fr))',
                        gap: 8,
                        position: 'relative',
                      }}
                    >
                      {FLOW_NODES.map((node, idx) => (
                        <div key={node.title} style={{ textAlign: 'center', position: 'relative' }}>
                          <div
                            style={{
                              width: 44,
                              height: 44,
                              margin: '0 auto 8px',
                              borderRadius: '50%',
                              background: node.verified ? '#dcfce7' : '#f0fdf4',
                              border: `2px solid ${node.verified ? '#15803d' : '#86efac'}`,
                              color: '#15803d',
                              fontSize: 18,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            {node.icon}
                          </div>
                          {idx < FLOW_NODES.length - 1 && (
                            <div
                              className="hidden sm:block"
                              style={{
                                position: 'absolute',
                                top: 21,
                                right: -8,
                                width: 16,
                                height: 2,
                                background: '#86efac',
                              }}
                            />
                          )}
                          <div style={{ fontWeight: 700, fontSize: 12, color: '#111827' }}>{node.title}</div>
                          <div style={{ fontSize: 11, color: '#6b7280' }}>{node.sub}</div>
                          <div style={{ fontSize: 11, color: '#15803d', fontWeight: 600, marginTop: 2 }}>
                            {node.action}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </Col>
          </Row>

          {/* 4 Stats / Value Cards */}
          <Row gutter={[16, 16]} style={{ marginTop: 36 }}>
            {STATS.map((item) => (
              <Col key={item.label} xs={12} md={6}>
                <Card
                  size="small"
                  style={{
                    borderRadius: 14,
                    borderColor: '#e5e7eb',
                    boxShadow: '0 2px 8px rgba(15, 23, 42, 0.03)',
                    height: '100%',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '6px 4px' }}>
                    <div
                      style={{
                        width: 46,
                        height: 46,
                        borderRadius: 12,
                        background: '#ecfdf5',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        flexShrink: 0,
                      }}
                    >
                      {item.icon}
                    </div>
                    <div>
                      <div style={{ fontSize: 20, fontWeight: 800, color: '#14532d', lineHeight: 1.2 }}>
                        {item.value}
                      </div>
                      <div style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>{item.label}</div>
                    </div>
                  </div>
                </Card>
              </Col>
            ))}
          </Row>
        </div>
      </section>

      {/* 3-Step Process Section: From Farm to Table */}
      <section id="process-section" style={{ padding: '44px 24px 36px' }}>
        <div style={{ maxWidth: 1200, margin: '0 auto' }}>
          <div style={{ marginBottom: 24 }}>
            <Typography.Title level={2} style={{ margin: '0 0 6px', fontSize: 26, fontWeight: 800, color: '#0f172a' }}>
              Quy trình hoạt động: Từ nông trại đến bàn ăn
            </Typography.Title>
            <Typography.Text style={{ fontSize: 15, color: '#64748b' }}>
              Ba bước đơn giản đảm bảo minh bạch liên tục và toàn vẹn dữ liệu trong suốt chuỗi cung ứng nông sản.
            </Typography.Text>
          </div>

          <Row gutter={[20, 20]}>
            {PROCESS_STEPS.map((s) => (
              <Col key={s.step} xs={24} md={8}>
                <Card
                  hoverable
                  style={{
                    borderRadius: 16,
                    overflow: 'hidden',
                    borderColor: '#e5e7eb',
                    height: '100%',
                  }}
                  styles={{ body: { padding: 18 } }}
                  cover={
                    <div style={{ position: 'relative', height: 200, overflow: 'hidden', background: '#f1f5f9' }}>
                      <img
                        src={s.image}
                        alt={s.title}
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      />
                      <Tag
                        color="green"
                        style={{
                          position: 'absolute',
                          top: 12,
                          left: 12,
                          borderRadius: 999,
                          fontWeight: 600,
                          marginInlineEnd: 0,
                        }}
                      >
                        {s.tag}
                      </Tag>
                    </div>
                  }
                >
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, marginBottom: 8 }}>
                    <span style={{ fontSize: 20, fontWeight: 800, color: '#15803d' }}>{s.step}.</span>
                    <Typography.Title level={4} style={{ margin: 0, fontSize: 17, color: '#0f172a' }}>
                      {s.title}
                    </Typography.Title>
                  </div>
                  <Typography.Paragraph style={{ margin: 0, fontSize: 14, color: '#475569', lineHeight: 1.6 }}>
                    {s.desc}
                  </Typography.Paragraph>
                </Card>
              </Col>
            ))}
          </Row>
        </div>
      </section>

      {/* Bottom Instant Verification CTA Banner */}
      <section id="verify-section" style={{ padding: '12px 24px 56px' }}>
        <div style={{ maxWidth: 1200, margin: '0 auto' }}>
          <div
            style={{
              background: 'linear-gradient(135deg, #ecfdf5 0%, #dcfce7 55%, #f0fdf4 100%)',
              border: '1px solid #bbf7d0',
              borderRadius: 20,
              padding: '28px 32px',
              boxShadow: '0 10px 28px rgba(21, 128, 61, 0.08)',
            }}
          >
            <Row gutter={[24, 20]} align="middle">
              <Col xs={24} lg={10}>
                <Typography.Title level={3} style={{ margin: '0 0 8px', color: '#14532d', fontWeight: 800 }}>
                  Xác thực nông sản ngay lập tức
                </Typography.Title>
                <Typography.Paragraph style={{ margin: 0, color: '#374151', fontSize: 14 }}>
                  Quét mã QR trên sản phẩm hoặc nhập mã số lô hàng để kiểm tra nông trại gốc, kết quả kiểm định và toàn bộ
                  các mốc sơ chế, vận chuyển.
                </Typography.Paragraph>
              </Col>

              <Col xs={24} lg={9}>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <Input
                    size="large"
                    placeholder="Nhập mã số lô hàng..."
                    value={bottomInput}
                    onChange={(e) => setBottomInput(e.target.value)}
                    onPressEnter={() => handleTrack(bottomInput)}
                    style={{ flex: '1 1 180px', borderRadius: 10, background: '#fff' }}
                  />
                  <Button
                    type="primary"
                    size="large"
                    onClick={() => handleTrack(bottomInput)}
                    style={{ borderRadius: 10, fontWeight: 600 }}
                  >
                    Xác thực ngay
                  </Button>
                </div>
              </Col>

              <Col xs={24} lg={5} style={{ textAlign: 'center' }}>
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setScanOpen(true)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setScanOpen(true) }}
                  style={{
                    display: 'inline-flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 6,
                    background: '#fff',
                    border: '1px solid #bbf7d0',
                    borderRadius: 14,
                    padding: '12px 20px',
                    boxShadow: '0 4px 12px rgba(21, 128, 61, 0.08)',
                    cursor: 'pointer',
                  }}
                >
                  <QrcodeOutlined style={{ fontSize: 40, color: '#15803d' }} />
                  <span style={{ fontSize: 12, fontWeight: 600, color: '#14532d' }}>Quét bằng máy ảnh</span>
                </div>
              </Col>
            </Row>
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer style={{ background: '#f1f7f3', borderTop: '1px solid #e2ece6', padding: '48px 24px 24px' }}>
        <div style={{ maxWidth: 1200, margin: '0 auto' }}>
          <Row gutter={[32, 28]}>
            {/* Cột 1: Thương hiệu & tiêu chuẩn */}
            <Col xs={24} sm={12} lg={8}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
                <div
                  style={{
                    width: 52,
                    height: 52,
                    borderRadius: '50%',
                    overflow: 'hidden',
                    border: '2px solid #bbf7d0',
                    background: '#fff',
                    flexShrink: 0,
                  }}
                >
                  <img
                    src="/logo.jpg"
                    alt="AgriTrace"
                    style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scale(1.28)' }}
                  />
                </div>
                <div>
                  <div style={{ fontSize: 18, fontWeight: 800, color: '#14532d', lineHeight: 1.2 }}>AgriTrace</div>
                  <div style={{ fontSize: 13, color: '#475569', marginTop: 3, maxWidth: 260, lineHeight: 1.45 }}>
                    Nền tảng truy xuất nguồn gốc nông sản minh bạch từ nông trại đến bàn ăn
                  </div>
                </div>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 16 }}>
                {['VietGAP', 'GlobalGAP', 'ISO 22000'].map((std) => (
                  <span
                    key={std}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      padding: '3px 10px',
                      borderRadius: 6,
                      fontSize: 12,
                      fontWeight: 600,
                      color: '#15803d',
                      background: '#dcfce7',
                    }}
                  >
                    <CheckOutlined style={{ fontSize: 10 }} />
                    {std}
                  </span>
                ))}
              </div>

              <Space size={14} style={{ color: '#64748b', fontSize: 17 }}>
                <a href="#top" aria-label="Facebook" style={{ color: '#64748b' }}><FacebookFilled /></a>
                <a href="#top" aria-label="YouTube" style={{ color: '#64748b' }}><YoutubeFilled /></a>
                <a href="#top" aria-label="LinkedIn" style={{ color: '#64748b' }}><LinkedinFilled /></a>
                <a href="#top" aria-label="Website" style={{ color: '#64748b' }}><GlobalOutlined /></a>
              </Space>
            </Col>

            {/* Cột 2: Tính năng */}
            <Col xs={12} sm={12} lg={5}>
              <div style={{ fontWeight: 700, fontSize: 15, color: '#0f172a', marginBottom: 14 }}>Tính năng</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 9, fontSize: 13.5 }}>
                <a href="#trace-section" style={{ color: '#475569', textDecoration: 'none' }}>Truy xuất mã lô</a>
                <button
                  type="button"
                  onClick={() => setScanOpen(true)}
                  style={{
                    color: '#475569',
                    background: 'transparent',
                    border: 0,
                    padding: 0,
                    textAlign: 'left',
                    cursor: 'pointer',
                    fontSize: 13.5,
                  }}
                >
                  Quét mã QR
                </button>
                <Link to={user ? '/seasons' : '/login'} style={{ color: '#475569', textDecoration: 'none' }}>Quản lý mùa vụ</Link>
                <Link to={user ? '/inspections' : '/login'} style={{ color: '#475569', textDecoration: 'none' }}>Kiểm định &amp; Chứng nhận</Link>
                <Link to={user ? '/batches' : '/login'} style={{ color: '#475569', textDecoration: 'none' }}>Phân phối &amp; Vận chuyển</Link>
              </div>
            </Col>

            {/* Cột 3: Đối tượng sử dụng */}
            <Col xs={12} sm={12} lg={5}>
              <div style={{ fontWeight: 700, fontSize: 15, color: '#0f172a', marginBottom: 14 }}>Đối tượng sử dụng</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 9, fontSize: 13.5, color: '#475569' }}>
                <span>Nông trại &amp; Hợp tác xã</span>
                <span>Cơ sở sơ chế &amp; Đóng gói</span>
                <span>Đơn vị kiểm định</span>
                <span>Người tiêu dùng</span>
                <span>Doanh nghiệp phân phối</span>
              </div>
            </Col>

            {/* Cột 4: Liên hệ & Hỗ trợ */}
            <Col xs={24} sm={12} lg={6}>
              <div style={{ fontWeight: 700, fontSize: 15, color: '#0f172a', marginBottom: 14 }}>Liên hệ &amp; Hỗ trợ</div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: 13.5, color: '#475569', marginBottom: 16 }}>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <MailOutlined style={{ color: '#15803d' }} /> Email: support@agritrace.vn
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <PhoneOutlined style={{ color: '#15803d' }} /> Hotline: 1900 6868
                </span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                  <EnvironmentOutlined style={{ color: '#15803d' }} /> Địa chỉ: Hà Nội, Việt Nam
                </span>
              </div>
              <Link to={user ? '/dashboard' : '/login'}>
                <Button
                  icon={<LoginOutlined />}
                  style={{
                    borderColor: '#15803d',
                    color: '#14532d',
                    background: '#fff',
                    borderRadius: 8,
                    fontWeight: 600,
                  }}
                >
                  {user ? 'Vào hệ thống' : 'Đăng nhập hệ thống'}
                </Button>
              </Link>
            </Col>
          </Row>

          {/* Dòng bản quyền dưới cùng */}
          <div
            style={{
              marginTop: 32,
              paddingTop: 18,
              borderTop: '1px solid #dde7e1',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: 12,
              fontSize: 12.5,
              color: '#64748b',
            }}
          >
            <span>© 2026 AgriTrace. Bảo lưu mọi quyền.</span>
            <Space size={10} wrap>
              <a href="#top" style={{ color: '#64748b', textDecoration: 'none' }}>Điều khoản sử dụng</a>
              <span>·</span>
              <a href="#top" style={{ color: '#64748b', textDecoration: 'none' }}>Chính sách bảo mật</a>
              <span>·</span>
              <a href="#how-it-works" style={{ color: '#64748b', textDecoration: 'none' }}>Hướng dẫn tra cứu</a>
            </Space>
          </div>
        </div>
      </footer>
      <QrScannerModal open={scanOpen} onClose={() => setScanOpen(false)} />
    </div>
  )
}
