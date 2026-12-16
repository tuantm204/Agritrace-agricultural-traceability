import { useEffect, useMemo, useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert, App as AntApp, Avatar, Button, Card, Col, Descriptions, Drawer, Empty, Form, Image, Input, InputNumber, Modal, Pagination, Row,
  Segmented, Select, Space, Spin, Statistic, Table, Tag, Typography, Upload,
} from 'antd'
import { useSelector } from 'react-redux'
import { Link } from 'react-router-dom'
import { productsApi } from './api'
import { organizationsApi } from '../organizations/api'
import { canManageProducts, canViewSeasons } from '../../config/permissions'
import { ORG_TYPES, ROLES } from '../../config/roles'
import { API_BASE_URL } from '../../config/env'
import { parseError } from '../../utils/errorHandler'

const IMAGE_MAX_BYTES = 5 * 1024 * 1024
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp']

const assetUrl = (url) => {
  if (!url) return undefined
  if (/^https?:\/\//.test(url)) return url
  return /^https?:\/\//.test(API_BASE_URL) ? new URL(API_BASE_URL).origin + url : url
}

const empty = (v) => (v === null || v === undefined || v === '' ? '—' : v)

function ErrorAlert({ error }) {
  if (!error) return null
  return <Alert className="mb-3" type="error" showIcon message={parseError(error).messages.join(' | ')} />
}

export default function ProductsPage() {
  const qc = useQueryClient()
  const { message } = AntApp.useApp()
  const user = useSelector((s) => s.auth.user)
  const canManage = canManageProducts(user)
  const showSeasons = canViewSeasons(user)
  const isAdmin = user?.role === ROLES.ADMIN
  const isFarmer = user?.role === ROLES.FARMER
  const isSupplyChainReadOnly = Boolean(user?.organizationType && user.organizationType !== ORG_TYPES.FARM)
  const showOrgColumn = user?.role === ROLES.ADMIN || user?.role === ROLES.INSPECTOR || isSupplyChainReadOnly

  const [viewMode, setViewMode] = useState(isFarmer ? 'grid' : 'table')
  const [filters, setFilters] = useState({ page: 1, pageSize: isFarmer ? 12 : 10 })
  const [detail, setDetail] = useState(null)
  const [editing, setEditing] = useState(null)
  const [imageFile, setImageFile] = useState(null)
  const [imagePreview, setImagePreview] = useState(null)
  const [imageError, setImageError] = useState(null)
  const [form] = Form.useForm()

  const isCreate = !editing?.productId

  const query = useQuery({
    queryKey: ['products', filters],
    queryFn: () => productsApi.list(filters),
    placeholderData: keepPreviousData,
  })
  const allProductsQuery = useQuery({
    queryKey: ['products', 'summary'],
    queryFn: () => productsApi.list({ page: 1, pageSize: 200 }),
  })
  // Chỉ ADMIN được liệt kê tổ chức; ORGADMIN dùng organizationId của chính mình.
  const orgsQuery = useQuery({
    queryKey: ['organizations', 'all'],
    queryFn: () => organizationsApi.list({ page: 1, pageSize: 200 }),
    enabled: isAdmin,
  })
  const refresh = () => qc.invalidateQueries({ queryKey: ['products'] })

  useEffect(() => {
    if (editing === null) return
    form.resetFields()
    if (editing.productId) form.setFieldsValue(editing)
  }, [editing, form])

  const summary = useMemo(() => {
    const all = allProductsQuery.data?.items ?? []
    const total = allProductsQuery.data?.totalCount ?? all.length
    const categories = [...new Set(all.map((p) => p.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi'))
    const orgCount = new Set(all.map((p) => p.organizationId).filter(Boolean)).size
    const withShelfLife = all.filter((p) => p.shelfLifeDays != null).length
    const withImage = all.filter((p) => Boolean(p.imageUrl)).length
    return { total, categories, orgCount, withShelfLife, withImage }
  }, [allProductsQuery.data])

  const farmOrgOptions = useMemo(
    () =>
      (orgsQuery.data?.items ?? [])
        .filter((o) => o.status === 'ACTIVE' && o.type === ORG_TYPES.FARM)
        .map((o) => ({ value: o.organizationId, label: o.name })),
    [orgsQuery.data],
  )
  const filterOrgOptions = useMemo(
    () => (orgsQuery.data?.items ?? []).map((o) => ({ value: o.organizationId, label: o.name })),
    [orgsQuery.data],
  )
  const categoryOptions = useMemo(
    () => summary.categories.map((c) => ({ value: c, label: c })),
    [summary.categories],
  )

  const resetImage = () => {
    if (imagePreview) URL.revokeObjectURL(imagePreview)
    setImageFile(null)
    setImagePreview(null)
    setImageError(null)
  }

  const saveMutation = useMutation({
    mutationFn: async (v) => {
      const payload = { ...v, organizationId: v.organizationId ?? user?.organizationId }
      const saved = editing?.productId ? await productsApi.update(editing.productId, payload) : await productsApi.create(payload)
      if (!imageFile) return { saved }
      try {
        return { saved: await productsApi.uploadImage(saved.productId, imageFile) }
      } catch (e) {
        return { saved, imageFailed: e }
      }
    },
    onSuccess: ({ saved, imageFailed }) => {
      const wasEdit = Boolean(editing?.productId)
      refresh()
      if (detail && saved?.productId === detail.productId) setDetail(saved)
      if (!imageFailed) {
        message.success(wasEdit ? `Cập nhật sản phẩm "${saved?.name ?? ''}" thành công.` : `Thêm sản phẩm "${saved?.name ?? ''}" thành công.`)
        resetImage()
        setEditing(null)
        return
      }
      // Sản phẩm đã lưu nhưng ảnh lỗi: chuyển sang chế độ sửa để thử lại ảnh.
      setEditing(saved)
      resetImage()
      setImageError(`Đã lưu sản phẩm nhưng tải ảnh thất bại: ${parseError(imageFailed).messages.join(' | ')}`)
    },
  })

  const removeImageMutation = useMutation({
    mutationFn: () => productsApi.deleteImage(editing.productId),
    onSuccess: (saved) => {
      message.success('Đã xóa ảnh sản phẩm.')
      setEditing(saved)
      if (detail && saved?.productId === detail.productId) setDetail(saved)
      refresh()
    },
  })

  const openModal = (p = {}) => {
    saveMutation.reset()
    removeImageMutation.reset()
    resetImage()
    form.resetFields()
    form.setFieldsValue(p)
    setEditing(p)
  }

  const closeModal = () => {
    resetImage()
    setEditing(null)
  }

  const pickImage = (file) => {
    if (!IMAGE_TYPES.includes(file.type)) setImageError('Chỉ chấp nhận ảnh JPG, PNG hoặc WEBP.')
    else if (file.size > IMAGE_MAX_BYTES) setImageError('Ảnh sản phẩm tối đa 5 MB.')
    else {
      if (imagePreview) URL.revokeObjectURL(imagePreview)
      setImageError(null)
      setImageFile(file)
      setImagePreview(URL.createObjectURL(file))
    }
    return false
  }

  const currentImage = imagePreview ?? assetUrl(editing?.imageUrl)
  const requiredRule = (message) => ({ required: isCreate, whitespace: true, message })
  const items = query.data?.items ?? []
  const totalCount = query.data?.totalCount ?? 0

  const columns = [
    {
      title: 'Ảnh',
      dataIndex: 'imageUrl',
      width: 68,
      render: (url, row) =>
        url ? (
          <Image src={assetUrl(url)} width={48} height={48} style={{ objectFit: 'cover', borderRadius: 6 }} />
        ) : (
          <Avatar shape="square" size={48} style={{ backgroundColor: '#dcfce7', color: '#15803d', fontWeight: 600 }}>
            {row.name?.[0]?.toUpperCase()}
          </Avatar>
        ),
    },
    {
      title: 'Sản phẩm',
      dataIndex: 'name',
      render: (name, row) => (
        <div>
          <Button type="link" style={{ padding: 0, height: 'auto', fontWeight: 600 }} onClick={() => setDetail(row)}>
            {name}
          </Button>
          <div>
            {row.productCode && <Typography.Text code style={{ fontSize: 12 }}>{row.productCode}</Typography.Text>}
            {row.variety && <Typography.Text type="secondary" style={{ fontSize: 12, marginLeft: row.productCode ? 6 : 0 }}>{row.variety}</Typography.Text>}
          </div>
        </div>
      ),
    },
    {
      title: 'Danh mục',
      dataIndex: 'category',
      render: (c) => (c ? <Tag color="green">{c}</Tag> : '—'),
    },
    { title: 'Đơn vị', dataIndex: 'unit', width: 90, render: empty },
    {
      title: 'Hạn sử dụng',
      dataIndex: 'shelfLifeDays',
      width: 120,
      render: (d) => (d ? <Tag color="blue">{d} ngày</Tag> : '—'),
    },
    ...(showOrgColumn
      ? [{ title: isSupplyChainReadOnly ? 'Nông trại cung cấp' : 'Tổ chức', dataIndex: 'organizationName', render: empty }]
      : []),
    {
      title: 'Thao tác',
      width: canManage ? 150 : 100,
      render: (_, row) => (
        <Space size="small">
          <Button size="small" onClick={() => setDetail(row)}>Chi tiết</Button>
          {canManage && <Button size="small" type="primary" ghost onClick={() => openModal(row)}>Sửa</Button>}
        </Space>
      ),
    },
  ]

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Space style={{ justifyContent: 'space-between', width: '100%' }} wrap>
        <Typography.Title level={4} style={{ margin: 0 }}>Danh mục sản phẩm</Typography.Title>
        <Space wrap>
          <Segmented
            value={viewMode}
            onChange={setViewMode}
            options={[
              { value: 'grid', label: 'Dạng thẻ' },
              { value: 'table', label: 'Dạng bảng' },
            ]}
          />
          {canManage && (
            <Button type="primary" onClick={() => openModal()}>Thêm sản phẩm</Button>
          )}
        </Space>
      </Space>

      <Row gutter={[12, 12]}>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic title="Tổng sản phẩm" value={summary.total} />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic title="Danh mục" value={summary.categories.length} valueStyle={{ color: '#15803d' }} />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic
              title={showOrgColumn ? 'Nông trại cung cấp' : 'Đã đặt HSD chuẩn'}
              value={showOrgColumn ? summary.orgCount : summary.withShelfLife}
              valueStyle={{ color: '#1d4ed8' }}
            />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic
              title={showOrgColumn ? 'Đã đặt HSD chuẩn' : 'Có ảnh minh họa'}
              value={showOrgColumn ? summary.withShelfLife : summary.withImage}
            />
          </Card>
        </Col>
      </Row>

      <Card size="small">
        <Space wrap>
          <Input.Search
            placeholder="Tìm theo tên hoặc mã sản phẩm..."
            allowClear
            style={{ width: 260 }}
            onSearch={(search) => setFilters((f) => ({ ...f, search: search?.trim() || undefined, page: 1 }))}
          />
          <Select
            placeholder="Danh mục"
            allowClear
            showSearch
            optionFilterProp="label"
            style={{ width: 190 }}
            options={categoryOptions}
            onChange={(category) => setFilters((f) => ({ ...f, category, page: 1 }))}
          />
          {isAdmin && (
            <Select
              placeholder="Lọc theo tổ chức"
              allowClear
              showSearch
              optionFilterProp="label"
              style={{ width: 220 }}
              options={filterOrgOptions}
              onChange={(organizationId) => setFilters((f) => ({ ...f, organizationId, page: 1 }))}
            />
          )}
        </Space>
      </Card>

      <ErrorAlert error={query.error} />

      {viewMode === 'grid' ? (
        <Card size="small">
          {query.isLoading ? (
            <div className="text-center py-10"><Spin /></div>
          ) : items.length === 0 ? (
            <Empty description="Chưa có sản phẩm nào" />
          ) : (
            <>
              <Row gutter={[16, 16]}>
                {items.map((p) => (
                  <Col key={p.productId} xs={24} sm={12} lg={8} xl={6}>
                    <Card
                      hoverable
                      size="small"
                      style={{ height: '100%', display: 'flex', flexDirection: 'column', overflow: 'hidden' }}
                      styles={{ body: { flex: 1, display: 'flex', flexDirection: 'column', padding: '12px 14px' } }}
                      cover={
                        p.imageUrl ? (
                          <div style={{ height: 132, overflow: 'hidden', background: '#f5f5f5' }}>
                            <img
                              src={assetUrl(p.imageUrl)}
                              alt={p.name}
                              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            />
                          </div>
                        ) : (
                          <div
                            style={{
                              height: 108,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              background: 'linear-gradient(135deg, #f0fdf4 0%, #dcfce7 100%)',
                            }}
                          >
                            <Avatar
                              size={52}
                              style={{
                                background: '#fff',
                                color: '#15803d',
                                fontSize: 22,
                                fontWeight: 700,
                                border: '1px solid #bbf7d0',
                              }}
                            >
                              {p.name?.[0]?.toUpperCase() || 'SP'}
                            </Avatar>
                          </div>
                        )
                      }
                      actions={[
                        <Button key="view" type="text" size="small" style={{ color: '#15803d', fontWeight: 500 }} onClick={() => setDetail(p)}>
                          Xem chi tiết
                        </Button>,
                        ...(canManage
                          ? [
                              <Button key="edit" type="text" size="small" style={{ color: '#374151', fontWeight: 500 }} onClick={() => openModal(p)}>
                                Sửa
                              </Button>,
                            ]
                          : showSeasons
                            ? [
                                <Link key="seasons" to="/seasons">
                                  <Button type="text" size="small" style={{ color: '#374151', fontWeight: 500 }}>Mùa vụ</Button>
                                </Link>,
                              ]
                            : []),
                      ]}
                    >
                      <Space direction="vertical" size={6} style={{ width: '100%' }}>
                        <Space wrap size={[4, 4]}>
                          {p.productCode && <Tag style={{ marginInlineEnd: 0, fontFamily: 'monospace' }}>{p.productCode}</Tag>}
                          {p.category && <Tag color="green" style={{ marginInlineEnd: 0 }}>{p.category}</Tag>}
                        </Space>
                        <Typography.Title
                          level={5}
                          ellipsis={{ rows: 1, tooltip: p.name }}
                          style={{ margin: 0, cursor: 'pointer' }}
                          onClick={() => setDetail(p)}
                        >
                          {p.name}
                        </Typography.Title>
                        {showOrgColumn && p.organizationName && (
                          <Typography.Text type="secondary" ellipsis style={{ fontSize: 12 }}>
                            Tổ chức: {p.organizationName}
                          </Typography.Text>
                        )}
                        {p.variety && (
                          <Typography.Text type="secondary" ellipsis style={{ fontSize: 12 }}>
                            Giống: {p.variety}
                          </Typography.Text>
                        )}
                        <Space wrap size={[6, 4]}>
                          {p.unit && <Tag color="default" style={{ marginInlineEnd: 0 }}>Đơn vị: {p.unit}</Tag>}
                          {p.shelfLifeDays && <Tag color="blue" style={{ marginInlineEnd: 0 }}>HSD: {p.shelfLifeDays} ngày</Tag>}
                        </Space>
                        {p.storageCondition && (
                          <Typography.Paragraph
                            type="secondary"
                            ellipsis={{ rows: 2 }}
                            style={{ fontSize: 12, marginBottom: 0, marginTop: 2 }}
                          >
                            Bảo quản: {p.storageCondition}
                          </Typography.Paragraph>
                        )}
                      </Space>
                    </Card>
                  </Col>
                ))}
              </Row>
              {totalCount > filters.pageSize && (
                <div className="mt-4 flex justify-end">
                  <Pagination
                    current={filters.page}
                    pageSize={filters.pageSize}
                    total={totalCount}
                    showSizeChanger
                    showTotal={(t) => `Tổng ${t} sản phẩm`}
                    onChange={(page, pageSize) => setFilters((f) => ({ ...f, page, pageSize }))}
                  />
                </div>
              )}
            </>
          )}
        </Card>
      ) : (
        <Card size="small">
          <Table
            rowKey="productId"
            size="small"
            loading={query.isLoading}
            columns={columns}
            dataSource={items}
            scroll={{ x: 'max-content' }}
            locale={{ emptyText: 'Chưa có sản phẩm nào' }}
            pagination={{
              current: filters.page,
              pageSize: filters.pageSize,
              total: totalCount,
              showSizeChanger: true,
              showTotal: (total) => `Tổng ${total} sản phẩm`,
              locale: { items_per_page: '/ trang' },
              onChange: (page, pageSize) => setFilters((f) => ({ ...f, page, pageSize })),
            }}
          />
        </Card>
      )}

      <Drawer
        title={detail ? detail.name : 'Chi tiết sản phẩm'}
        open={Boolean(detail)}
        onClose={() => setDetail(null)}
        width={520}
        extra={
          detail && canManage && (
            <Button type="primary" ghost size="small" onClick={() => openModal(detail)}>Sửa sản phẩm</Button>
          )
        }
      >
        {detail && (
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            {detail.imageUrl ? (
              <div style={{ textAlign: 'center' }}>
                <Image
                  src={assetUrl(detail.imageUrl)}
                  alt={detail.name}
                  style={{ maxHeight: 240, objectFit: 'cover', borderRadius: 10 }}
                />
              </div>
            ) : (
              <div
                style={{
                  height: 140,
                  borderRadius: 10,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  background: 'linear-gradient(135deg, #ecfdf5 0%, #dcfce7 100%)',
                  color: '#15803d',
                  fontSize: 42,
                  fontWeight: 700,
                }}
              >
                {detail.name?.[0]?.toUpperCase() || 'SP'}
              </div>
            )}

            <Descriptions bordered size="small" column={1}>
              <Descriptions.Item label="Mã sản phẩm">
                {detail.productCode ? <Typography.Text code>{detail.productCode}</Typography.Text> : '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Tên sản phẩm">{detail.name}</Descriptions.Item>
              <Descriptions.Item label="Giống / chủng loại">{empty(detail.variety)}</Descriptions.Item>
              <Descriptions.Item label="Danh mục">
                {detail.category ? <Tag color="green">{detail.category}</Tag> : '—'}
              </Descriptions.Item>
              <Descriptions.Item label="Đơn vị mặc định">{empty(detail.unit)}</Descriptions.Item>
              <Descriptions.Item label="Hạn sử dụng chuẩn">
                {detail.shelfLifeDays ? <Tag color="blue">{detail.shelfLifeDays} ngày</Tag> : '—'}
              </Descriptions.Item>
              {showOrgColumn && (
                <Descriptions.Item label={isSupplyChainReadOnly ? 'Nông trại cung cấp' : 'Tổ chức sở hữu'}>
                  {empty(detail.organizationName)}
                </Descriptions.Item>
              )}
              <Descriptions.Item label="Điều kiện bảo quản">
                <span style={{ whiteSpace: 'pre-line' }}>{empty(detail.storageCondition)}</span>
              </Descriptions.Item>
              <Descriptions.Item label="Mô tả">
                <span style={{ whiteSpace: 'pre-line' }}>{empty(detail.description)}</span>
              </Descriptions.Item>
            </Descriptions>

            <Space wrap>
              {showSeasons && (
                <Link to="/seasons">
                  <Button type="primary">Đi tới Mùa vụ</Button>
                </Link>
              )}
              <Link to="/batches">
                <Button type={showSeasons ? 'default' : 'primary'}>Xem Lô hàng</Button>
              </Link>
            </Space>
          </Space>
        )}
      </Drawer>

      <Modal
        title={isCreate ? 'Thêm sản phẩm' : 'Sửa sản phẩm'}
        open={editing !== null}
        onCancel={closeModal}
        onOk={() => form.submit()}
        okText="Lưu"
        cancelText="Hủy"
        width={720}
        confirmLoading={saveMutation.isPending}
        destroyOnHidden
      >
        <Form form={form} layout="vertical" onFinish={(v) => saveMutation.mutate(v)}>
          {isAdmin && isCreate && (
            <Form.Item name="organizationId" label="Nông trại sở hữu" rules={[{ required: true, message: 'Vui lòng chọn nông trại' }]}>
              <Select
                showSearch
                optionFilterProp="label"
                placeholder="Nhập tên để tìm hoặc chọn nông trại"
                options={farmOrgOptions}
              />
            </Form.Item>
          )}
          <Row gutter={16}>
            <Col xs={24} md={10}>
              <Form.Item
                name="productCode"
                label="Mã sản phẩm"
                normalize={(v) => v?.toUpperCase()}
                rules={[
                  requiredRule('Vui lòng nhập mã sản phẩm'),
                  { max: 50, message: 'Mã tối đa 50 ký tự' },
                  { pattern: /^[A-Za-z0-9_-]*$/, message: 'Chỉ gồm chữ không dấu, số, "-" hoặc "_"' },
                ]}
              >
                <Input placeholder="VD: XOAI-CAT-01" />
              </Form.Item>
            </Col>
            <Col xs={24} md={14}>
              <Form.Item name="name" label="Tên sản phẩm" rules={[{ required: true, whitespace: true, message: 'Vui lòng nhập tên sản phẩm' }, { max: 200, message: 'Tên tối đa 200 ký tự' }]}>
                <Input />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="variety" label="Giống/chủng loại" rules={[requiredRule('Vui lòng nhập giống/chủng loại'), { max: 100, message: 'Tối đa 100 ký tự' }]}>
                <Input placeholder="VD: Cát Hòa Lộc" />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="category" label="Danh mục" rules={[{ max: 100, message: 'Tối đa 100 ký tự' }]}>
                <Input placeholder="VD: Trái cây" />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item name="unit" label="Đơn vị mặc định" rules={[{ max: 50, message: 'Tối đa 50 ký tự' }]}>
                <Input placeholder="kg, thùng..." />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item
                name="shelfLifeDays"
                label="Hạn sử dụng (ngày)"
                rules={[{ required: isCreate, message: 'Vui lòng nhập hạn sử dụng' }, { type: 'integer', min: 1, max: 3650, message: 'Từ 1 đến 3650 ngày' }]}
              >
                <InputNumber min={1} max={3650} precision={0} style={{ width: '100%' }} placeholder="VD: 14" />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item name="storageCondition" label="Điều kiện bảo quản" rules={[requiredRule('Vui lòng nhập điều kiện bảo quản'), { max: 500, message: 'Tối đa 500 ký tự' }]}>
            <Input.TextArea rows={2} placeholder="VD: Nơi khô ráo, thoáng mát, 10–15°C" />
          </Form.Item>
          <Form.Item name="description" label="Mô tả" rules={[requiredRule('Vui lòng nhập mô tả'), { max: 2000, message: 'Tối đa 2000 ký tự' }]}>
            <Input.TextArea rows={3} showCount maxLength={2000} />
          </Form.Item>
          <Form.Item label="Ảnh sản phẩm (không bắt buộc)" validateStatus={imageError ? 'error' : undefined} help={imageError}>
            <Space align="center">
              {currentImage ? (
                <Image src={currentImage} width={88} height={88} style={{ objectFit: 'cover', borderRadius: 8 }} />
              ) : (
                <Avatar shape="square" size={88}>Ảnh</Avatar>
              )}
              <Upload accept=".jpg,.jpeg,.png,.webp" showUploadList={false} beforeUpload={pickImage}>
                <Button>{currentImage ? 'Đổi ảnh' : 'Chọn ảnh'}</Button>
              </Upload>
              {imageFile && <Button onClick={resetImage}>Bỏ chọn</Button>}
              {!isCreate && editing?.imageUrl && !imageFile && (
                <Button danger loading={removeImageMutation.isPending} onClick={() => removeImageMutation.mutate()}>Xóa ảnh</Button>
              )}
            </Space>
          </Form.Item>
        </Form>
        <ErrorAlert error={saveMutation.error || removeImageMutation.error} />
      </Modal>
    </Space>
  )
}
