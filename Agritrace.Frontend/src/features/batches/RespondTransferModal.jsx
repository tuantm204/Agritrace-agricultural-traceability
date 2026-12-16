import { useEffect } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Alert, App as AntApp, Descriptions, Form, Input, Modal, Tag } from 'antd'
import dayjs from 'dayjs'
import { batchesApi } from './api'
import { fmtDateOnly, gradeInfo } from './qualityGrade'
import { parseError } from '../../utils/errorHandler'

const fmtNum = (n) => (n == null ? '—' : Number(n).toLocaleString('vi-VN', { maximumFractionDigits: 2 }))
const fmtDateTime = (d) => (d ? dayjs(d).format('DD/MM/YYYY HH:mm') : '—')

// mode: 'accept' | 'reject'
export default function RespondTransferModal({ batch, mode, open, onClose, onCompleted }) {
  const qc = useQueryClient()
  const { message } = AntApp.useApp()
  const [form] = Form.useForm()
  const isAccept = mode === 'accept'

  useEffect(() => {
    if (open) form.resetFields()
  }, [open, mode, batch?.batchId, form])

  const invalidateAll = (batchId) => {
    qc.invalidateQueries({ queryKey: ['batches'] })
    qc.invalidateQueries({ queryKey: ['incoming-transfers'] })
    qc.invalidateQueries({ queryKey: ['rejected-transfers'] })
    qc.invalidateQueries({ queryKey: ['batch', String(batchId)] })
    qc.invalidateQueries({ queryKey: ['events', String(batchId)] })
    qc.invalidateQueries({ queryKey: ['org-dashboard'] })
    qc.invalidateQueries({ queryKey: ['operator-dashboard'] })
    qc.invalidateQueries({ queryKey: ['farmer-dashboard'] })
  }

  const acceptMutation = useMutation({
    mutationFn: (v) =>
      batchesApi.acceptTransfer(batch.batchId, {
        location: v.location?.trim() || null,
        note: v.note?.trim() || null,
      }),
    onSuccess: (res) => {
      message.success(`Đã xác nhận nhận lô ${res.batchCode}. Lô hàng đã được đưa vào danh sách quản lý.`)
      invalidateAll(batch.batchId)
      onClose()
      onCompleted?.('accept')
    },
  })

  const rejectMutation = useMutation({
    mutationFn: (v) =>
      batchesApi.rejectTransfer(batch.batchId, {
        reason: v.reason.trim(),
      }),
    onSuccess: (res) => {
      message.warning(`Đã hoàn trả lô ${res.batchCode} về ${res.fromOrganizationName}.`)
      invalidateAll(batch.batchId)
      onClose()
      onCompleted?.('reject')
    },
  })

  const activeMutation = isAccept ? acceptMutation : rejectMutation
  const transfer = batch?.pendingTransfer
  const grade = gradeInfo(batch?.qualityGrade)

  return (
    <Modal
      title={
        isAccept
          ? `Xác nhận nhận lô ${batch?.batchCode ?? ''}`
          : `Hoàn trả lô ${batch?.batchCode ?? ''}`
      }
      open={open}
      onCancel={onClose}
      onOk={() => form.submit()}
      okText={isAccept ? 'Xác nhận nhận hàng' : 'Xác nhận hoàn trả'}
      cancelText="Hủy"
      okButtonProps={{ danger: !isAccept }}
      confirmLoading={activeMutation.isPending}
      destroyOnHidden
      width={540}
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
          <Descriptions.Item label="Đơn vị gửi">{transfer?.fromOrganizationName || batch.currentOrganizationName || '—'}</Descriptions.Item>
          {transfer?.eventTime && (
            <Descriptions.Item label="Thời gian gửi" span={2}>
              {fmtDateTime(transfer.eventTime)}
            </Descriptions.Item>
          )}
          {transfer?.note && (
            <Descriptions.Item label="Ghi chú từ bên gửi" span={2}>
              {transfer.note}
            </Descriptions.Item>
          )}
        </Descriptions>
      )}

      {activeMutation.error && (
        <Alert
          type="error"
          showIcon
          style={{ marginBottom: 12 }}
          message={parseError(activeMutation.error).messages.join(' | ')}
        />
      )}

      <Form
        form={form}
        layout="vertical"
        onFinish={(v) => (isAccept ? acceptMutation.mutate(v) : rejectMutation.mutate(v))}
      >
        {isAccept ? (
          <>
            <Form.Item name="location" label="Kho / địa điểm tiếp nhận (tùy chọn)">
              <Input placeholder="VD: Kho lạnh số 1 - Nhà máy sơ chế Hà Đông" maxLength={200} />
            </Form.Item>
            <Form.Item name="note" label="Ghi chú nhận hàng (tùy chọn)">
              <Input.TextArea rows={2} placeholder="VD: Đủ số lượng, cảm quan tươi tốt" maxLength={500} />
            </Form.Item>
          </>
        ) : (
          <Form.Item
            name="reason"
            label="Lý do hoàn trả"
            rules={[
              { required: true, message: 'Vui lòng nhập lý do hoàn trả lô hàng' },
              { whitespace: true, message: 'Lý do hoàn trả không được để trống' },
            ]}
          >
            <Input.TextArea
              rows={3}
              placeholder="VD: Sản phẩm bị dập nát trong quá trình vận chuyển / sai số lượng thực nhận..."
              maxLength={500}
              showCount
            />
          </Form.Item>
        )}
      </Form>
    </Modal>
  )
}
