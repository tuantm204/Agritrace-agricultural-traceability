import { useEffect } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Alert, App as AntApp, Descriptions, Form, Input, Modal, Tag } from 'antd'
import { batchesApi } from './api'
import { fmtDateOnly, gradeInfo } from './qualityGrade'
import AiQcPrecheckCard from '../inspections/AiQcPrecheckCard'
import { parseError } from '../../utils/errorHandler'

const fmtNum = (n) => (n == null ? '—' : Number(n).toLocaleString('vi-VN', { maximumFractionDigits: 2 }))

export default function ReinspectionModal({ batch, open, onClose }) {
  const qc = useQueryClient()
  const { message } = AntApp.useApp()
  const [form] = Form.useForm()

  useEffect(() => {
    if (open) form.resetFields()
  }, [open, batch?.batchId, form])

  const mutation = useMutation({
    mutationFn: (v) => batchesApi.requestReinspection(batch.batchId, { note: v.note.trim() }),
    onSuccess: () => {
      message.success(`Đã gửi yêu cầu kiểm định lại cho lô ${batch.batchCode}. Kiểm định viên sẽ nhận được thông báo.`)
      qc.invalidateQueries({ queryKey: ['batches'] })
      qc.invalidateQueries({ queryKey: ['batch', String(batch.batchId)] })
      qc.invalidateQueries({ queryKey: ['events', String(batch.batchId)] })
      qc.invalidateQueries({ queryKey: ['inspections'] })
      qc.invalidateQueries({ queryKey: ['pending-inspections'] })
      qc.invalidateQueries({ queryKey: ['farmer-dashboard'] })
      qc.invalidateQueries({ queryKey: ['org-dashboard'] })
      qc.invalidateQueries({ queryKey: ['operator-dashboard'] })
      onClose()
    },
  })

  const grade = gradeInfo(batch?.qualityGrade)

  return (
    <Modal
      title={batch ? `Gửi yêu cầu kiểm định lại · ${batch.batchCode}` : 'Gửi yêu cầu kiểm định lại'}
      open={open}
      onCancel={onClose}
      onOk={() => form.submit()}
      okText="Gửi kiểm định lại"
      cancelText="Hủy"
      confirmLoading={mutation.isPending}
      destroyOnHidden
      width={660}
    >
      {batch && (
        <Descriptions bordered size="small" column={2} style={{ marginBottom: 16 }}>
          <Descriptions.Item label="Sản phẩm" span={2}>
            <strong>{batch.productName || '—'}</strong>
          </Descriptions.Item>
          <Descriptions.Item label="Số lượng">
            <strong>{fmtNum(batch.quantity)} {batch.productUnit ?? 'kg'}</strong>
          </Descriptions.Item>
          <Descriptions.Item label="Hạng chất lượng">
            {grade ? <Tag color={grade.color}>{grade.label}</Tag> : '—'}
          </Descriptions.Item>
          <Descriptions.Item label="Hạn sử dụng">{fmtDateOnly(batch.expiryDate)}</Descriptions.Item>
          <Descriptions.Item label="Kiểm định gần nhất">
            <Tag color="red">Không đạt</Tag>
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

      <AiQcPrecheckCard
        open={open}
        expectedProductName={batch?.productName}
        hint="Sau khi lọc lại quả lỗi, chụp hoặc tải ảnh khay mẫu để AI kiểm tra xem tỷ lệ đạt đã ≥ 90% chưa trước khi gửi kiểm định lại."
        onApplyNote={(data) => {
          const summary = `Đã xử lý, loại bỏ quả lỗi và sơ kiểm lại: Tổng ${data.totalFruits ?? 0} quả (Đạt: ${data.goodFruits ?? 0}, Lỗi: ${data.defectFruits ?? 0}, Tỷ lệ đạt: ${data.passRate ?? 0}%).`
          const currentNote = form.getFieldValue('note')?.trim()
          form.setFieldValue('note', currentNote ? `${currentNote} ${summary}`.slice(0, 500) : summary)
        }}
      />

      <Form form={form} layout="vertical" onFinish={(v) => mutation.mutate(v)}>
        <Form.Item
          name="note"
          label="Nội dung đã xử lý / sơ chế lại"
          rules={[
            { required: true, message: 'Vui lòng mô tả nội dung đã khắc phục trước khi gửi kiểm định lại' },
            { whitespace: true, message: 'Nội dung khắc phục không được để trống' },
          ]}
        >
          <Input.TextArea
            rows={3}
            maxLength={500}
            showCount
            placeholder="VD: Đã loại bỏ các quả dập nát, rửa sạch và phân loại lại đạt tiêu chuẩn..."
          />
        </Form.Item>
      </Form>
    </Modal>
  )
}
