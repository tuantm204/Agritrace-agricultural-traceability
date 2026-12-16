import { useState } from 'react'
import dayjs from 'dayjs'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert, App as AntApp, Avatar, Button, Card, Col, DatePicker, Descriptions, Form, Input, Modal, Popconfirm, Row, Select, Space, Spin, Tabs,
  Tag, Typography, Upload,
} from 'antd'
import { useDispatch, useSelector } from 'react-redux'
import { setUser } from '../../app/store'
import { roleLabel } from '../../config/roles'
import { assetUrl } from '../../utils/assetUrl'
import { parseError } from '../../utils/errorHandler'
import { usersApi } from '../users/api'
import { authApi } from './api'
import { useLogout } from './useLogout'

const GENDER_LABEL = { MALE: 'Nam', FEMALE: 'Nữ', OTHER: 'Khác' }
const genderOptions = Object.entries(GENDER_LABEL).map(([value, label]) => ({ value, label }))
const ORG_TYPE_LABEL = { FARM: 'Nông trại', PROCESSOR: 'Cơ sở chế biến', DISTRIBUTOR: 'Nhà phân phối', RETAILER: 'Nhà bán lẻ' }
const AVATAR_MAX_BYTES = 2 * 1024 * 1024
const EMPTY = <Typography.Text type="secondary">Chưa cập nhật</Typography.Text>

const reject = (msg) => Promise.reject(new Error(msg))
const fmtDate = (v) => (v ? dayjs(v).format('DD/MM/YYYY') : null)
const maskNationalId = (v) => (v && v.length >= 6 ? `${v.slice(0, 3)}${'•'.repeat(v.length - 6)}${v.slice(-3)}` : v)
const normalizePhone = (v = '') => {
  let s = v.replace(/[\s.-]/g, '')
  if (s.startsWith('+84')) s = '0' + s.slice(3)
  else if (s.startsWith('84') && s.length === 11) s = '0' + s.slice(2)
  return s
}

const phoneRule = {
  validator: (_, v) =>
    !v || /^0[35789]\d{8}$/.test(normalizePhone(v)) ? Promise.resolve() : reject('Số điện thoại 10 số, bắt đầu bằng 03/05/07/08/09'),
}
const nationalIdRule = { pattern: /^(\d{12}|\d{9})$/, message: 'CCCD gồm 12 chữ số (hoặc CMND 9 chữ số)' }
const dobRule = {
  validator: (_, v) => {
    if (!v) return Promise.resolve()
    if (v.isAfter(dayjs(), 'day')) return reject('Ngày sinh không được ở tương lai')
    const age = dayjs().diff(v, 'year')
    if (age < 18) return reject('Phải đủ 18 tuổi')
    if (age > 100) return reject('Ngày sinh không hợp lệ')
    return Promise.resolve()
  },
}
const newPasswordRules = (email) => [
  { required: true, message: 'Nhập mật khẩu mới' },
  { min: 8, max: 72, message: 'Mật khẩu từ 8 đến 72 ký tự' },
  {
    validator: (_, v) =>
      !v || (/[A-Z]/.test(v) && /[a-z]/.test(v) && /\d/.test(v) && /[^A-Za-z0-9]/.test(v) && !/\s/.test(v))
        ? Promise.resolve()
        : reject('Cần có chữ hoa, chữ thường, chữ số, ký tự đặc biệt và không có khoảng trắng'),
  },
  {
    validator: (_, v) => {
      const local = (email || '').split('@')[0].trim().toLowerCase()
      return !v || local.length < 3 || !v.toLowerCase().includes(local) ? Promise.resolve() : reject('Mật khẩu không được chứa tên email')
    },
  },
  ({ getFieldValue }) => ({
    validator: (_, v) => (!v || v !== getFieldValue('currentPassword') ? Promise.resolve() : reject('Mật khẩu mới phải khác mật khẩu hiện tại')),
  }),
]

function ErrorAlert({ error }) {
  if (!error) return null
  return <Alert className="mb-3" type="error" showIcon message={parseError(error).messages.join(' | ')} />
}

