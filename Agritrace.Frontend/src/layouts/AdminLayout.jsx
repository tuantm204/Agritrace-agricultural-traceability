import {
  AlertOutlined,
  AppstoreOutlined,
  BankOutlined,
  BellOutlined,
  CalendarOutlined,
  DashboardOutlined,
  DownOutlined,
  InboxOutlined,
  LogoutOutlined,
  NodeIndexOutlined,
  QrcodeOutlined,
  SafetyCertificateOutlined,
  TeamOutlined,
  UserOutlined,
} from '@ant-design/icons'
import { Avatar, Divider, Dropdown, Layout, Menu, Space, Tag, Typography } from 'antd'
import { useSelector } from 'react-redux'
import { Link, Outlet, useLocation, useNavigate } from 'react-router-dom'
import { can, canViewSeasons } from '../config/permissions'
import NotificationBell from '../features/notifications/NotificationBell'
import { useLogout } from '../features/auth/useLogout'
import { roleLabel } from '../config/roles'

const { Header, Sider, Content } = Layout

// permission: khóa trong config/permissions.js (bỏ trống = mọi user đã đăng nhập)
const ALL_ITEMS = [
  { path: '/dashboard', label: 'Tổng quan', icon: <DashboardOutlined /> },
  { path: '/analytics/traceback', label: 'Truy vết ngược', icon: <NodeIndexOutlined />, permission: 'analytics.traceback' },
  { path: '/organizations', label: 'Tổ chức', icon: <BankOutlined />, permission: 'organizations.manage' },
  { path: '/users', label: 'Người dùng', icon: <TeamOutlined />, permission: 'users.manage' },
  { path: '/products', label: 'Sản phẩm', icon: <AppstoreOutlined /> },
  { path: '/seasons', label: 'Mùa vụ', icon: <CalendarOutlined />, visible: canViewSeasons },
  { path: '/batches', label: 'Lô hàng', icon: <InboxOutlined /> },
  { path: '/inspections', label: 'Kiểm định', icon: <SafetyCertificateOutlined />, permission: 'inspections.read' },
  { path: '/recalls', label: 'Thu hồi', icon: <AlertOutlined />, permission: 'recalls.manage' },
  { path: '/notifications', label: 'Thông báo', icon: <BellOutlined /> },
  { path: '/scan', label: 'Tra cứu QR', icon: <QrcodeOutlined />, external: true },
]

export default function AdminLayout() {
  const { pathname } = useLocation()
  const navigate = useNavigate()
  const user = useSelector((s) => s.auth.user)
  const logout = useLogout()

  const visibleItems = ALL_ITEMS.filter(
    (i) => (!i.permission || can(user?.role, i.permission)) && (!i.visible || i.visible(user)),
  )
  const activeItem = visibleItems.find((i) => pathname === i.path || (i.path !== '/' && pathname.startsWith(`${i.path}/`)))
  const pageTitle = activeItem?.label ?? (pathname.startsWith('/profile') ? 'Hồ sơ cá nhân' : 'AgriTrace')

  const menuItems = visibleItems.map((i) => ({
    key: i.path,
    icon: i.icon,
    label: i.external
      ? <a href={i.path} target="_blank" rel="noreferrer">{i.label}</a>
      : <Link to={i.path}>{i.label}</Link>,
  }))

  const userMenu = {
    items: [
      { key: 'profile', icon: <UserOutlined />, label: 'Hồ sơ cá nhân', onClick: () => navigate('/profile') },
      { type: 'divider' },
      { key: 'logout', icon: <LogoutOutlined />, label: 'Đăng xuất', danger: true, onClick: logout },
    ],
  }

  return (
    <Layout style={{ minHeight: '100vh' }}>
      <Sider
        theme="light"
        width={232}
        breakpoint="lg"
        collapsedWidth={0}
        style={{
          position: 'sticky',
          top: 0,
          height: '100vh',
          borderRight: '1px solid #f0f0f0',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', height: '100%' }}>
          <Link
            to="/"
            title="Về trang chủ tra cứu"
            style={{
              height: 60,
              padding: '0 18px',
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              borderBottom: '1px solid #f0f0f0',
              textDecoration: 'none',
            }}
          >
            <div
              style={{
                width: 40,
                height: 40,
                borderRadius: '50%',
                overflow: 'hidden',
                flexShrink: 0,
                background: '#fff',
                border: '1px solid #dcfce7',
              }}
            >
              <img
                src="/logo.jpg"
                alt="AgriTrace"
                style={{ width: '100%', height: '100%', objectFit: 'cover', transform: 'scale(1.28)' }}
              />
            </div>
            <div style={{ lineHeight: 1.2 }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#14532d' }}>AgriTrace</div>
              <div style={{ fontSize: 11, color: '#6b7280' }}>Truy xuất nông sản</div>
            </div>
          </Link>

          <Menu
            mode="inline"
            selectedKeys={activeItem ? [activeItem.path] : []}
            items={menuItems}
            style={{ flex: 1, overflowY: 'auto', borderInlineEnd: 0, padding: '10px 0' }}
          />
        </div>
      </Sider>

      <Layout>
        <Header
          style={{
            height: 60,
            lineHeight: 'normal',
            background: '#fff',
            padding: '0 24px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderBottom: '1px solid #f0f0f0',
            position: 'sticky',
            top: 0,
            zIndex: 10,
          }}
        >
          <Space size="small" align="center">
            <Typography.Text strong style={{ fontSize: 15, color: '#111827' }}>
              {pageTitle}
            </Typography.Text>
            {user?.role !== 'INSPECTOR' && user?.organizationName && (
              <>
                <Divider type="vertical" style={{ margin: '0 4px' }} />
                <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                  {user.organizationName}
                </Typography.Text>
              </>
            )}
          </Space>

          <Space size={14} align="center">
            <NotificationBell />
            {user && (
              <Dropdown menu={userMenu} trigger={['click']} placement="bottomRight">
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    cursor: 'pointer',
                    padding: '4px 10px 4px 6px',
                    borderRadius: 999,
                    border: '1px solid #f0f0f0',
                    background: '#fafafa',
                  }}
                >
                  <Avatar size={28} style={{ background: '#15803d', fontSize: 13, fontWeight: 600 }}>
                    {user.fullName?.charAt(0)?.toUpperCase() || 'U'}
                  </Avatar>
                  <Typography.Text strong style={{ fontSize: 13 }}>
                    {user.fullName}
                  </Typography.Text>
                  <Tag color="green" style={{ marginInlineEnd: 0, borderRadius: 999, fontSize: 11 }}>
                    {roleLabel(user.role)}
                  </Tag>
                  <DownOutlined style={{ fontSize: 10, color: '#9ca3af' }} />
                </div>
              </Dropdown>
            )}
          </Space>
        </Header>

        <Content style={{ margin: 24 }}>
          <Outlet />
        </Content>
      </Layout>
    </Layout>
  )
}
