import { useEffect, useMemo, useState } from 'react'
import dayjs from 'dayjs'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert, App as AntApp, Avatar, Button, Card, Col, DatePicker, Descriptions, Drawer, Form, Input, Modal, Row, Select, Space, Spin, Statistic,
  Switch, Table, Tag, Tooltip, Typography, Upload,
} from 'antd'
import { useSelector } from 'react-redux'
import { usersApi } from './api'
import { organizationsApi } from '../organizations/api'
import { ROLES, roleLabel } from '../../config/roles'
import { API_BASE_URL } from '../../config/env'
import { parseError } from '../../utils/errorHandler'

const ROLE_COLOR = {
  ADMIN: 'red',
  ORGADMIN: 'blue',
  FARMER: 'green',
  OPERATOR: 'orange',
  INSPECTOR: 'purple',
}
const allRoleOptions = Object.values(ROLES).map((v) => ({ value: v, label: roleLabel(v) }))
const genderOptions = [
  { value: 'MALE', label: 'Nam' },
  { value: 'FEMALE', label: 'Nữ' },
  { value: 'OTHER', label: 'Khác' },
]
const genderLabel = Object.fromEntries(genderOptions.map((o) => [o.value, o.label]))
const MIN_AGE = 18
const MAX_AGE = 100
const AVATAR_MAX_BYTES = 2 * 1024 * 1024

const normalizePhone = (v = '') => {
  let s = v.replace(/[\s.-]/g, '')
  if (s.startsWith('+84')) s = '0' + s.slice(3)
  else if (s.startsWith('84') && s.length === 11) s = '0' + s.slice(2)
  return s
}

const assetUrl = (url) => {
  if (!url) return undefined
  if (/^https?:\/\//.test(url)) return url
  return /^https?:\/\//.test(API_BASE_URL) ? new URL(API_BASE_URL).origin + url : url
}

const reject = (msg) => Promise.reject(new Error(msg))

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
    if (age < MIN_AGE) return reject(`Người dùng phải đủ ${MIN_AGE} tuổi`)
    if (age > MAX_AGE) return reject('Ngày sinh không hợp lệ')
    return Promise.resolve()
  },
}
const passwordRules = [
  { required: true, message: 'Nhập mật khẩu' },
  { min: 8, max: 72, message: 'Mật khẩu từ 8 đến 72 ký tự' },
  {
    validator: (_, v) =>
      !v || (/[A-Z]/.test(v) && /[a-z]/.test(v) && /\d/.test(v) && /[^A-Za-z0-9]/.test(v) && !/\s/.test(v))
        ? Promise.resolve()
        : reject('Cần có chữ hoa, chữ thường, chữ số, ký tự đặc biệt và không có khoảng trắng'),
  },
  ({ getFieldValue }) => ({
    validator: (_, v) => {
      const local = (getFieldValue('email') || '').split('@')[0].trim().toLowerCase()
      return !v || local.length < 3 || !v.toLowerCase().includes(local) ? Promise.resolve() : reject('Mật khẩu không được chứa tên email')
    },
  }),
]

const req = (on, msg) => (on ? [{ required: true, message: msg }] : [])

function ErrorAlert({ error }) {
  if (!error) return null
  return <Alert style={{ marginBottom: 12 }} type="error" showIcon message={parseError(error).messages.join(' | ')} />
}

