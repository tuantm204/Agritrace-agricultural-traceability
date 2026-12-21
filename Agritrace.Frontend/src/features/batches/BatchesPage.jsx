import { useEffect, useMemo, useState } from 'react'
import { keepPreviousData, useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Alert, App as AntApp, Badge, Button, Card, Checkbox, Col, DatePicker, Descriptions, Form, Input, InputNumber, Modal, Row, Select, Space,
  Statistic, Table, Tabs, Tag, Tooltip, Typography,
} from 'antd'
import { Link, useSearchParams } from 'react-router-dom'
import { batchesApi, saveBlob } from './api'
import { productsApi } from '../products/api'
import { seasonsApi } from '../seasons/api'
import { fmtDate } from '../seasons/constants'
import SplitModal from './SplitModal'
import MergeModal from './MergeModal'
import TransferModal from './TransferModal'
import RespondTransferModal from './RespondTransferModal'
import ReinspectionModal from './ReinspectionModal'
import CancelBatchModal from './CancelBatchModal'
import AiQcPrecheckCard from '../inspections/AiQcPrecheckCard'
import {
  MAX_FAILED_INSPECTIONS,
  canCancelBatch,
  canCreateBatch,
  canReceiveIncoming,
  canRequestReinspection,
  canSplitMerge as checkSplitMerge,
  canTransfer as checkTransfer,
  isTransferredOut,
} from '../../config/permissions'
import { ROLES } from '../../config/roles'
import { useSelector } from 'react-redux'
import { parseError } from '../../utils/errorHandler'
import dayjs from 'dayjs'
import { QUALITY_GRADES, gradeInfo, expiryStatus, fmtDateOnly, toDateOnly } from './qualityGrade'

const fmtNum = (n) => (n == null ? '—' : Number(n).toLocaleString('vi-VN', { maximumFractionDigits: 2 }))
const fmtDateTime = (d) => (d ? dayjs(d).format('DD/MM/YYYY HH:mm') : '—')

const INSPECTION_TAGS = {
  PASS: { color: 'green', label: 'Đạt' },
  FAIL: { color: 'red', label: 'Không đạt' },
  PENDING: { color: 'gold', label: 'Chờ kiểm định' },
}

function ErrorAlert({ error }) {
  if (!error) return null
  return <Alert className="mb-3" type="error" showIcon message={parseError(error).messages.join(' | ')} />
}

function InspectionBadge({ result, failedCount }) {
  const inspection = INSPECTION_TAGS[result] ?? INSPECTION_TAGS.PENDING
  const suffix = result === 'FAIL' && failedCount > 0 ? ` (${failedCount}/${MAX_FAILED_INSPECTIONS})` : ''
  return <Tag color={inspection.color}>{inspection.label}{suffix}</Tag>
}

function BatchStatus({ row, transferred }) {
  if (row.isRecalled) return <Tag color="red">Thu hồi</Tag>
  if (row.isCancelled) return <Tag color="red">Đã hủy</Tag>
  if (transferred) return <Tag color="blue">Đã chuyển giao</Tag>
  const transfer = row.pendingTransfer
  if (transfer?.status === 'PENDING') {
    return (
      <Tooltip title={`Đang chờ ${transfer.toOrganizationName || 'bên nhận'} xác nhận nhận hàng`}>
        <Tag color="processing">Chờ nhận</Tag>
      </Tooltip>
    )
  }
  if (transfer?.status === 'REJECTED') {
    return (
      <Tooltip title={`Bị ${transfer.toOrganizationName || 'bên nhận'} hoàn trả. Lý do: ${transfer.note || '—'}`}>
        <Tag color="volcano">Bị hoàn trả</Tag>
      </Tooltip>
    )
  }
  if (Number(row.quantity ?? 0) <= 0) return <Tag>Đã xuất hết</Tag>
  return <Tag color="green">Đang giữ</Tag>
}

const isYieldError = (e) => {
  const { status, messages } = parseError(e)
  return e != null && status === 400 && messages.some((m) => m.includes('vượt sản lượng thực tế'))
}

