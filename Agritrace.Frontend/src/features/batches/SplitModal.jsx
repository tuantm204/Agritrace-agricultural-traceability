import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Alert, App as AntApp, Button, Form, Input, InputNumber, Modal, Space } from 'antd'
import { batchesApi } from './api'
import { validateSplit } from './splitMerge'
import { parseError } from '../../utils/errorHandler'

export default function SplitModal({ batch, open, onClose }) {
  const qc = useQueryClient()
  const { message } = AntApp.useApp()
  const [form] = Form.useForm()
  const [localError, setLocalError] = useState(null)

  const mutation = useMutation({
    mutationFn: (v) =>
      batchesApi.split(batch.batchId, {
        childBatches: v.children.map((c) => ({ quantity: c.quantity })),
        location: v.location || undefined,
      }),
    onSuccess: () => {
      message.success(`Tách lô ${batch?.batchCode ?? ''} thành công.`)
      qc.invalidateQueries({ queryKey: ['batches'] })
      qc.invalidateQueries({ queryKey: ['batch'] })
      qc.invalidateQueries({ queryKey: ['events'] })
      onClose()
    },
  })

  const handleFinish = (v) => {
    const err = validateSplit(batch.quantity, (v.children ?? []).map((c) => c?.quantity))
    setLocalError(err)
    if (!err) mutation.mutate(v)
  }

  return (
    <Modal
      title={`Tách lô ${batch?.batchCode ?? ''} (còn ${batch?.quantity ?? 0})`}
      open={open}
      onCancel={onClose}
      onOk={() => form.submit()}
      confirmLoading={mutation.isPending}
      afterOpenChange={(o) => { if (o) { form.resetFields(); setLocalError(null); mutation.reset() } }}
      destroyOnHidden
    >
      <Form form={form} layout="vertical" onFinish={handleFinish} initialValues={{ children: [{}, {}] }}>
        <Form.List name="children">
          {(fields, { add, remove }) => (
            <>
              {fields.map((f, i) => (
                <Space key={f.key} align="baseline">
                  <Form.Item name={[f.name, 'quantity']} label={`Lô con ${i + 1}`} rules={[{ required: true, message: 'Nhập số lượng' }]}>
                    <InputNumber min={0} parser={(v) => (v ? v.replace(/,/g, '.') : '')} style={{ width: 160 }} />
                  </Form.Item>
                  {fields.length > 1 && <Button type="link" danger onClick={() => remove(f.name)}>Xóa</Button>}
                </Space>
              ))}
              <Button onClick={() => add()} block style={{ marginBottom: 16 }}>+ Thêm lô con</Button>
            </>
          )}
        </Form.List>
        <Form.Item name="location" label="Địa điểm">
          <Input />
        </Form.Item>
      </Form>
      {localError && <Alert type="error" showIcon message={localError} />}
      {mutation.error && <Alert type="error" showIcon message={parseError(mutation.error).messages.join(' | ')} />}
    </Modal>
  )
}