export default function ProfilePage() {
  const { message } = AntApp.useApp()
  const authUser = useSelector((s) => s.auth.user)
  const dispatch = useDispatch()
  const qc = useQueryClient()
  const logout = useLogout()
  const [editing, setEditing] = useState(false)
  const [showNationalId, setShowNationalId] = useState(false)
  const [avatarError, setAvatarError] = useState(null)
  const [traceId, setTraceId] = useState('')
  const [form] = Form.useForm()
  const [pwForm] = Form.useForm()
  const newPasswordValue = Form.useWatch('newPassword', pwForm) || ''
  const id = authUser?.userId
  const queryKey = ['users', id, 'profile']

  const profileQuery = useQuery({ queryKey, queryFn: () => usersApi.getById(id), enabled: Boolean(id) })
  const profile = profileQuery.data

  const sync = (dto) => {
    qc.setQueryData(queryKey, dto)
    dispatch(setUser({ ...authUser, fullName: dto.fullName }))
  }

  const updateMutation = useMutation({
    mutationFn: (v) =>
      usersApi.update(id, {
        fullName: v.fullName.trim(),
        role: null,
        phoneNumber: v.phoneNumber ? normalizePhone(v.phoneNumber) : null,
        address: v.address?.trim() || null,
        dateOfBirth: v.dateOfBirth ? v.dateOfBirth.format('YYYY-MM-DD') : null,
        nationalId: v.nationalId?.trim() || null,
        gender: v.gender ?? null,
      }),
    onSuccess: (dto) => {
      sync(dto)
      setEditing(false)
      message.success('Đã cập nhật thông tin cá nhân.')
    },
  })
  const avatarMutation = useMutation({
    mutationFn: (file) => usersApi.uploadAvatar(id, file),
    onSuccess: (dto) => {
      sync(dto)
      message.success('Đã cập nhật ảnh đại diện.')
    },
  })
  const removeAvatarMutation = useMutation({
    mutationFn: () => usersApi.deleteAvatar(id),
    onSuccess: (dto) => {
      sync(dto)
      message.success('Đã xóa ảnh đại diện.')
    },
  })
  const passwordMutation = useMutation({
    mutationFn: (v) => authApi.changePassword(v),
    onSuccess: async () => {
      await logout()
      Modal.success({ title: 'Đổi mật khẩu thành công', content: 'Vui lòng đăng nhập lại bằng mật khẩu mới.' })
    },
  })

  const openEdit = () => {
    updateMutation.reset()
    form.setFieldsValue({
      fullName: profile.fullName,
      phoneNumber: profile.phoneNumber,
      address: profile.address,
      dateOfBirth: profile.dateOfBirth ? dayjs(profile.dateOfBirth) : null,
      nationalId: profile.nationalId,
      gender: profile.gender,
    })
    setEditing(true)
  }

  const pickAvatar = (file) => {
    if (!['image/jpeg', 'image/png'].includes(file.type)) setAvatarError('Chỉ chấp nhận ảnh JPG hoặc PNG.')
    else if (file.size > AVATAR_MAX_BYTES) setAvatarError('Ảnh đại diện tối đa 2 MB.')
    else {
      setAvatarError(null)
      avatarMutation.mutate(file)
    }
    return false
  }

  const goTrace = () => {
    const v = traceId.trim()
    if (/^\d+$/.test(v)) window.open(`/trace/${v}`, '_blank', 'noopener')
  }

  if (profileQuery.isLoading || !profile) {
    return profileQuery.isError ? <ErrorAlert error={profileQuery.error} /> : <Spin className="block mx-auto mt-10" />
  }

  const pwChecks = [
    { label: 'Từ 8–72 ký tự', ok: newPasswordValue.length >= 8 && newPasswordValue.length <= 72 },
    { label: 'Có chữ hoa & chữ thường', ok: /[A-Z]/.test(newPasswordValue) && /[a-z]/.test(newPasswordValue) },
    { label: 'Có chữ số & ký tự đặc biệt', ok: /\d/.test(newPasswordValue) && /[^A-Za-z0-9]/.test(newPasswordValue) },
    { label: 'Không chứa khoảng trắng', ok: newPasswordValue.length > 0 && !/\s/.test(newPasswordValue) },
  ]

  const isInspector = (profile.role || authUser?.role) === 'INSPECTOR'
  const orgName = isInspector ? null : (profile.organizationName || authUser?.organizationName)
  const orgType = isInspector ? null : (ORG_TYPE_LABEL[authUser?.organizationType] || authUser?.organizationType)

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Typography.Title level={4} style={{ margin: 0 }}>Hồ sơ cá nhân</Typography.Title>

      <Row gutter={[16, 16]}>
        <Col xs={24} lg={8}>
          <Space direction="vertical" size={16} style={{ width: '100%' }}>
            <Card size="small">
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', gap: 8, padding: '8px 0' }}>
                <Avatar size={104} src={assetUrl(profile.avatarUrl)} style={{ background: '#15803d', fontSize: 38 }}>
                  {profile.fullName?.charAt(0)?.toUpperCase()}
                </Avatar>
                <Typography.Title level={4} style={{ margin: '4px 0 0' }}>{profile.fullName}</Typography.Title>
                <Typography.Text type="secondary">{profile.email}</Typography.Text>
                <Space wrap size="small">
                  <Tag color="green">{roleLabel(profile.role)}</Tag>
                  <Tag color={profile.isActive ? 'blue' : 'red'}>{profile.isActive ? 'Đang hoạt động' : 'Đã khóa'}</Tag>
                </Space>
                {orgName && (
                  <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                    {orgName}{orgType ? ` (${orgType})` : ''}
                  </Typography.Text>
                )}
                <Space style={{ marginTop: 8 }} wrap>
                  <Upload accept=".jpg,.jpeg,.png" showUploadList={false} beforeUpload={pickAvatar}>
                    <Button size="small" type="primary" ghost loading={avatarMutation.isPending}>Đổi ảnh đại diện</Button>
                  </Upload>
                  {profile.avatarUrl && (
                    <Popconfirm
                      title="Xóa ảnh đại diện?"
                      okText="Xóa"
                      cancelText="Hủy"
                      onConfirm={() => removeAvatarMutation.mutate()}
                    >
                      <Button size="small" danger loading={removeAvatarMutation.isPending}>Xóa ảnh</Button>
                    </Popconfirm>
                  )}
                </Space>
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>JPG hoặc PNG, tối đa 2 MB</Typography.Text>
                {avatarError && <Alert type="error" showIcon message={avatarError} style={{ width: '100%', textAlign: 'left' }} />}
                <ErrorAlert error={avatarMutation.error || removeAvatarMutation.error} />
              </div>
            </Card>

            <Card size="small" title="Tra cứu nguồn gốc công khai">
              <Space direction="vertical" size={12} style={{ width: '100%' }}>
                <Typography.Paragraph type="secondary" style={{ fontSize: 13, marginBottom: 0 }}>
                  Nhập mã số lô hoặc quét QR để xem trang truy xuất nguồn gốc dành cho người mua.
                </Typography.Paragraph>
                <Space.Compact style={{ width: '100%' }}>
                  <Input placeholder="Mã số lô, VD: 15" value={traceId} onChange={(e) => setTraceId(e.target.value)} onPressEnter={goTrace} />
                  <Button type="primary" onClick={goTrace} disabled={!/^\d+$/.test(traceId.trim())}>Tra cứu</Button>
                </Space.Compact>
                <Button block onClick={() => window.open('/scan', '_blank', 'noopener')}>Mở máy quét QR</Button>
              </Space>
            </Card>
          </Space>
        </Col>

        <Col xs={24} lg={16}>
          <Card size="small">
            <Tabs
              defaultActiveKey="info"
              items={[
                {
                  key: 'info',
                  label: 'Thông tin cá nhân',
                  children: (
                    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                      <Space style={{ justifyContent: 'space-between', width: '100%' }}>
                        <Typography.Text strong>Thông tin liên hệ &amp; định danh</Typography.Text>
                        <Button type="primary" size="small" onClick={openEdit}>Cập nhật thông tin</Button>
                      </Space>
                      <Descriptions bordered size="small" column={{ xs: 1, md: 2 }}>
                        <Descriptions.Item label="Họ và tên">{profile.fullName}</Descriptions.Item>
                        <Descriptions.Item label="Email">{profile.email}</Descriptions.Item>
                        <Descriptions.Item label="Số điện thoại">{profile.phoneNumber || EMPTY}</Descriptions.Item>
                        <Descriptions.Item label="Giới tính">{GENDER_LABEL[profile.gender] || EMPTY}</Descriptions.Item>
                        <Descriptions.Item label="Ngày sinh">{fmtDate(profile.dateOfBirth) || EMPTY}</Descriptions.Item>
                        <Descriptions.Item label="CCCD/CMND">
                          {profile.nationalId ? (
                            <Space size="small">
                              <span>{showNationalId ? profile.nationalId : maskNationalId(profile.nationalId)}</span>
                              <Button
                                type="link"
                                size="small"
                                style={{ padding: 0, height: 'auto' }}
                                onClick={() => setShowNationalId((v) => !v)}
                              >
                                {showNationalId ? 'Ẩn' : 'Hiện'}
                              </Button>
                            </Space>
                          ) : EMPTY}
                        </Descriptions.Item>
                        <Descriptions.Item label="Địa chỉ" span={2}>{profile.address || EMPTY}</Descriptions.Item>
                      </Descriptions>

                      <Typography.Text strong style={{ display: 'block', marginTop: 8 }}>Tài khoản &amp; tổ chức</Typography.Text>
                      <Descriptions bordered size="small" column={{ xs: 1, md: 2 }}>
                        <Descriptions.Item label="Mã tài khoản">#{profile.userId}</Descriptions.Item>
                        <Descriptions.Item label="Vai trò">
                          <Tag color="green">{roleLabel(profile.role)}</Tag>
                        </Descriptions.Item>
                        <Descriptions.Item label="Tổ chức">{orgName || EMPTY}</Descriptions.Item>
                        <Descriptions.Item label="Loại tổ chức">{orgType || EMPTY}</Descriptions.Item>
                        <Descriptions.Item label="Trạng thái">
                          <Tag color={profile.isActive ? 'blue' : 'red'}>{profile.isActive ? 'Đang hoạt động' : 'Đã khóa'}</Tag>
                        </Descriptions.Item>
                        <Descriptions.Item label="Ngày tạo">{fmtDate(profile.createdAt) || EMPTY}</Descriptions.Item>
                      </Descriptions>
                    </Space>
                  ),
                },
                {
                  key: 'security',
                  label: 'Đổi mật khẩu',
                  children: (
                    <div style={{ maxWidth: 460 }}>
                      <ErrorAlert error={passwordMutation.error} />
                      <Form form={pwForm} layout="vertical" onFinish={(v) => passwordMutation.mutate(v)}>
                        <Form.Item name="currentPassword" label="Mật khẩu hiện tại" rules={[{ required: true, message: 'Vui lòng nhập mật khẩu hiện tại' }]}>
                          <Input.Password autoComplete="current-password" placeholder="Nhập mật khẩu hiện tại" />
                        </Form.Item>
                        <Form.Item
                          name="newPassword"
                          label="Mật khẩu mới"
                          dependencies={['currentPassword']}
                          rules={newPasswordRules(profile.email)}
                          style={{ marginBottom: 10 }}
                        >
                          <Input.Password autoComplete="new-password" placeholder="Nhập mật khẩu mới" />
                        </Form.Item>
                        <div style={{ marginBottom: 18 }}>
                          <Space wrap size={[6, 6]}>
                            {pwChecks.map((c) => (
                              <Tag key={c.label} color={c.ok ? 'green' : 'default'} style={{ marginInlineEnd: 0 }}>
                                {c.ok ? '✓' : '•'} {c.label}
                              </Tag>
                            ))}
                          </Space>
                        </div>
                        <Form.Item
                          name="confirmNewPassword"
                          label="Xác nhận mật khẩu mới"
                          dependencies={['newPassword']}
                          rules={[
                            { required: true, message: 'Vui lòng nhập lại mật khẩu mới' },
                            ({ getFieldValue }) => ({
                              validator: (_, v) => (!v || v === getFieldValue('newPassword') ? Promise.resolve() : reject('Mật khẩu xác nhận không khớp')),
                            }),
                          ]}
                          style={{ marginBottom: 16 }}
                        >
                          <Input.Password autoComplete="new-password" placeholder="Nhập lại mật khẩu mới" />
                        </Form.Item>
                        <Alert
                          style={{ marginBottom: 16 }}
                          type="info"
                          showIcon
                          message="Sau khi đổi mật khẩu thành công, bạn sẽ được đăng xuất khỏi mọi thiết bị để đảm bảo an toàn."
                        />
                        <Button type="primary" htmlType="submit" loading={passwordMutation.isPending}>Cập nhật mật khẩu</Button>
                      </Form>
                    </div>
                  ),
                },
              ]}
            />
          </Card>
        </Col>
      </Row>

      <Modal
        title="Cập nhật thông tin cá nhân"
        open={editing}
        onCancel={() => setEditing(false)}
        onOk={() => form.submit()}
        okText="Lưu thay đổi"
        cancelText="Hủy"
        confirmLoading={updateMutation.isPending}
        destroyOnHidden
      >
        <ErrorAlert error={updateMutation.error} />
        <Form form={form} layout="vertical" onFinish={(v) => updateMutation.mutate(v)}>
          <Form.Item name="fullName" label="Họ và tên" rules={[{ required: true, whitespace: true, message: 'Vui lòng nhập họ và tên' }, { max: 100 }]}>
            <Input placeholder="VD: Nguyễn Văn An" />
          </Form.Item>
          <Row gutter={12}>
            <Col xs={24} sm={12}>
              <Form.Item name="phoneNumber" label="Số điện thoại" rules={[phoneRule]}>
                <Input placeholder="VD: 0912345678" />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item name="gender" label="Giới tính">
                <Select allowClear placeholder="Chọn giới tính" options={genderOptions} />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item name="dateOfBirth" label="Ngày sinh" rules={[dobRule]}>
                <DatePicker format="DD/MM/YYYY" placeholder="Chọn ngày sinh" style={{ width: '100%' }} disabledDate={(d) => d.isAfter(dayjs(), 'day')} />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item name="nationalId" label="CCCD/CMND" rules={[nationalIdRule]}>
                <Input placeholder="12 chữ số" />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="address" label="Địa chỉ" rules={[{ max: 255 }]}>
            <Input.TextArea rows={2} placeholder="Số nhà, xã/phường, quận/huyện, tỉnh/thành phố" />
          </Form.Item>
        </Form>
      </Modal>
    </Space>
  )
}
