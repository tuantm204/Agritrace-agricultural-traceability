import { useEffect } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Alert, App as AntApp, Descriptions, Form, Input, Modal, Tag } from 'antd'
import { batchesApi } from './api'
import { fmtDateOnly, gradeInfo } from './qualityGrade'
import { parseError } from '../../utils/errorHandler'

const fmtNum = (n) => (n == null ? '—' : Number(n).toLocaleString('vi-VN', { maximumFractionDigits: 2 }))

export default function CancelBatchModal({ batch, open, onClose }) {
  const qc = useQueryClient()
  const { message } = AntApp.useApp()
  const [form] = Form.useForm()

  useEffect(() => {
    if (open) form.resetFields()
  }, [open, batch?.batchId, form])

  const mutation = useMutation({
    mutationFn: (v) => batchesApi.cancel(batch.batchId, { reason: v.reason.trim() }),
    onSuccess: () => {
      message.warning(`Đã hủy lô ${batch.batchCode}. Lịch sử kiểm định và sự kiện hủy vẫn được lưu trữ.`)
      qc.invalidateQueries({ queryKey: ['batches'] })
      qc.invalidateQueries({ queryKey: ['batch', String(batch.batchId)] })
      qc.invalidateQueries({ queryKey: ['events', String(batch.batchId)] })
      qc.invalidateQueries({ queryKey: ['farmer-dashboard'] })
      qc.invalidateQueries({ queryKey: ['org-dashboard'] })
      qc.invalidateQueries({ queryKey: ['operator-dashboard'] })
      onClose()
    },
  })

  const grade = gradeInfo(batch?.qualityGrade)

  return (
    <Modal
      title={batch ? `Hủy lô hàng · ${batch.batchCode}` : 'Hủy lô hàng'}
      open={open}
      onCancel={onClose}
      onOk={() => form.submit()}
      okText="Xác nhận hủy lô"
      okButtonProps={{ danger: true }}
      cancelText="Đóng"
      confirmLoading={mutation.isPending}
      destroyOnHidden
      width={540}
    >
      <Alert
        type="warning"
        showIcon
        style={{ marginBottom: 14 }}
        message="Lưu ý khi hủy lô hàng"
        description="Lô hàng sẽ được đưa tồn kho về 0 kg, khóa vĩnh viễn thao tác chuyển giao/kiểm định lại và lưu lại sự kiện hủy trong lịch sử truy xuất. Hành động này không thể hoàn tác."
      />

      {batch && (
        <Descriptions bordered size="small" column={2} style={{ marginBottom: 14 }}>
          <Descriptions.Item label="Sản phẩm" span={2}>
            <strong>{batch.productName || '—'}</strong>
          </Descriptions.Item>
          <Descriptions.Item label="Số lượng hủy">
            <strong>{fmtNum(batch.quantity)} {batch.productUnit ?? 'kg'}</strong>
          </Descriptions.Item>
          <Descriptions.Item label="Hạng chất lượng">
            {grade ? <Tag color={grade.color}>{grade.label}</Tag> : '—'}
          </Descriptions.Item>
          <Descriptions.Item label="Hạn sử dụng">{fmtDateOnly(batch.expiryDate)}</Descriptions.Item>
          <Descriptions.Item label="Kiểm định">
            <Tag color="red">
              Không đạt{batch.failedInspectionCount > 0 ? ` (${batch.failedInspectionCount}/3)` : ''}
            </Tag>
          </Descriptions.Item>
        </Descriptions>
      )}

      {mutation.error && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 12 }}
          message={parseError(mutation.error).messages.join(' | ')}
        />
      )}

      <Form form={form} layout="vertical" onFinish={(v) => mutation.mutate(v)}>
        <Form.Item
          name="reason"
          label="Lý do hủy lô hàng"
          rules={[
            { required: true, message: 'Vui lòng nhập lý do hủy lô hàng' },
            { whitespace: true, message: 'Lý do hủy không được để trống' },
          ]}
        >
          <Input.TextArea
            rows={3}
            maxLength={500}
            showCount
            placeholder="VD: Sản phẩm bị hư hỏng/nhiễm sâu bệnh không thể khắc phục, tiến hành tiêu hủy..."
          />
        </Form.Item>
      </Form>
    </Modal>
  )
}