export default function BatchesPage() {
  const qc = useQueryClient()
  const { message } = AntApp.useApp()
  const [searchParams, setSearchParams] = useSearchParams()
  const [filters, setFilters] = useState({ page: 1, pageSize: 10, excludeEmpty: true })
  const [activeTab, setActiveTab] = useState('owned')
  const [incomingPage, setIncomingPage] = useState({ page: 1, pageSize: 10 })
  const [rejectedPage, setRejectedPage] = useState({ page: 1, pageSize: 10 })
  const [open, setOpen] = useState(false)
  const [prefillSeasonId, setPrefillSeasonId] = useState(null)
  const [splitTarget, setSplitTarget] = useState(null)
  const [transferTarget, setTransferTarget] = useState(null)
  const [reinspectTarget, setReinspectTarget] = useState(null)
  const [cancelTarget, setCancelTarget] = useState(null)
  const [respondState, setRespondState] = useState({ batch: null, mode: 'accept' })
  const [mergeOpen, setMergeOpen] = useState(false)
  const user = useSelector((s) => s.auth.user)
  const canCreate = canCreateBatch(user)
  const canSplitMerge = checkSplitMerge(user)
  const showIncomingTab = canReceiveIncoming(user)
  const showFarmerColumn = user?.role !== ROLES.FARMER
  const [form] = Form.useForm()

  useEffect(() => {
    const raw = searchParams.get('createForSeason')
    if (!raw || !canCreate) return
    const id = Number(raw)
    const next = new URLSearchParams(searchParams)
    next.delete('createForSeason')
    setSearchParams(next, { replace: true })
    if (Number.isInteger(id) && id > 0) {
      setPrefillSeasonId(id)
      setOpen(true)
    }
  }, [searchParams, setSearchParams, canCreate])

  useEffect(() => {
    if (!open || prefillSeasonId == null) return
    form.resetFields()
    form.setFieldsValue({ seasonId: prefillSeasonId })
  }, [open, prefillSeasonId, form])

  const query = useQuery({
    queryKey: ['batches', filters],
    queryFn: () => batchesApi.list(filters),
    placeholderData: keepPreviousData,
  })
  const incomingQuery = useQuery({
    queryKey: ['incoming-transfers', incomingPage],
    queryFn: () => batchesApi.incomingTransfers(incomingPage),
    enabled: showIncomingTab,
    placeholderData: keepPreviousData,
  })
  const incomingItems = incomingQuery.data?.items ?? []
  const incomingTotal = incomingQuery.data?.totalCount ?? 0
  const rejectedQuery = useQuery({
    queryKey: ['rejected-transfers', rejectedPage],
    queryFn: () => batchesApi.rejectedTransfers(rejectedPage),
    enabled: showIncomingTab,
    placeholderData: keepPreviousData,
  })
  const rejectedItems = rejectedQuery.data?.items ?? []
  const rejectedTotal = rejectedQuery.data?.totalCount ?? 0
  const productsQuery = useQuery({ queryKey: ['products', 'all'], queryFn: () => productsApi.list({ page: 1, pageSize: 100 }) })
  const productOptions = (productsQuery.data?.items ?? []).map((p) => ({
    value: p.productId,
    label: p.unit ? `${p.name} (${p.unit})` : p.name,
  }))

  const seasonsQuery = useQuery({
    queryKey: ['seasons', 'harvested'],
    queryFn: () => seasonsApi.list({ status: 'HARVESTED', page: 1, pageSize: 100 }),
    enabled: open,
  })
  const harvestedSeasons = (seasonsQuery.data?.items ?? []).filter((s) => s.actualYieldKg != null && Number(s.actualYieldKg) > 0)
  const seasonAllocationQueries = useQueries({
    queries: harvestedSeasons.map((s) => ({
      queryKey: ['seasons', s.seasonId, 'allocation'],
      queryFn: () => seasonsApi.allocation(s.seasonId),
      enabled: open,
    })),
  })
  const allocationBySeasonId = new Map(
    harvestedSeasons.map((s, idx) => [s.seasonId, seasonAllocationQueries[idx]?.data]),
  )
  const allocationsLoading = seasonAllocationQueries.some((q) => q.isLoading)
  const availableSeasons = harvestedSeasons.filter((s) => {
    const alloc = allocationBySeasonId.get(s.seasonId)
    if (!alloc?.yieldLimited) return true
    return Number(alloc.remainingKg ?? 0) > 0
  })
  const seasonOptions = availableSeasons.map((s) => {
    const alloc = allocationBySeasonId.get(s.seasonId)
    const remainText =
      alloc?.yieldLimited && alloc.remainingKg != null
        ? `còn lại ${fmtNum(alloc.remainingKg)} / ${fmtNum(s.actualYieldKg)} kg`
        : `thu hoạch ${fmtNum(s.actualYieldKg)} kg`
    return {
      value: s.seasonId,
      label: `${s.seasonCode} – ${s.productName ?? s.productId} (${remainText})`,
    }
  })
  const selectedSeasonId = Form.useWatch('seasonId', form)
  const selectedSeason = harvestedSeasons.find((s) => s.seasonId === selectedSeasonId)

  const allocationQuery = useQuery({
    queryKey: ['seasons', selectedSeasonId, 'allocation'],
    queryFn: () => seasonsApi.allocation(selectedSeasonId),
    enabled: open && selectedSeasonId != null,
  })
  const allocation = allocationQuery.data
  const remaining = allocation?.yieldLimited ? allocation.remainingKg : null
  const exhausted = remaining != null && remaining <= 0

  const items = useMemo(() => query.data?.items ?? [], [query.data])
  const totalCount = query.data?.totalCount ?? 0

  const stats = useMemo(() => {
    const totalQty = items.reduce((sum, b) => sum + Number(b.quantity || 0), 0)
    const passed = items.filter((b) => b.latestInspectionResult === 'PASS').length
    const alerts = items.filter((b) => {
      if (b.isRecalled) return true
      if (!b.expiryDate) return false
      const st = expiryStatus(b.expiryDate)
      return st.color === 'red' || st.color === 'orange'
    }).length
    return {
      total: totalCount,
      totalQty: Math.round(totalQty * 100) / 100,
      passed,
      alerts,
    }
  }, [items, totalCount])

  const createMutation = useMutation({
    mutationFn: batchesApi.create,
    onSuccess: (created) => {
      message.success(`Tạo lô hàng${created?.batchCode ? ` ${created.batchCode}` : ''} thành công.`)
      setOpen(false)
      setPrefillSeasonId(null)
      qc.invalidateQueries({ queryKey: ['batches'] })
      qc.invalidateQueries({ queryKey: ['seasons'] })
    },
    onError: (err) => {
      if (isYieldError(err)) {
        form.setFields([{ name: 'quantity', errors: parseError(err).messages }])
        allocationQuery.refetch()
      }
    },
  })
  const qrMutation = useMutation({
    mutationFn: ({ id, code }) => batchesApi.downloadQr(id).then((blob) => saveBlob(blob, `${code}.png`)),
  })

  const columns = [
    {
      title: 'Mã lô / Sản phẩm',
      width: 210,
      render: (_, row) => (
        <div>
          <Link to={`/batches/${row.batchId}`} style={{ fontWeight: 600 }}>{row.batchCode}</Link>
          <div className="text-xs text-gray-500">{row.productName}</div>
        </div>
      ),
    },
    ...(showFarmerColumn
      ? [
        {
          title: 'Người trồng',
          dataIndex: 'farmerName',
          width: 165,
          render: (name, row) =>
            name ? (
              <div>
                <div style={{ fontWeight: 500 }}>{name}</div>
                {row.farmerPhone && <div className="text-xs text-gray-500">{row.farmerPhone}</div>}
              </div>
            ) : '—',
        },
      ]
      : []),
    {
      title: 'Hạng',
      dataIndex: 'qualityGrade',
      width: 110,
      render: (g) => {
        const info = gradeInfo(g)
        return info ? <Tag color={info.color}>{info.label}</Tag> : '—'
      },
    },
    {
      title: 'Số lượng',
      dataIndex: 'quantity',
      width: 115,
      render: (q, row) => `${fmtNum(q)} ${row.productUnit ?? ''}`.trim(),
    },
    { title: 'Ngày tạo', dataIndex: 'createdAt', width: 140, render: fmtDateTime },
    {
      title: 'Kiểm định',
      dataIndex: 'latestInspectionResult',
      width: 145,
      render: (r, row) => <InspectionBadge result={r} failedCount={row.failedInspectionCount} />,
    },
    { title: 'Trạng thái', key: 'status', width: 135, render: (_, row) => <BatchStatus row={row} transferred={isTransferredOut(user, row)} /> },
    {
      title: 'Thao tác',
      width: canSplitMerge ? 310 : 300,
      fixed: 'right',
      render: (_, row) => {
        const transferred = isTransferredOut(user, row)
        return (
          <Space size="small" wrap={false}>
            <Link to={`/batches/${row.batchId}`}>
              <Button size="small">Chi tiết</Button>
            </Link>
            <Button
              size="small"
              loading={qrMutation.isPending && qrMutation.variables?.id === row.batchId}
              onClick={() => qrMutation.mutate({ id: row.batchId, code: row.batchCode })}
            >
              Tải QR
            </Button>
            {checkTransfer(user, row) && (
              <Button size="small" type="primary" ghost onClick={() => setTransferTarget(row)}>Chuyển giao</Button>
            )}
            {canRequestReinspection(user, row) && (
              <Button
                size="small"
                style={{ borderColor: '#d97706', color: '#b45309' }}
                onClick={() => setReinspectTarget(row)}
              >
                Kiểm định lại
              </Button>
            )}
            {canCancelBatch(user, row) && (
              <Button size="small" danger onClick={() => setCancelTarget(row)}>
                Hủy lô
              </Button>
            )}
            {canSplitMerge && !transferred && row.pendingTransfer?.status !== 'PENDING' && Number(row.quantity ?? 0) > 0 && (
              <Button size="small" onClick={() => setSplitTarget(row)}>Tách lô</Button>
            )}
          </Space>
        )
      },
    },
  ]

  const incomingColumns = [
    {
      title: 'Mã lô / Sản phẩm',
      width: 210,
      render: (_, row) => (
        <div>
          <Link to={`/batches/${row.batchId}`} style={{ fontWeight: 600 }}>{row.batchCode}</Link>
          <div className="text-xs text-gray-500">{row.productName}</div>
        </div>
      ),
    },
    {
      title: 'Đơn vị gửi',
      width: 180,
      render: (_, row) => row.pendingTransfer?.fromOrganizationName || row.currentOrganizationName || '—',
    },
    {
      title: 'Hạng',
      dataIndex: 'qualityGrade',
      width: 105,
      render: (g) => {
        const info = gradeInfo(g)
        return info ? <Tag color={info.color}>{info.label}</Tag> : '—'
      },
    },
    {
      title: 'Số lượng',
      dataIndex: 'quantity',
      width: 110,
      render: (q, row) => `${fmtNum(q)} ${row.productUnit ?? ''}`.trim(),
    },
    {
      title: 'Hạn sử dụng',
      dataIndex: 'expiryDate',
      width: 115,
      render: (d) => (d ? fmtDateOnly(d) : '—'),
    },
    {
      title: 'Ghi chú gửi',
      width: 200,
      ellipsis: true,
      render: (_, row) => row.pendingTransfer?.note || '—',
    },
    {
      title: 'Thời gian gửi',
      width: 140,
      render: (_, row) => fmtDateTime(row.pendingTransfer?.eventTime),
    },
    {
      title: 'Thao tác',
      width: 265,
      fixed: 'right',
      render: (_, row) => (
        <Space size="small" wrap={false}>
          <Link to={`/batches/${row.batchId}`}>
            <Button size="small">Xem trước</Button>
          </Link>
          <Button size="small" type="primary" onClick={() => setRespondState({ batch: row, mode: 'accept' })}>
            Nhận hàng
          </Button>
          <Button size="small" danger onClick={() => setRespondState({ batch: row, mode: 'reject' })}>
            Hoàn trả
          </Button>
        </Space>
      ),
    },
  ]

  const summaryItems = selectedSeason && [
    { key: 'product', label: 'Sản phẩm', children: selectedSeason.productName ?? selectedSeason.productId },
    {
      key: 'plot',
      label: 'Khu vực / Lô trồng',
      children: selectedSeason.plotLocation ? `${selectedSeason.plotName} (${selectedSeason.plotLocation})` : selectedSeason.plotName,
    },
    { key: 'harvest', label: 'Ngày thu hoạch', children: fmtDate(selectedSeason.actualHarvestDate) },
    {
      key: 'yield',
      label: 'Sản lượng',
      children: allocationQuery.isLoading ? 'Đang tính…' : (
        <span>
          Tổng vụ: <b>{fmtNum(selectedSeason.actualYieldKg)} kg</b> • Đã tạo lô: <b>{fmtNum(allocation?.allocatedKg)} kg</b>
          {remaining != null && (
            <> • Còn lại: <Typography.Text strong type={exhausted ? 'danger' : 'success'}>{fmtNum(remaining)} kg</Typography.Text></>
          )}
        </span>
      ),
    },
  ]

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Space style={{ justifyContent: 'space-between', width: '100%' }} wrap>
        <Typography.Title level={4} style={{ margin: 0 }}>Lô hàng</Typography.Title>
        <Space wrap>
          {canSplitMerge && <Button onClick={() => setMergeOpen(true)}>Gộp lô</Button>}
          {canCreate && (
            <Button
              type="primary"
              onClick={() => {
                createMutation.reset()
                setPrefillSeasonId(null)
                form.resetFields()
                setOpen(true)
              }}
            >
              Tạo lô mới
            </Button>
          )}
        </Space>
      </Space>

      <Row gutter={[12, 12]}>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic title="Tổng lô hàng" value={stats.total} />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic title="Sản lượng " value={stats.totalQty} formatter={(v) => fmtNum(v)} suffix="kg" />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic title="Đạt kiểm định" value={stats.passed} valueStyle={{ color: '#15803d' }} />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic
              title="Cảnh báo (Thu hồi / HSD)"
              value={stats.alerts}
              valueStyle={{ color: stats.alerts > 0 ? '#dc2626' : undefined }}
            />
          </Card>
        </Col>
      </Row>

      {showIncomingTab && (
        <Card size="small" styles={{ body: { padding: '0 16px' } }}>
          <Tabs
            activeKey={activeTab}
            onChange={setActiveTab}
            style={{ marginBottom: -1 }}
            items={[
              { key: 'owned', label: `Lô hàng đang quản lý (${totalCount})` },
              { key: 'incoming', label: `Chờ nhận hàng (${incomingTotal})` },
              { key: 'rejected', label: `Đã từ chối (${rejectedTotal})` },
            ]}
          />
        </Card>
      )}

      {(!showIncomingTab || activeTab === 'owned') ? (
        <>
          <Card size="small">
            <Space wrap>
              <Input.Search
                placeholder="Tìm theo mã lô"
                allowClear
                style={{ width: 220 }}
                onSearch={(batchCode) => setFilters((f) => ({ ...f, batchCode: batchCode?.trim() || undefined, page: 1 }))}
              />
              <Select
                placeholder="Sản phẩm"
                allowClear
                showSearch
                optionFilterProp="label"
                style={{ width: 220 }}
                options={productOptions}
                onChange={(productId) => setFilters((f) => ({ ...f, productId, page: 1 }))}
              />
              <DatePicker.RangePicker
                placeholder={['Từ ngày', 'Đến ngày']}
                format="DD/MM/YYYY"
                onChange={(r) =>
                  setFilters((f) => ({
                    ...f,
                    fromDate: r?.[0]?.startOf('day').toISOString(),
                    toDate: r?.[1]?.endOf('day').toISOString(),
                    page: 1,
                  }))
                }
              />
              <Checkbox
                checked={!filters.excludeEmpty}
                onChange={(e) => setFilters((f) => ({ ...f, excludeEmpty: !e.target.checked, page: 1 }))}
              >
                Hiện lô đã hết (0 kg)
              </Checkbox>
            </Space>
          </Card>

          <Card size="small">
            <ErrorAlert error={query.error || qrMutation.error} />
            <Table
              rowKey="batchId"
              size="small"
              loading={query.isFetching}
              columns={columns}
              dataSource={items}
              rowClassName={(row) => (Number(row.quantity ?? 0) <= 0 ? 'opacity-60' : '')}
              scroll={{ x: 1280 }}
              locale={{ emptyText: 'Chưa có lô hàng nào' }}
              pagination={{
                current: filters.page,
                pageSize: filters.pageSize,
                total: totalCount,
                showSizeChanger: true,
                showTotal: (t) => `Tổng ${t} lô hàng`,
                onChange: (page, pageSize) => setFilters((f) => ({ ...f, page, pageSize })),
              }}
            />
          </Card>
        </>
      ) : activeTab === 'incoming' ? (
        <Card size="small">
          <ErrorAlert error={incomingQuery.error} />
          <Table
            rowKey="batchId"
            size="small"
            loading={incomingQuery.isFetching}
            columns={incomingColumns}
            dataSource={incomingItems}
            scroll={{ x: 1120 }}
            locale={{ emptyText: 'Hiện không có lô hàng nào đang chờ xác nhận nhận' }}
            pagination={{
              current: incomingPage.page,
              pageSize: incomingPage.pageSize,
              total: incomingTotal,
              showSizeChanger: true,
              showTotal: (t) => `Tổng ${t} lô chờ nhận`,
              onChange: (page, pageSize) => setIncomingPage({ page, pageSize }),
            }}
          />
        </Card>
      ) : (
        <Card size="small">
          <ErrorAlert error={rejectedQuery.error} />
          <Table
            rowKey="eventId"
            size="small"
            loading={rejectedQuery.isFetching}
            columns={[
              {
                title: 'Mã lô / Sản phẩm',
                width: 200,
                render: (_, r) => (
                  <div>
                    <Link to={`/batches/${r.batchId}`} className="font-semibold">
                      {r.batchCode}
                    </Link>
                    <div className="text-xs text-gray-500">{r.productName ?? `#${r.productId}`}</div>
                  </div>
                ),
              },
              {
                title: 'Đơn vị gửi',
                dataIndex: 'fromOrganizationName',
                width: 190,
                render: (v) => v || '—',
              },
              {
                title: 'Hạng',
                dataIndex: 'qualityGrade',
                width: 100,
                render: (g) => {
                  const info = gradeInfo(g)
                  return info ? <Tag color={info.color}>{info.label}</Tag> : '—'
                },
              },
              {
                title: 'Số lượng',
                width: 110,
                render: (_, r) => `${fmtNum(r.quantity)} ${r.productUnit ?? 'kg'}`,
              },
              {
                title: 'Lý do từ chối',
                dataIndex: 'reason',
                render: (v) => <span className="text-red-700">{v || '—'}</span>,
              },
              {
                title: 'Người từ chối',
                dataIndex: 'rejectedByName',
                width: 150,
                render: (v) => v || '—',
              },
              {
                title: 'Thời gian từ chối',
                dataIndex: 'rejectedAt',
                width: 145,
                render: (v) => (v ? dayjs(v).format('DD/MM/YYYY HH:mm') : '—'),
              },
              {
                title: 'Thao tác',
                width: 90,
                render: (_, r) => (
                  <Link to={`/batches/${r.batchId}`}>
                    <Button size="small">Chi tiết</Button>
                  </Link>
                ),
              },
            ]}
            dataSource={rejectedItems}
            scroll={{ x: 1080 }}
            locale={{ emptyText: 'Chưa có lô hàng nào bị từ chối nhận' }}
            pagination={{
              current: rejectedPage.page,
              pageSize: rejectedPage.pageSize,
              total: rejectedTotal,
              showSizeChanger: true,
              showTotal: (t) => `Tổng ${t} lượt từ chối`,
              onChange: (page, pageSize) => setRejectedPage({ page, pageSize }),
            }}
          />
        </Card>
      )}

      <SplitModal batch={splitTarget} open={splitTarget !== null} onClose={() => setSplitTarget(null)} />
      <TransferModal batch={transferTarget} open={transferTarget !== null} onClose={() => setTransferTarget(null)} />
      <ReinspectionModal batch={reinspectTarget} open={reinspectTarget !== null} onClose={() => setReinspectTarget(null)} />
      <CancelBatchModal batch={cancelTarget} open={cancelTarget !== null} onClose={() => setCancelTarget(null)} />
      <RespondTransferModal
        batch={respondState.batch}
        mode={respondState.mode}
        open={respondState.batch !== null}
        onClose={() => setRespondState({ batch: null, mode: 'accept' })}
      />
      <MergeModal batches={items} open={mergeOpen} onClose={() => setMergeOpen(false)} />

      <Modal
        title="Tạo lô hàng"
        open={open}
        onCancel={() => { setOpen(false); setPrefillSeasonId(null) }}
        onOk={() => form.submit()}
        okText="Tạo lô"
        cancelText="Hủy"
        okButtonProps={{ disabled: exhausted }}
        confirmLoading={createMutation.isPending}
        width={660}
        destroyOnHidden
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={(v) => {
            const season = harvestedSeasons.find((s) => s.seasonId === v.seasonId)
            createMutation.mutate({
              productId: season.productId,
              seasonId: v.seasonId,
              quantity: v.quantity,
              qualityGrade: v.qualityGrade ?? null,
              expiryDate: v.expiryDate ? v.expiryDate.format('YYYY-MM-DD') : null,
            })
          }}
        >
          <Form.Item name="seasonId" label="Mùa vụ đã thu hoạch" rules={[{ required: true, message: 'Vui lòng chọn mùa vụ đã thu hoạch' }]}>
            <Select
              showSearch
              optionFilterProp="label"
              placeholder="Chọn mùa vụ đã thu hoạch"
              options={seasonOptions}
              loading={seasonsQuery.isLoading || allocationsLoading}
              notFoundContent="Không còn mùa vụ nào còn sản lượng khả dụng để tạo lô"
            />
          </Form.Item>
          {summaryItems && <Descriptions size="small" column={1} bordered items={summaryItems} style={{ marginBottom: 16 }} />}
          {exhausted && <Alert type="warning" showIcon message="Mùa vụ này đã tạo lô hết sản lượng thực tế." style={{ marginBottom: 16 }} />}
          <Form.Item
            name="quantity"
            label={
              <Space size="small">
                <span>Số lượng ban đầu (kg)</span>
                {remaining != null && remaining > 0 && (
                  <Button
                    type="link"
                    size="small"
                    style={{ padding: 0, height: 'auto' }}
                    onClick={() => form.setFieldValue('quantity', remaining)}
                  >
                    Dùng hết phần còn lại ({fmtNum(remaining)} kg)
                  </Button>
                )}
              </Space>
            }
            dependencies={['seasonId']}
            rules={[
              { required: true, message: 'Vui lòng nhập số lượng' },
              { type: 'number', min: 0.01, message: 'Phải lớn hơn 0' },
              {
                validator: (_, value) => {
                  if (value == null || !selectedSeason) return Promise.resolve()
                  if (remaining != null && value > remaining)
                    return Promise.reject(new Error(`Vượt sản lượng còn lại ${fmtNum(remaining)} kg`))
                  if (value > selectedSeason.actualYieldKg)
                    return Promise.reject(new Error(`Không vượt sản lượng thực tế ${fmtNum(selectedSeason.actualYieldKg)} kg`))
                  return Promise.resolve()
                },
              },
            ]}
          >
            <InputNumber
              style={{ width: '100%' }}
              min={0}
              precision={2}
              parser={(v) => (v ? v.replace(/,/g, '.') : '')}
              disabled={exhausted}
              placeholder="VD: 500"
            />
          </Form.Item>
          <Row gutter={16}>
            <Col xs={24} md={12}>
              <Form.Item name="qualityGrade" label="Hạng chất lượng">
                <Select allowClear placeholder="Chọn hạng (tùy chọn)" options={QUALITY_GRADES.map(({ value, label }) => ({ value, label }))} />
              </Form.Item>
            </Col>
            <Col xs={24} md={12}>
              <Form.Item
                name="expiryDate"
                label="Hạn sử dụng"
                extra={selectedSeason?.actualHarvestDate ? `Từ ${fmtDateOnly(selectedSeason.actualHarvestDate)} trở đi` : undefined}
              >
                <DatePicker
                  style={{ width: '100%' }}
                  format="DD/MM/YYYY"
                  placeholder="Chọn ngày (tùy chọn)"
                  disabledDate={(d) =>
                    selectedSeason?.actualHarvestDate != null && d.isBefore(dayjs(toDateOnly(selectedSeason.actualHarvestDate)), 'day')}
                />
              </Form.Item>
            </Col>
          </Row>
        </Form>
        <AiQcPrecheckCard
          open={open}
          expectedProductName={selectedSeason?.productName}
          hint="Tự chụp hoặc tải ảnh khay quả mẫu để kiểm tra sơ bộ tỷ lệ đạt trước khi tạo lô. Kết quả chỉ mang tính tham khảo — lô tạo xong vẫn chờ Kiểm định viên đánh giá chính thức."
        />
        <ErrorAlert error={isYieldError(createMutation.error) ? null : createMutation.error} />
      </Modal>
    </Space>
  )
}
