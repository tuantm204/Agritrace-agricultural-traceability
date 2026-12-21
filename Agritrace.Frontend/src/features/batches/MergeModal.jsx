import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Alert, App as AntApp, Button, Col, Form, Input, InputNumber, Modal, Row, Select, Space, Tag, Typography } from 'antd'
import { batchesApi } from './api'
import { validateMerge } from './splitMerge'
import { fmtDateOnly, gradeInfo, resolveMergedGrade } from './qualityGrade'
import { parseError } from '../../utils/errorHandler'

const gradeLabel = (grade) => gradeInfo(grade)?.label ?? 'Chưa phân hạng'
const fmtNum = (n) => (n == null ? '—' : Number(n).toLocaleString('vi-VN', { maximumFractionDigits: 2 }))

// batches: danh sách lô đang hiển thị để chọn làm nguồn.
export default function MergeModal({ batches, open, onClose }) {
  const qc = useQueryClient()
  const { message, modal } = AntApp.useApp()
  const [form] = Form.useForm()
  const [localError, setLocalError] = useState(null)
  const availableBatches = batches.filter((b) => Number(b.quantity ?? 0) > 0 && !b.isRecalled)
  const batchMap = Object.fromEntries(availableBatches.map((b) => [b.batchId, b]))
  const watchedSources = Form.useWatch('sources', form) ?? []
  const firstBatch = watchedSources[0]?.batchId ? batchMap[watchedSources[0].batchId] : null

  const selectedBatches = watchedSources
    .map((s) => (s?.batchId ? batchMap[s.batchId] : null))
    .filter(Boolean)
  const { mergedGrade, isMixed } = resolveMergedGrade(selectedBatches.map((b) => b.qualityGrade))
  const mergedGradeMeta = gradeInfo(mergedGrade)
  const selectedGradeLabels = [...new Set(selectedBatches.map((b) => gradeLabel(b.qualityGrade)))]

  const toOption = (b) => {
    const g = gradeInfo(b.qualityGrade)
    const parts = [
      b.batchCode,
      b.productName,
      g?.label,
      `${Number(b.quantity).toLocaleString('vi-VN')}${b.productUnit ? ` ${b.productUnit}` : ''}`,
    ].filter(Boolean)
    return { value: b.batchId, label: parts.join(' · ') }
  }

  const optionsForRow = (rowIndex) => {
    const selectedOtherIds = new Set(
      watchedSources
        .map((s, idx) => (idx === rowIndex ? null : s?.batchId))
        .filter((id) => id != null),
    )
    return availableBatches
      .filter((b) => {
        if (selectedOtherIds.has(b.batchId)) return false
        if (rowIndex > 0 && firstBatch) {
          if (b.productId !== firstBatch.productId) return false
          if (firstBatch.currentOrganizationId != null && b.currentOrganizationId !== firstBatch.currentOrganizationId) return false
        }
        return true
      })
      .map(toOption)
  }

  const handleFirstBatchChange = (nextBatchId) => {
    const nextFirst = nextBatchId ? batchMap[nextBatchId] : null
    if (!nextFirst) return
    const currentSources = form.getFieldValue('sources') ?? []
    let changed = false
    const updated = currentSources.map((s, idx) => {
      if (idx === 0 || !s?.batchId) return s
      const b = batchMap[s.batchId]
      const incompatible =
        !b ||
        b.batchId === nextFirst.batchId ||
        b.productId !== nextFirst.productId ||
        (nextFirst.currentOrganizationId != null && b.currentOrganizationId !== nextFirst.currentOrganizationId)
      if (!incompatible) return s
      changed = true
      return { ...s, batchId: undefined, quantity: undefined }
    })
    if (changed) form.setFieldsValue({ sources: updated })
  }

  const mutation = useMutation({
    mutationFn: (v) =>
      batchesApi.merge({
        sources: v.sources.map((s) => ({ batchId: s.batchId, quantity: s.quantity })),
        location: v.location || undefined,
        description: v.description || undefined,
      }),
    onSuccess: (res) => {
      const code = res?.resultBatch?.batchCode ? ` → ${res.resultBatch.batchCode}` : ''
      message.success(`Gộp lô thành công${code}.`)
      qc.invalidateQueries({ queryKey: ['batches'] })
      qc.invalidateQueries({ queryKey: ['events'] })
      qc.invalidateQueries({ queryKey: ['operator-dashboard'] })
      qc.invalidateQueries({ queryKey: ['org-dashboard'] })
      onClose()
    },
  })

  const handleFinish = (v) => {
    const err = validateMerge(v.sources ?? [], batchMap)
    setLocalError(err)
    if (err) return
    const chosen = (v.sources ?? []).map((s) => batchMap[s.batchId]).filter(Boolean)
    const preview = resolveMergedGrade(chosen.map((b) => b.qualityGrade))
    if (preview.isMixed) {
      const sourceLabels = [...new Set(chosen.map((b) => gradeLabel(b.qualityGrade)))].join(', ')
      const resultMeta = gradeInfo(preview.mergedGrade)
      modal.confirm({
        title: 'Xác nhận gộp các lô khác hạng chất lượng',
        content: (
          <div>
            <p style={{ marginBottom: 8 }}>
              Bạn đang gộp các lô có hạng chất lượng khác nhau (<strong>{sourceLabels}</strong>).
            </p>
            <p style={{ marginBottom: 0 }}>
              Theo nguyên tắc hạ về hạng thấp nhất, lô mới sau khi gộp sẽ có hạng chất lượng:{' '}
              <Tag color={resultMeta?.color ?? 'default'} style={{ marginInlineEnd: 0 }}>
                {gradeLabel(preview.mergedGrade)}
              </Tag>
              . Bạn có chắc chắn muốn tiếp tục gộp?
            </p>
          </div>
        ),
        okText: 'Xác nhận gộp',
        cancelText: 'Hủy',
        onOk: () => mutation.mutateAsync(v),
      })
      return
    }
    mutation.mutate(v)
  }

  const totalPlannedQty = watchedSources.reduce((sum, s) => sum + Number(s?.quantity || 0), 0)
  const earliestExpiry = selectedBatches
    .map((b) => b.expiryDate)
    .filter(Boolean)
    .sort()[0] ?? null
  const mergedUnit = firstBatch?.productUnit ?? ''

  return (
    <Modal
      title="Gộp lô"
      open={open}
      onCancel={onClose}
      onOk={() => form.submit()}
      okText="Gộp lô"
      cancelText="Hủy"
      width={680}
      confirmLoading={mutation.isPending}
      afterOpenChange={(o) => { if (o) { form.resetFields(); setLocalError(null); mutation.reset() } }}
      destroyOnHidden
    >
      <Form form={form} layout="vertical" onFinish={handleFinish} initialValues={{ sources: [{}, {}] }}>
        <Form.List name="sources">
          {(fields, { add, remove }) => (
            <>
              {fields.map((f, i) => {
                const rowBatchId = watchedSources[i]?.batchId
                const rowBatch = rowBatchId ? batchMap[rowBatchId] : null
                const rowGrade = gradeInfo(rowBatch?.qualityGrade)
                return (
                  <div
                    key={f.key}
                    style={{
                      background: '#fafafa',
                      border: '1px solid #f0f0f0',
                      borderRadius: 8,
                      padding: '10px 12px',
                      marginBottom: 12,
                    }}
                  >
                    <Row gutter={12} align="bottom">
                      <Col flex="1">
                        <Form.Item
                          name={[f.name, 'batchId']}
                          label={`Lô nguồn ${i + 1}`}
                          rules={[{ required: true, message: 'Chọn lô' }]}
                          style={{ marginBottom: rowBatch ? 8 : 0 }}
                        >
                          <Select
                            showSearch
                            allowClear
                            optionFilterProp="label"
                            placeholder={i > 0 && firstBatch ? `Chọn lô cùng sản phẩm (${firstBatch.productName})` : 'Chọn lô nguồn'}
                            options={optionsForRow(i)}
                            onChange={i === 0 ? handleFirstBatchChange : undefined}
                            style={{ width: '100%' }}
                          />
                        </Form.Item>
                      </Col>
                      <Col style={{ width: 145 }}>
                        <Form.Item
                          name={[f.name, 'quantity']}
                          label="Số lượng gộp"
                          rules={[{ required: true, message: 'Nhập số lượng' }]}
                          style={{ marginBottom: rowBatch ? 8 : 0 }}
                        >
                          <InputNumber
                            min={0}
                            max={rowBatch?.quantity}
                            parser={(v) => (v ? v.replace(/,/g, '.') : '')}
                            addonAfter={rowBatch?.productUnit || undefined}
                            style={{ width: '100%' }}
                          />
                        </Form.Item>
                      </Col>
                      {fields.length > 2 && (
                        <Col style={{ paddingBottom: rowBatch ? 8 : 0 }}>
                          <Button type="link" danger onClick={() => remove(f.name)} style={{ paddingInline: 4 }}>
                            Xóa
                          </Button>
                        </Col>
                      )}
                    </Row>

                    {rowBatch && (
                      <div
                        style={{
                          display: 'flex',
                          flexWrap: 'wrap',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '6px 14px',
                          fontSize: 12,
                          color: '#4b5563',
                          paddingTop: 6,
                          borderTop: '1px dashed #e5e7eb',
                        }}
                      >
                        <Space size={[12, 4]} wrap>
                          <span>
                            Sản phẩm: <strong>{rowBatch.productName || '—'}</strong>
                          </span>
                          <span>
                            Hạng:{' '}
                            {rowGrade ? (
                              <Tag color={rowGrade.color} style={{ marginInlineEnd: 0 }}>{rowGrade.label}</Tag>
                            ) : (
                              <Typography.Text type="secondary">Chưa phân hạng</Typography.Text>
                            )}
                          </span>
                          <span>
                            Tồn kho: <strong>{fmtNum(rowBatch.quantity)} {rowBatch.productUnit ?? ''}</strong>
                          </span>
                          <span>
                            HSD: <strong>{fmtDateOnly(rowBatch.expiryDate)}</strong>
                          </span>
                          {rowBatch.seasonCode && (
                            <span>
                              Mùa vụ: <strong>{rowBatch.seasonCode}</strong>
                            </span>
                          )}
                        </Space>
                        <Button
                          type="link"
                          size="small"
                          style={{ padding: 0, height: 'auto', fontSize: 12 }}
                          onClick={() => {
                            const cur = form.getFieldValue('sources') ?? []
                            const next = cur.map((s, idx) => (idx === i ? { ...s, quantity: rowBatch.quantity } : s))
                            form.setFieldsValue({ sources: next })
                          }}
                        >
                          Lấy hết ({fmtNum(rowBatch.quantity)})
                        </Button>
                      </div>
                    )}
                  </div>
                )
              })}
              <Button onClick={() => add()} block style={{ marginBottom: 16 }}>+ Thêm lô nguồn</Button>
            </>
          )}
        </Form.List>
        {selectedBatches.length >= 2 && (
          <div
            style={{
              background: '#f0fdf4',
              border: '1px solid #bbf7d0',
              borderRadius: 8,
              padding: '8px 12px',
              marginBottom: 12,
              fontSize: 13,
            }}
          >
            <Space size={[16, 4]} wrap>
              <span>
                <strong>Lô gộp dự kiến:</strong> {fmtNum(totalPlannedQty)} {mergedUnit}
              </span>
              <span>
                Hạng:{' '}
                <Tag color={mergedGradeMeta?.color ?? 'default'} style={{ marginInlineEnd: 0 }}>
                  {gradeLabel(mergedGrade)}
                </Tag>
              </span>
              <span>
                HSD sớm nhất: <strong>{fmtDateOnly(earliestExpiry)}</strong>
              </span>
            </Space>
          </div>
        )}
        {selectedBatches.length >= 2 && isMixed && (
          <Alert
            type="warning"
            showIcon
            style={{ marginBottom: 16 }}
            message={
              <span>
                Đang chọn các lô khác hạng chất lượng ({selectedGradeLabels.join(', ')}). Sau khi gộp, lô mới sẽ hạ về:{' '}
                <Tag color={mergedGradeMeta?.color ?? 'default'} style={{ marginInlineEnd: 0 }}>
                  {gradeLabel(mergedGrade)}
                </Tag>
              </span>
            }
          />
        )}
        <Form.Item name="location" label="Địa điểm">
          <Input />
        </Form.Item>
        <Form.Item name="description" label="Ghi chú">
          <Input.TextArea rows={2} />
        </Form.Item>
      </Form>
      {localError && <Alert type="error" showIcon message={localError} />}
      {mutation.error && <Alert type="error" showIcon message={parseError(mutation.error).messages.join(' | ')} />}
    </Modal>
  )
}
