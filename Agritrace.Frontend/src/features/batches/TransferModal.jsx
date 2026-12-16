import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, App as AntApp, Descriptions, Form, Input, Modal, Select, Space, Tag, Typography } from 'antd'
import { batchesApi } from './api'
import { parseError } from '../../utils/errorHandler'

const ORG_TYPE_META = {
  FARM: { label: 'Nông trại', color: 'green' },
  PROCESSOR: { label: 'Cơ sở chế biến', color: 'blue' },
  DISTRIBUTOR: { label: 'Nhà phân phối', color: 'orange' },
  RETAILER: { label: 'Nhà bán lẻ', color: 'purple' },
}

const fmtNum = (n) => (n == null ? '—' : Number(n).toLocaleString('vi-VN', { maximumFractionDigits: 2 }))

export default function TransferModal({ batch, open, onClose }) {
  const qc = useQueryClient()
  const { message } = AntApp.useApp()
  const [form] = Form.useForm()

  const targetsQuery = useQuery({
    queryKey: ['batches', batch?.batchId, 'transfer-targets'],
    queryFn: () => batchesApi.transferTargets(batch.batchId),
    enabled: open && Boolean(batch?.batchId),
  })

  useEffect(() => {
    if (open) form.resetFields()
  }, [open, batch?.batchId, form])

  const transferMutation = useMutation({
    mutationFn: (v) =>
      batchesApi.transfer(batch.batchId, {
        targetOrganizationId: v.targetOrganizationId,
        location: v.location?.trim() || null,
        note: v.note?.trim() || null,
      }),
    onSuccess: (res) => {
      message.success(`Đã gửi yêu cầu chuyển giao lô ${res.batchCode} tới ${res.toOrganizationName} (đang chờ xác nhận nhận hàng).`)
      qc.invalidateQueries({ queryKey: ['batches'] })
      qc.invalidateQueries({ queryKey: ['incoming-transfers'] })
      qc.invalidateQueries({ queryKey: ['batch', String(batch.batchId)] })
      qc.invalidateQueries({ queryKey: ['events', String(batch.batchId)] })
      qc.invalidateQueries({ queryKey: ['org-dashboard'] })
      qc.invalidateQueries({ queryKey: ['farmer-dashboard'] })
      qc.invalidateQueries({ queryKey: ['operator-dashboard'] })
      onClose()
    },
  })

  const targets = targetsQuery.data ?? []

  return (
    <Modal
      title={batch ? `Chuyển giao lô ${batch.batchCode}` : 'Chuyển giao lô hàng'}
      open={open}
      onCancel={onClose}
      onOk={() => form.submit()}
      okText="Xác nhận chuyển giao"
      cancelText="Hủy"
      okButtonProps={{ disabled: targets.length === 0 }}
      confirmLoading={transferMutation.isPending}
      width={560}
      destroyOnHidden
    >
      {batch && (
        <Descriptions bordered size="small" column={1} style={{ marginBottom: 16 }}>
          <Descriptions.Item label="Sản phẩm">{batch.productName || '—'}</Descriptions.Item>
          <Descriptions.Item label="Số lượng">
            <strong>{fmtNum(batch.quantity)} {batch.productUnit || 'kg'}</strong>
          </Descriptions.Item>
          <Descriptions.Item label="Đơn vị đang giữ">{batch.currentOrganizationName || '—'}</Descriptions.Item>
        </Descriptions>
      )}

      {targetsQuery.error && (
        <Alert style={{ marginBottom: 12 }} type="error" showIcon message={parseError(targetsQuery.error).messages.join(' | ')} />
      )}
      {transferMutation.error && (
        <Alert style={{ marginBottom: 12 }} type="error" showIcon message={parseError(transferMutation.error).messages.join(' | ')} />
      )}
      {!targetsQuery.isLoading && !targetsQuery.error && targets.length === 0 && (
        <Alert
          style={{ marginBottom: 12 }}
          type="info"
          showIcon
          message="Chưa có tổ chức tiếp nhận phù hợp đang hoạt động ở chặng tiếp theo của chuỗi cung ứng."
        />
      )}

      <Form form={form} layout="vertical" onFinish={(v) => transferMutation.mutate(v)}>
        <Form.Item
          name="targetOrganizationId"
          label="Tổ chức tiếp nhận"
          rules={[{ required: true, message: 'Vui lòng chọn tổ chức nhận lô hàng' }]}
        >
          <Select
            showSearch
            optionFilterProp="searchText"
            placeholder="Chọn đơn vị sơ chế / phân phối / bán lẻ..."
            loading={targetsQuery.isLoading}
            options={targets.map((o) => ({
              value: o.organizationId,
              label: o.name,
              searchText: `${o.name} ${o.address ?? ''} ${ORG_TYPE_META[o.type]?.label ?? o.type}`,
              org: o,
            }))}
            optionRender={(opt) => {
              const o = opt.data.org
              const meta = ORG_TYPE_META[o.type]
              return (
                <div>
                  <Space size={6}>
                    <Typography.Text strong>{o.name}</Typography.Text>
                    <Tag color={meta?.color ?? 'default'} style={{ marginInlineEnd: 0 }}>{meta?.label ?? o.type}</Tag>
                  </Space>
                  {o.address && <div className="text-xs text-gray-500">{o.address}</div>}
                </div>
              )
            }}
          />
        </Form.Item>

        <Form.Item name="location" label="Địa điểm giao nhận" rules={[{ max: 200, message: 'Tối đa 200 ký tự' }]}>
          <Input placeholder="VD: Kho lạnh Hòa Bình, Cổng số 2..." />
        </Form.Item>

        <Form.Item name="note" label="Ghi chú giao nhận" rules={[{ max: 500, message: 'Tối đa 500 ký tự' }]}>
          <Input.TextArea
            rows={3}
            showCount
            maxLength={500}
            placeholder="VD: Xe tải lạnh 29C-123.45, tài xế Nguyễn Văn B, nhiệt độ bảo quản 6°C..."
          />
        </Form.Item>
      </Form>
    </Modal>
  )
}
