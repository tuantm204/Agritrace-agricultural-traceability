import { useEffect, useMemo, useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert, App as AntApp, Button, Card, Col, Descriptions, Drawer, Form, Input, Modal, Row, Select, Space, Statistic, Table, Tag, Tooltip, Typography,
} from 'antd'
import dayjs from 'dayjs'
import { organizationsApi } from './api'
import { ORG_TYPES } from '../../config/roles'
import { parseError } from '../../utils/errorHandler'

const STATUS_LABEL = { ACTIVE: 'Hoạt động', INACTIVE: 'Ngừng hoạt động', SUSPENDED: 'Tạm đình chỉ' }
const STATUS_COLOR = { ACTIVE: 'green', INACTIVE: 'default', SUSPENDED: 'red' }

const TYPE_META = {
  [ORG_TYPES.FARM]: { label: 'Nông trại', color: 'green' },
  [ORG_TYPES.PROCESSOR]: { label: 'Cơ sở chế biến', color: 'blue' },
  [ORG_TYPES.DISTRIBUTOR]: { label: 'Siêu thị / Nhà phân phối', color: 'orange' },
  [ORG_TYPES.RETAILER]: { label: 'Siêu thị / Nhà phân phối', color: 'purple' },
}

// 3 loại tổ chức chính trong chuỗi cung ứng: Nông trại -> Cơ sở chế biến -> Siêu thị / Nhà phân phối.
const ACTIVE_ORG_TYPES = [ORG_TYPES.FARM, ORG_TYPES.PROCESSOR, ORG_TYPES.DISTRIBUTOR]
const typeOptions = ACTIVE_ORG_TYPES.map((v) => ({ value: v, label: TYPE_META[v].label }))
const statusOptions = Object.keys(STATUS_LABEL).map((v) => ({ value: v, label: STATUS_LABEL[v] }))

const fmtDate = (d) => (d ? dayjs(d).format('DD/MM/YYYY') : '—')
const empty = (v) => v || '—'

const phoneRule = {
  validator: (_, v) => {
    if (!v) return Promise.resolve()
    return /^\+?\d{9,14}$/.test(v.replace(/[\s.-]/g, ''))
      ? Promise.resolve()
      : Promise.reject(new Error('Số điện thoại phải gồm 9–14 chữ số'))
  },
}

function ErrorAlert({ error }) {
  if (!error) return null
  return <Alert style={{ marginBottom: 12 }} type="error" showIcon message={parseError(error).messages.join(' | ')} />
}