export default function UsersPage() {
  const qc = useQueryClient()
  const me = useSelector((s) => s.auth.user)
  const isAdmin = me?.role === ROLES.ADMIN
  const roleOptions = isAdmin
    ? allRoleOptions
    : allRoleOptions.filter((o) => o.value !== ROLES.ADMIN && o.value !== ROLES.INSPECTOR)

  const [filters, setFilters] = useState({ page: 1, pageSize: 10 })
  const [viewingId, setViewingId] = useState(null)
  const [editing, setEditing] = useState(null)
  const [avatarFile, setAvatarFile] = useState(null)
  const [avatarPreview, setAvatarPreview] = useState(null)
  const [avatarError, setAvatarError] = useState(null)
  const [form] = Form.useForm()
  const selectedRole = Form.useWatch('role', form)
  const [modal, contextHolder] = Modal.useModal()
  const { message } = AntApp.useApp()

  const isEdit = Boolean(editing?.userId)
  const isCreate = editing !== null && !isEdit

  const query = useQuery({
    queryKey: ['users', filters],
    queryFn: () => usersApi.list(filters),
    placeholderData: keepPreviousData,
  })
  const orgsQuery = useQuery({
    queryKey: ['organizations', 'all'],
    queryFn: () => organizationsApi.list({ page: 1, pageSize: 100 }),
    enabled: isAdmin,
  })
  // Danh sách che CCCD nên khi sửa hoặc xem chi tiết phải lấy chi tiết.
  const activeDetailId = editing?.userId ?? viewingId
  const detailQuery = useQuery({
    queryKey: ['users', 'detail', activeDetailId],
    queryFn: () => usersApi.getById(activeDetailId),
    enabled: Boolean(activeDetailId),
  })
  const detail = detailQuery.data
  const refresh = () => qc.invalidateQueries({ queryKey: ['users'] })

  const items = useMemo(() => query.data?.items ?? [], [query.data])
  const totalCount = query.data?.totalCount ?? 0
  const stats = useMemo(() => {
    const active = items.filter((u) => u.isActive).length
    return { total: totalCount, active, inactive: items.length - active }
  }, [items, totalCount])

  const resetAvatar = () => {
    if (avatarPreview) URL.revokeObjectURL(avatarPreview)
    setAvatarFile(null)
    setAvatarPreview(null)
    setAvatarError(null)
  }

  const closeModal = () => {
    form.resetFields()
    resetAvatar()
    setEditing(null)
  }

  const saveMutation = useMutation({
    mutationFn: async (v) => {
      const profile = {
        phoneNumber: v.phoneNumber ? normalizePhone(v.phoneNumber) : null,
        dateOfBirth: v.dateOfBirth ? v.dateOfBirth.format('YYYY-MM-DD') : null,
        nationalId: v.nationalId || null,
        gender: v.gender ?? null,
      }
      if (isEdit) {
        let saved = await usersApi.update(editing.userId, { fullName: v.fullName, role: v.role, ...profile, address: v.address ?? '' })
        if (avatarFile) saved = await usersApi.uploadAvatar(editing.userId, avatarFile)
        return saved
      }

      const created = await usersApi.create({
        ...profile,
        fullName: v.fullName,
        role: v.role,
        email: v.email,
        password: v.password,
        address: v.address,
        organizationId: v.organizationId ?? me?.organizationId,
      })
      if (!avatarFile) return created
      try {
        return await usersApi.uploadAvatar(created.userId, avatarFile)
      } catch (err) {
        // Tài khoản đã tạo; chuyển sang chế độ sửa để tải lại ảnh, tránh tạo trùng.
        refresh()
        setEditing(created)
        throw err
      }
    },
    onSuccess: (saved) => {
      const name = saved?.fullName ? ` "${saved.fullName}"` : ''
      message.success(isEdit ? `Cập nhật người dùng${name} thành công.` : `Thêm người dùng${name} thành công.`)
      closeModal()
      refresh()
    },
  })

  const removeAvatarMutation = useMutation({
    mutationFn: () => usersApi.deleteAvatar(editing.userId),
    onSuccess: () => {
      message.success('Đã xóa ảnh đại diện.')
      refresh()
    },
  })

  const activeMutation = useMutation({
    mutationFn: ({ id, isActive }) => usersApi.setActive(id, isActive),
    onSuccess: (_, { isActive }) => {
      message.success(isActive ? 'Đã kích hoạt lại tài khoản.' : 'Đã dừng hoạt động tài khoản.')
      refresh()
    },
  })

  const toggleActive = (row, isActive) => {
    if (row.userId === me?.userId && !isActive) return
    if (isActive) {
      activeMutation.mutate({ id: row.userId, isActive })
      return
    }
    modal.confirm({
      title: 'Dừng hoạt động tài khoản?',
      content: (
        <>
          Tài khoản <b>{row.fullName}</b> ({row.email}) sẽ không đăng nhập được và bị đăng xuất khỏi mọi thiết bị.
          Bạn có chắc muốn tiếp tục?
        </>
      ),
      okText: 'Dừng hoạt động',
      okButtonProps: { danger: true },
      cancelText: 'Hủy',
      onOk: () => activeMutation.mutateAsync({ id: row.userId, isActive: false }).catch(() => { }),
    })
  }

  const openModal = (u = {}) => {
    setViewingId(null)
    form.resetFields()
    saveMutation.reset()
    removeAvatarMutation.reset()
    resetAvatar()
    setEditing(u)
  }

  const pickAvatar = (file) => {
    const okType = ['image/jpeg', 'image/png'].includes(file.type)
    if (!okType) setAvatarError('Chỉ chấp nhận ảnh JPG hoặc PNG.')
    else if (file.size > AVATAR_MAX_BYTES) setAvatarError('Ảnh đại diện tối đa 2 MB.')
    else {
      if (avatarPreview) URL.revokeObjectURL(avatarPreview)
      setAvatarError(null)
      setAvatarFile(file)
      setAvatarPreview(URL.createObjectURL(file))
    }
    return false
  }

  const submit = () => form.submit()

  useEffect(() => {
    if (editing === null) return
    form.resetFields()
    if (isEdit && detail) {
      form.setFieldsValue({
        fullName: detail.fullName,
        email: detail.email,
        role: detail.role,
        phoneNumber: detail.phoneNumber ?? undefined,
        nationalId: detail.nationalId ?? undefined,
        dateOfBirth: detail.dateOfBirth ? dayjs(detail.dateOfBirth) : undefined,
        gender: detail.gender ?? undefined,
        address: detail.address ?? undefined,
        organizationId: detail.organizationId ?? undefined,
      })
    }
  }, [editing, isEdit, detail, form])

  const currentAvatar = isEdit ? (avatarPreview ?? assetUrl(detail?.avatarUrl)) : avatarPreview

  const columns = [
    {
      title: 'Người dùng',
      width: 260,
      render: (_, row) => {
        const isSelf = row.userId === me?.userId
        return (
          <Space size={10}>
            <Avatar
              size={38}
              src={assetUrl(row.avatarUrl)}
              style={{ background: '#dcfce7', color: '#15803d', fontWeight: 600, flexShrink: 0 }}
            >
              {row.fullName?.[0]?.toUpperCase()}
            </Avatar>
            <div style={{ minWidth: 0 }}>
              <Space size={6}>
                <Typography.Text strong>{row.fullName}</Typography.Text>
                {isSelf && <Tag color="cyan" style={{ marginInlineEnd: 0, fontSize: 11 }}>Bạn</Tag>}
              </Space>
              <div className="text-xs text-gray-500">{row.email}</div>
            </div>
          </Space>
        )
      },
    },
    { title: 'Số điện thoại', dataIndex: 'phoneNumber', width: 130, render: (v) => v || '—' },
    {
      title: 'Giới tính / Ngày sinh',
      width: 150,
      render: (_, row) => {
        const g = genderLabel[row.gender]
        const dob = row.dateOfBirth ? dayjs(row.dateOfBirth).format('DD/MM/YYYY') : null
        if (!g && !dob) return '—'
        return (
          <div>
            <div>{g || '—'}</div>
            {dob && <div className="text-xs text-gray-500">{dob}</div>}
          </div>
        )
      },
    },
    {
      title: 'CCCD/CMND',
      dataIndex: 'nationalId',
      width: 140,
      render: (v) => (v ? <Typography.Text code>{v}</Typography.Text> : '—'),
    },
    {
      title: 'Vai trò',
      dataIndex: 'role',
      width: 145,
      render: (r) => <Tag color={ROLE_COLOR[r] ?? 'green'}>{roleLabel(r)}</Tag>,
    },
    ...(isAdmin ? [{ title: 'Tổ chức', dataIndex: 'organizationName', width: 170, render: (v) => v || '—' }] : []),
    {
      title: 'Hoạt động',
      dataIndex: 'isActive',
      width: 100,
      render: (v, row) => {
        const isSelf = row.userId === me?.userId
        const sw = (
          <Switch
            size="small"
            checked={v}
            disabled={isSelf}
            loading={activeMutation.isPending && activeMutation.variables?.id === row.userId}
            onChange={(isActive) => toggleActive(row, isActive)}
          />
        )
        return isSelf ? <Tooltip title="Không thể dừng hoạt động tài khoản đang đăng nhập"><span>{sw}</span></Tooltip> : sw
      },
    },
    {
      title: 'Thao tác',
      width: 145,
      render: (_, row) => (
        <Space size="small">
          <Button size="small" onClick={() => setViewingId(row.userId)}>Chi tiết</Button>
          <Button size="small" type="primary" ghost onClick={() => openModal(row)}>Sửa</Button>
        </Space>
      ),
    },
  ]

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      {contextHolder}
      <Space style={{ justifyContent: 'space-between', width: '100%' }} wrap>
        <Typography.Title level={4} style={{ margin: 0 }}>Quản lý Người dùng</Typography.Title>
        <Button type="primary" onClick={() => openModal()}>Thêm người dùng</Button>
      </Space>

      <Row gutter={[12, 12]}>
        <Col xs={24} sm={8}>
          <Card size="small" hoverable onClick={() => setFilters((f) => ({ ...f, isActive: undefined, page: 1 }))}>
            <Statistic title="Tổng người dùng" value={stats.total} />
          </Card>
        </Col>
        <Col xs={12} sm={8}>
          <Card size="small" hoverable onClick={() => setFilters((f) => ({ ...f, isActive: true, page: 1 }))}>
            <Statistic title="Đang hoạt động " value={stats.active} valueStyle={{ color: '#15803d' }} />
          </Card>
        </Col>
        <Col xs={12} sm={8}>
          <Card size="small" hoverable onClick={() => setFilters((f) => ({ ...f, isActive: false, page: 1 }))}>
            <Statistic title="Đã vô hiệu " value={stats.inactive} valueStyle={{ color: stats.inactive > 0 ? '#dc2626' : undefined }} />
          </Card>
        </Col>
      </Row>

      <Card size="small">
        <Space wrap>
          <Input.Search
            placeholder="Tìm theo tên, email, SĐT..."
            allowClear
            style={{ width: 260 }}
            onSearch={(search) => setFilters((f) => ({ ...f, search: search?.trim() || undefined, page: 1 }))}
          />
          <Select
            placeholder="Vai trò"
            allowClear
            style={{ width: 180 }}
            value={filters.role}
            options={roleOptions}
            onChange={(role) => setFilters((f) => ({ ...f, role, page: 1 }))}
          />
          {isAdmin && (
            <Select
              placeholder="Tổ chức"
              allowClear
              showSearch
              optionFilterProp="label"
              style={{ width: 220 }}
              loading={orgsQuery.isLoading}
              value={filters.organizationId}
              options={(orgsQuery.data?.items ?? []).map((o) => ({ value: o.organizationId, label: o.name }))}
              onChange={(organizationId) => setFilters((f) => ({ ...f, organizationId, page: 1 }))}
            />
          )}
          <Select
            placeholder="Trạng thái"
            allowClear
            style={{ width: 160 }}
            value={filters.isActive}
            options={[{ value: true, label: 'Đang hoạt động' }, { value: false, label: 'Đã vô hiệu' }]}
            onChange={(isActive) => setFilters((f) => ({ ...f, isActive, page: 1 }))}
          />
        </Space>
      </Card>

      <Card size="small">
        <ErrorAlert error={query.error || activeMutation.error} />
        <Table
          rowKey="userId"
          size="small"
          loading={query.isFetching}
          columns={columns}
          dataSource={items}
          scroll={{ x: 'max-content' }}
          locale={{ emptyText: 'Chưa có người dùng nào' }}
          pagination={{
            current: filters.page,
            pageSize: filters.pageSize,
            total: totalCount,
            showSizeChanger: true,
            showTotal: (t) => `Tổng ${t} người dùng`,
            onChange: (page, pageSize) => setFilters((f) => ({ ...f, page, pageSize })),
          }}
        />
      </Card>

      <Drawer
        title="Chi tiết người dùng"
        open={Boolean(viewingId)}
        onClose={() => setViewingId(null)}
        width={480}
        extra={
          detail && viewingId && (
            <Button type="primary" size="small" onClick={() => openModal(detail)}>Sửa thông tin</Button>
          )
        }
      >
        {detailQuery.isLoading ? (
          <div className="text-center py-8"><Spin /></div>
        ) : detail ? (
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <Space size={14} align="center">
              <Avatar size={64} src={assetUrl(detail.avatarUrl)} style={{ background: '#15803d', fontSize: 24 }}>
                {detail.fullName?.[0]?.toUpperCase()}
              </Avatar>
              <div>
                <Typography.Title level={5} style={{ margin: 0 }}>{detail.fullName}</Typography.Title>
                <Typography.Text type="secondary">{detail.email}</Typography.Text>
                <div style={{ marginTop: 4 }}>
                  <Space size={6}>
                    <Tag color={ROLE_COLOR[detail.role] ?? 'green'}>{roleLabel(detail.role)}</Tag>
                    <Tag color={detail.isActive ? 'blue' : 'red'}>{detail.isActive ? 'Đang hoạt động' : 'Đã vô hiệu'}</Tag>
                  </Space>
                </div>
              </div>
            </Space>
            <Descriptions bordered size="small" column={1}>
              <Descriptions.Item label="Số điện thoại">{detail.phoneNumber || '—'}</Descriptions.Item>
              <Descriptions.Item label="Giới tính">{genderLabel[detail.gender] || '—'}</Descriptions.Item>
              <Descriptions.Item label="Ngày sinh">
                {detail.dateOfBirth ? dayjs(detail.dateOfBirth).format('DD/MM/YYYY') : '—'}
              </Descriptions.Item>
              <Descriptions.Item label="CCCD/CMND">{detail.nationalId || '—'}</Descriptions.Item>
              <Descriptions.Item label="Địa chỉ">{detail.address || '—'}</Descriptions.Item>
              <Descriptions.Item label="Tổ chức">{detail.organizationName || '—'}</Descriptions.Item>
              <Descriptions.Item label="Ngày tạo">
                {detail.createdAt ? dayjs(detail.createdAt).format('DD/MM/YYYY HH:mm') : '—'}
              </Descriptions.Item>
            </Descriptions>
          </Space>
        ) : (
          <ErrorAlert error={detailQuery.error} />
        )}
      </Drawer>

      <Modal
        title={isEdit ? 'Sửa người dùng' : 'Thêm người dùng'}
        open={editing !== null}
        onCancel={closeModal}
        onOk={submit}
        okText={isEdit ? 'Lưu thay đổi' : 'Tạo người dùng'}
        cancelText="Hủy"
        okButtonProps={{ disabled: isEdit && !detail }}
        confirmLoading={saveMutation.isPending}
        width={760}
        destroyOnHidden
      >
        {isEdit && !detail ? (
          detailQuery.error ? <ErrorAlert error={detailQuery.error} /> : <div className="text-center py-6"><Spin /></div>
        ) : (
          <Form
            key={editing?.userId ?? 'new'}
            form={form}
            layout="vertical"
            onFinish={(v) => saveMutation.mutate(v)}
          >
            <Form.Item label="Ảnh đại diện (không bắt buộc)" validateStatus={avatarError ? 'error' : undefined} help={avatarError}>
              <Space wrap>
                <Avatar size={68} src={currentAvatar} style={{ background: '#dcfce7', color: '#15803d', fontWeight: 600 }}>
                  {detail?.fullName?.[0]?.toUpperCase() || 'U'}
                </Avatar>
                <Upload accept=".jpg,.jpeg,.png" showUploadList={false} beforeUpload={pickAvatar}>
                  <Button>{currentAvatar ? 'Đổi ảnh' : 'Chọn ảnh'}</Button>
                </Upload>
                {isEdit && detail?.avatarUrl && !avatarFile && (
                  <Button danger loading={removeAvatarMutation.isPending} onClick={() => removeAvatarMutation.mutate()}>Xóa ảnh</Button>
                )}
                <Typography.Text type="secondary" style={{ fontSize: 12 }}>JPG/PNG, tối đa 2 MB</Typography.Text>
              </Space>
            </Form.Item>

            <Row gutter={16}>
              <Col xs={24} md={12}>
                <Form.Item name="fullName" label="Họ tên" rules={[{ required: true, whitespace: true, message: 'Nhập họ tên' }, { max: 200 }]}>
                  <Input placeholder="VD: Nguyễn Văn An" />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item name="email" label="Email" rules={isCreate ? [{ required: true, type: 'email', message: 'Email không hợp lệ' }] : []}>
                  <Input disabled={isEdit} autoComplete="off" placeholder="VD: an.nguyen@agritrace.vn" />
                </Form.Item>
              </Col>

              {isCreate && (
                <Col xs={24} md={12}>
                  <Form.Item name="password" label="Mật khẩu khởi tạo" dependencies={['email']} rules={passwordRules}>
                    <Input.Password autoComplete="new-password" placeholder="Tối thiểu 8 ký tự, gồm chữ hoa, số, ký tự đặc biệt" />
                  </Form.Item>
                </Col>
              )}
              <Col xs={24} md={12}>
                <Form.Item name="role" label="Vai trò" rules={[{ required: true, message: 'Chọn vai trò' }]}>
                  <Select
                    placeholder="Chọn vai trò"
                    options={roleOptions}
                    onChange={(nextRole) => {
                      if (nextRole === ROLES.INSPECTOR) form.setFieldValue('organizationId', undefined)
                    }}
                  />
                </Form.Item>
              </Col>

              <Col xs={24} md={12}>
                <Form.Item name="phoneNumber" label="Số điện thoại" rules={[...req(isCreate, 'Nhập số điện thoại'), phoneRule]}>
                  <Input placeholder="0912345678" maxLength={15} />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item
                  name="nationalId"
                  label="CCCD/CMND"
                  normalize={(v) => v?.replace(/\D/g, '')}
                  rules={[...req(isCreate, 'Nhập số CCCD/CMND'), nationalIdRule]}
                >
                  <Input placeholder="12 chữ số" maxLength={12} />
                </Form.Item>
              </Col>

              <Col xs={24} md={12}>
                <Form.Item name="dateOfBirth" label="Ngày sinh" rules={[...req(isCreate, 'Chọn ngày sinh'), dobRule]}>
                  <DatePicker
                    format="DD/MM/YYYY"
                    placeholder="Chọn ngày sinh"
                    style={{ width: '100%' }}
                    disabledDate={(d) => d && d.isAfter(dayjs(), 'day')}
                    defaultPickerValue={dayjs().subtract(25, 'year')}
                  />
                </Form.Item>
              </Col>
              <Col xs={24} md={12}>
                <Form.Item name="gender" label="Giới tính" rules={req(isCreate, 'Chọn giới tính')}>
                  <Select placeholder="Chọn giới tính" options={genderOptions} />
                </Form.Item>
              </Col>

              <Col span={24}>
                <Form.Item name="address" label="Địa chỉ" rules={[...req(isCreate, 'Nhập địa chỉ'), { max: 500, message: 'Tối đa 500 ký tự' }]}>
                  <Input.TextArea rows={2} placeholder="Số nhà, xã/phường, quận/huyện, tỉnh/thành phố" />
                </Form.Item>
              </Col>

              {isCreate && isAdmin && selectedRole !== ROLES.INSPECTOR && (
                <Col span={24}>
                  <Form.Item
                    name="organizationId"
                    label="Tổ chức"
                    dependencies={['role']}
                    rules={[
                      ({ getFieldValue }) => ({
                        validator: (_, v) => {
                          const r = getFieldValue('role')
                          if (v || r === ROLES.ADMIN || r === ROLES.INSPECTOR) return Promise.resolve()
                          return reject('Vui lòng chọn tổ chức cho người dùng này')
                        },
                      }),
                    ]}
                  >
                    <Select
                      showSearch
                      allowClear
                      optionFilterProp="label"
                      placeholder="Nhập tên để tìm hoặc chọn tổ chức"
                      options={(orgsQuery.data?.items ?? [])
                        .filter((o) => o.status === 'ACTIVE')
                        .map((o) => ({ value: o.organizationId, label: o.name }))}
                    />
                  </Form.Item>
                </Col>
              )}
            </Row>
          </Form>
        )}
        <ErrorAlert error={saveMutation.error || removeAvatarMutation.error} />
      </Modal>
    </Space>
  )
}
