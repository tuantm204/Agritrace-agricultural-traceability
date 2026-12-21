import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Alert, DatePicker, Form, Input, InputNumber, Modal, Select } from 'antd'
import dayjs from 'dayjs'
import { productsApi } from '../products/api'
import { parseError } from '../../utils/errorHandler'
import { blank, toDateStr } from './constants'

const DATE_FORMAT = 'DD/MM/YYYY'

export default function SeasonFormModal({ open, season, loading, error, onCancel, onSubmit }) {
  const [form] = Form.useForm()
  const isEdit = Boolean(season)
  const startDateValue = Form.useWatch('startDate', form)

  const products = useQuery({
    queryKey: ['products', 'options'],
    queryFn: () => productsApi.list({ page: 1, pageSize: 100 }),
    enabled: open && !isEdit,
  })
  const productOptions = (products.data?.items ?? []).map((p) => ({
    value: p.productId,
    label: p.productCode ? `${p.name} (${p.productCode})` : p.name,
  }))

  useEffect(() => {
    if (!open) return
    form.resetFields()
    if (season) {
      form.setFieldsValue({
        name: season.name,
        plotName: season.plotName,
        plotLocation: season.plotLocation,
        areaHectares: season.areaHectares,
        seedSource: season.seedSource,
        expectedYieldKg: season.expectedYieldKg,
        startDate: dayjs(season.startDate),
        expectedHarvestDate: season.expectedHarvestDate ? dayjs(season.expectedHarvestDate) : null,
        notes: season.notes,
      })
    } else {
      form.setFieldsValue({ startDate: dayjs() })
    }
  }, [open, season, form])

  const handleOk = async () => {
    const v = await form.validateFields()
    const payload = {
      name: v.name.trim(),
      plotName: v.plotName.trim(),
      plotLocation: blank(v.plotLocation),
      areaHectares: v.areaHectares,
      seedSource: blank(v.seedSource),
      expectedYieldKg: v.expectedYieldKg ?? undefined,
      startDate: isEdit ? toDateStr(v.startDate) : toDateStr(dayjs()),
      expectedHarvestDate: toDateStr(v.expectedHarvestDate),
      notes: blank(v.notes),
    }
    if (!isEdit) Object.assign(payload, { productId: v.productId })
    onSubmit(payload)
  }

  return (
    <Modal
      open={open}
      title={isEdit ? 'Sửa mùa vụ' : 'Tạo mùa vụ'}
      okText={isEdit ? 'Lưu' : 'Tạo'}
      cancelText="Hủy"
      confirmLoading={loading}
      onOk={handleOk}
      onCancel={onCancel}
      width={660}
      destroyOnHidden
    >
      {error && <Alert className="mb-4" type="error" showIcon message={parseError(error).messages.join(' | ')} />}
      <Form form={form} layout="vertical">
        {!isEdit && (
          <Form.Item name="productId" label="Sản phẩm" rules={[{ required: true, message: 'Vui lòng chọn sản phẩm' }]}>
            <Select
              showSearch
              optionFilterProp="label"
              placeholder="Chọn sản phẩm canh tác"
              options={productOptions}
              loading={products.isLoading}
            />
          </Form.Item>
        )}
        <Form.Item
          name="name"
          label="Tên mùa vụ"
          rules={[
            { required: true, whitespace: true, message: 'Vui lòng nhập tên mùa vụ' },
            { max: 200, message: 'Tối đa 200 ký tự' },
          ]}
        >
          <Input placeholder="VD: Vụ Đông Xuân 2026 - Xoài Cát Hòa Lộc" />
        </Form.Item>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-x-4">
          <Form.Item
            name="plotName"
            label="Khu vực / Lô trồng"
            rules={[
              { required: true, whitespace: true, message: 'Vui lòng nhập tên lô trồng' },
              { max: 200, message: 'Tối đa 200 ký tự' },
            ]}
          >
            <Input placeholder="VD: Khu A - Lô 2, Nhà kính 1" />
          </Form.Item>
          <Form.Item name="plotLocation" label="Vị trí lô đất" rules={[{ max: 500, message: 'Tối đa 500 ký tự' }]}>
            <Input placeholder="VD: Xã Mỹ Xương, Cao Lãnh" />
          </Form.Item>
          <Form.Item
            name="areaHectares"
            label="Diện tích (ha)"
            rules={[{ required: true, message: 'Vui lòng nhập diện tích' }]}
          >
            <InputNumber
              style={{ width: '100%' }}
              min={0.0001}
              max={100000}
              step={0.1}
              parser={(v) => (v ? v.replace(/,/g, '.') : '')}
              placeholder="VD: 2.5"
            />
          </Form.Item>
          <Form.Item name="expectedYieldKg" label="Sản lượng dự kiến (kg)">
            <InputNumber
              style={{ width: '100%' }}
              min={0.001}
              max={1000000000}
              parser={(v) => (v ? v.replace(/,/g, '.') : '')}
              placeholder="VD: 1500"
            />
          </Form.Item>
          <Form.Item
            name="startDate"
            label="Ngày bắt đầu"
            rules={[{ required: true, message: 'Vui lòng chọn ngày bắt đầu' }]}
            extra="Tự động lấy theo ngày tạo mùa vụ."
          >
            <DatePicker style={{ width: '100%' }} format={DATE_FORMAT} disabled />
          </Form.Item>
          <Form.Item
            name="expectedHarvestDate"
            label="Ngày thu hoạch dự kiến"
            dependencies={['startDate']}
            rules={[
              ({ getFieldValue }) => ({
                validator: (_, value) => {
                  const start = getFieldValue('startDate')
                  if (!value || !start || !value.isBefore(start, 'day')) return Promise.resolve()
                  return Promise.reject(new Error('Không được trước ngày bắt đầu'))
                },
              }),
            ]}
          >
            <DatePicker
              style={{ width: '100%' }}
              format={DATE_FORMAT}
              placeholder="Chọn ngày"
              disabledDate={(d) => Boolean(d && startDateValue && d.isBefore(startDateValue, 'day'))}
            />
          </Form.Item>
        </div>
        <Form.Item name="seedSource" label="Nguồn giống" rules={[{ max: 300, message: 'Tối đa 300 ký tự' }]}>
          <Input placeholder="VD: Viện Cây ăn quả Miền Nam - Lô G2026" />
        </Form.Item>
        <Form.Item name="notes" label="Ghi chú nội bộ" rules={[{ max: 2000, message: 'Tối đa 2000 ký tự' }]}>
          <Input.TextArea rows={3} showCount maxLength={2000} placeholder="Tiêu chuẩn canh tác, tình trạng đất đầu vụ hoặc lưu ý kỹ thuật..." />
        </Form.Item>
      </Form>
    </Modal>
  )
}