export default function OrganizationsPage() {
  const qc = useQueryClient()
  const { message } = AntApp.useApp()
  const [filters, setFilters] = useState({ page: 1, pageSize: 10 })
  const [editing, setEditing] = useState(null) // null | {} (tạo mới) | org
  const [detail, setDetail] = useState(null)
  const [form] = Form.useForm()

  const query = useQuery({
    queryKey: ['organizations', filters],
    queryFn: () => organizationsApi.list(filters),
    placeholderData: keepPreviousData,
  })
  const allQuery = useQuery({
    queryKey: ['organizations', 'summary'],
    queryFn: () => organizationsApi.list({ page: 1, pageSize: 200 }),
  })

  const refresh = () => qc.invalidateQueries({ queryKey: ['organizations'] })

  const saveMutation = useMutation({
    mutationFn: (v) => (editing?.organizationId ? organizationsApi.update(editing.organizationId, v) : organizationsApi.create(v)),
    onSuccess: () => {
      message.success(editing?.organizationId ? 'Đã cập nhật thông tin tổ chức.' : 'Đã thêm tổ chức mới.')
      setEditing(null)
      refresh()
    },
  })

  const statusMutation = useMutation({
    mutationFn: ({ id, status }) => organizationsApi.setStatus(id, status),
    onSuccess: () => {
      message.success('Đã cập nhật trạng thái tổ chức.')
      refresh()
    },
  })

  useEffect(() => {
    if (editing === null) return
    form.resetFields()
    if (editing.organizationId) {
      form.setFieldsValue({
        name: editing.name,
        type: editing.type,
        address: editing.address,
        contactPhone: editing.contactPhone,
        contactEmail: editing.contactEmail,
      })
    }
  }, [editing, form])

  const openModal = (org = {}) => {
    saveMutation.reset()
    setDetail(null)
    setEditing(org)
  }

  const stats = useMemo(() => {
    const all = allQuery.data?.items ?? []
    const total = allQuery.data?.totalCount ?? all.length
    const active = all.filter((o) => o.status === 'ACTIVE').length
    const farms = all.filter((o) => o.type === ORG_TYPES.FARM).length
    const processors = all.filter((o) => o.type === ORG_TYPES.PROCESSOR).length
    const distributors = all.filter((o) => o.type === ORG_TYPES.DISTRIBUTOR || o.type === ORG_TYPES.RETAILER).length
    return { total, active, farms, processors, distributors }
  }, [allQuery.data])

  const isCreate = !editing?.organizationId

  const columns = [
    {
      title: 'Tên tổ chức',
      dataIndex: 'name',
      width: 230,
      render: (name, row) => (
        <Typography.Link
          style={{ fontWeight: 600, display: 'inline-block', whiteSpace: 'normal', wordBreak: 'break-word' }}
          onClick={() => setDetail(row)}
        >
          {name}
        </Typography.Link>
      ),
    },
    {
      title: 'Loại tổ chức',
      dataIndex: 'type',
      width: 175,
      render: (t) => {
        const meta = TYPE_META[t]
        return <Tag color={meta?.color ?? 'default'} style={{ marginInlineEnd: 0 }}>{meta?.label ?? t}</Tag>
      },
    },
    {
      title: 'Địa chỉ',
      dataIndex: 'address',
      width: 240,
      ellipsis: { showTitle: false },
      render: (addr) => (addr ? <Tooltip title={addr}>{addr}</Tooltip> : '—'),
    },
    {
      title: 'Liên hệ',
      width: 210,
      render: (_, row) => {
        if (!row.contactPhone && !row.contactEmail) return '—'
        return (
          <div style={{ lineHeight: 1.4 }}>
            {row.contactPhone && <div>{row.contactPhone}</div>}
            {row.contactEmail && (
              <a href={`mailto:${row.contactEmail}`} style={{ fontSize: 12 }}>
                {row.contactEmail}
              </a>
            )}
          </div>
        )
      },
    },
    {
      title: 'Trạng thái',
      dataIndex: 'status',
      width: 175,
      render: (s, row) => (
        <Select
          size="small"
          value={s}
          style={{ width: 155 }}
          loading={statusMutation.isPending && statusMutation.variables?.id === row.organizationId}
          options={statusOptions.map((o) => ({
            value: o.value,
            label: <Tag color={STATUS_COLOR[o.value]} style={{ marginInlineEnd: 0 }}>{o.label}</Tag>,
          }))}
          onChange={(status) => statusMutation.mutate({ id: row.organizationId, status })}
        />
      ),
    },
    {
      title: 'Ngày tạo',
      dataIndex: 'createdAt',
      width: 115,
      render: fmtDate,
    },
    {
      title: 'Thao tác',
      width: 140,
      fixed: 'right',
      render: (_, row) => (
        <Space size="small">
          <Button size="small" onClick={() => setDetail(row)}>Chi tiết</Button>
          <Button size="small" type="primary" ghost onClick={() => openModal(row)}>Sửa</Button>
        </Space>
      ),
    },
  ]

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Space style={{ justifyContent: 'space-between', width: '100%' }} wrap>
        <Typography.Title level={4} style={{ margin: 0 }}>Quản lý tổ chức</Typography.Title>
        <Button type="primary" onClick={() => openModal()}>Thêm tổ chức</Button>
      </Space>

      <Row gutter={[12, 12]}>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic
              title="Tổng tổ chức"
              value={stats.total}
              suffix={<span className="text-xs text-gray-500">({stats.active} hoạt động)</span>}
            />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic title="Nông trại" value={stats.farms} valueStyle={{ color: '#166534' }} />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic title="Cơ sở chế biến" value={stats.processors} valueStyle={{ color: '#1d4ed8' }} />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic title="Siêu thị / Nhà phân phối" value={stats.distributors} valueStyle={{ color: '#d97706' }} />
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
            placeholder="Loại tổ chức"
            allowClear
            style={{ width: 180 }}
            options={typeOptions}
            onChange={(type) => setFilters((f) => ({ ...f, type, page: 1 }))}
          />
          <Select
            placeholder="Trạng thái"
            allowClear
            style={{ width: 170 }}
            options={statusOptions}
            onChange={(status) => setFilters((f) => ({ ...f, status, page: 1 }))}
          />
        </Space>
      </Card>

      <Card size="small">
        <ErrorAlert error={query.error || statusMutation.error} />
        <Table
          rowKey="organizationId"
          size="small"
          loading={query.isFetching}
          columns={columns}
          dataSource={query.data?.items ?? []}
          scroll={{ x: 1260 }}
          locale={{ emptyText: 'Chưa có tổ chức nào' }}
          pagination={{
            current: filters.page,
            pageSize: filters.pageSize,
            total: query.data?.totalCount ?? 0,
            showSizeChanger: true,
            showTotal: (total) => `Tổng ${total} tổ chức`,
            locale: { items_per_page: '/ trang' },
            onChange: (page, pageSize) => setFilters((f) => ({ ...f, page, pageSize })),
          }}
        />
      </Card>

      <Drawer
        title={detail?.name ?? 'Chi tiết tổ chức'}
        open={detail !== null}
        onClose={() => setDetail(null)}
        width={480}
        extra={
          detail && (
            <Button type="primary" ghost size="small" onClick={() => openModal(detail)}>
              Sửa tổ chức
            </Button>
          )
        }
      >
        {detail && (
          <Descriptions bordered size="small" column={1}>
            <Descriptions.Item label="Tên tổ chức">
              <strong>{detail.name}</strong>
            </Descriptions.Item>
            <Descriptions.Item label="Loại tổ chức">
              <Tag color={TYPE_META[detail.type]?.color ?? 'default'}>
                {TYPE_META[detail.type]?.label ?? detail.type}
              </Tag>
            </Descriptions.Item>
            <Descriptions.Item label="Trạng thái">
              <Tag color={STATUS_COLOR[detail.status] ?? 'default'}>
                {STATUS_LABEL[detail.status] ?? detail.status}
              </Tag>
            </Descriptions.Item>
            <Descriptions.Item label="Địa chỉ">{empty(detail.address)}</Descriptions.Item>
            <Descriptions.Item label="Số điện thoại">{empty(detail.contactPhone)}</Descriptions.Item>
            <Descriptions.Item label="Email liên hệ">
              {detail.contactEmail ? <a href={`mailto:${detail.contactEmail}`}>{detail.contactEmail}</a> : '—'}
            </Descriptions.Item>
            <Descriptions.Item label="Ngày tạo">{fmtDate(detail.createdAt)}</Descriptions.Item>
          </Descriptions>
        )}
      </Drawer>

      <Modal
        title={isCreate ? 'Thêm tổ chức' : 'Sửa tổ chức'}
        open={editing !== null}
        onCancel={() => setEditing(null)}
        onOk={() => form.submit()}
        okText={isCreate ? 'Tạo tổ chức' : 'Lưu thay đổi'}
        cancelText="Hủy"
        confirmLoading={saveMutation.isPending}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" onFinish={(v) => saveMutation.mutate(v)}>
          <Form.Item
            name="name"
            label="Tên tổ chức"
            rules={[
              { required: true, whitespace: true, message: 'Vui lòng nhập tên tổ chức' },
              { max: 200, message: 'Tên tối đa 200 ký tự' },
            ]}
          >
            <Input placeholder="VD: Hợp tác xã Hà Đông" />
          </Form.Item>
          <Form.Item name="type" label="Loại tổ chức" rules={[{ required: true, message: 'Vui lòng chọn loại tổ chức' }]}>
            <Select options={typeOptions} placeholder="Chọn loại tổ chức" />
          </Form.Item>
          <Form.Item
            name="address"
            label="Địa chỉ"
            rules={[
              { required: isCreate, whitespace: true, message: 'Vui lòng nhập địa chỉ' },
              { max: 500, message: 'Địa chỉ tối đa 500 ký tự' },
            ]}
          >
            <Input.TextArea rows={2} placeholder="Số nhà, đường, xã/phường, tỉnh/thành phố" />
          </Form.Item>
          <Row gutter={12}>
            <Col xs={24} sm={12}>
              <Form.Item
                name="contactPhone"
                label="Số điện thoại liên hệ"
                rules={[{ required: isCreate, whitespace: true, message: 'Vui lòng nhập SĐT' }, phoneRule]}
              >
                <Input placeholder="VD: 0912345678" />
              </Form.Item>
            </Col>
            <Col xs={24} sm={12}>
              <Form.Item
                name="contactEmail"
                label="Email liên hệ"
                rules={[
                  { required: isCreate, whitespace: true, message: 'Vui lòng nhập email' },
                  { type: 'email', message: 'Email không đúng định dạng' },
                  { max: 200, message: 'Email tối đa 200 ký tự' },
                ]}
              >
                <Input placeholder="VD: lienhe@tochuc.vn" />
              </Form.Item>
            </Col>
          </Row>
        </Form>
        <ErrorAlert error={saveMutation.error} />
      </Modal>
    </Space>
  )
}
