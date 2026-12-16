import { useMemo, useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, App as AntApp, Button, Card, Col, Input, Row, Select, Space, Statistic, Table, Tag, Typography } from 'antd'
import dayjs from 'dayjs'
import { useSelector } from 'react-redux'
import { Link, useNavigate } from 'react-router-dom'
import { can } from '../../config/permissions'
import { ROLES } from '../../config/roles'
import { parseError } from '../../utils/errorHandler'
import { productsApi } from '../products/api'
import { seasonsApi } from './api'
import SeasonFormModal from './SeasonFormModal'
import { SEASON_STATUS, fmtDate, statusLabel, statusOptions } from './constants'

export default function SeasonsPage() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const { message } = AntApp.useApp()
  const user = useSelector((s) => s.auth.user)
  const canManage = can(user?.role, 'seasons.manage')
  const showOrgColumn = user?.role === ROLES.ADMIN || user?.role === ROLES.INSPECTOR
  const showFarmerColumn = user?.role !== ROLES.FARMER

  const [status, setStatus] = useState()
  const [productId, setProductId] = useState()
  const [search, setSearch] = useState('')
  const [paging, setPaging] = useState({ page: 1, pageSize: 20 })
  const [open, setOpen] = useState(false)

  const products = useQuery({
    queryKey: ['products', 'options'],
    queryFn: () => productsApi.list({ page: 1, pageSize: 100 }),
  })
  const productOptions = (products.data?.items ?? []).map((p) => ({ value: p.productId, label: p.name }))

  const params = { status, productId, search: search || undefined, ...paging }
  const query = useQuery({
    queryKey: ['seasons', params],
    queryFn: () => seasonsApi.list(params),
    placeholderData: keepPreviousData,
  })

  const items = useMemo(() => query.data?.items ?? [], [query.data])
  const totalCount = query.data?.totalCount ?? 0

  const stats = useMemo(() => {
    const today = dayjs().startOf('day')
    const growing = items.filter((s) => s.status === 'GROWING')
    const harvested = items.filter((s) => s.status === 'HARVESTED')
    const quarantined = items.filter(
      (s) => ['PLANNED', 'GROWING'].includes(s.status) && s.safeHarvestDate && dayjs(s.safeHarvestDate).isAfter(today, 'day'),
    )
    const growingArea = Math.round(growing.reduce((sum, s) => sum + Number(s.areaHectares || 0), 0) * 100) / 100
    return {
      total: totalCount,
      growing: growing.length,
      growingArea,
      harvested: harvested.length,
      quarantined: quarantined.length,
    }
  }, [items, totalCount])

  const createMutation = useMutation({
    mutationFn: seasonsApi.create,
    onSuccess: (dto) => {
      message.success(`Tạo mùa vụ${dto?.seasonCode ? ` ${dto.seasonCode}` : ''} thành công.`)
      setOpen(false)
      qc.invalidateQueries({ queryKey: ['seasons'] })
      if (dto?.seasonId) navigate(`/seasons/${dto.seasonId}`)
    },
  })

  const today = dayjs().startOf('day')
  const columns = [
    {
      title: 'Mùa vụ',
      width: 240,
      render: (_, s) => (
        <div>
          <Link to={`/seasons/${s.seasonId}`} style={{ fontWeight: 600 }}>{s.seasonCode}</Link>
          <div className="text-xs text-gray-600">{s.name}</div>
        </div>
      ),
    },
    {
      title: 'Sản phẩm',
      dataIndex: 'productName',
      render: (name, s) => name || `#${s.productId}`,
    },
    ...(showOrgColumn ? [{ title: 'Tổ chức', dataIndex: 'organizationName' }] : []),
    ...(showFarmerColumn
      ? [
          {
            title: 'Người trồng',
            dataIndex: 'createdByName',
            width: 170,
            render: (name, s) =>
              name ? (
                <div>
                  <div style={{ fontWeight: 500 }}>{name}</div>
                  {s.createdByPhone && <div className="text-xs text-gray-500">{s.createdByPhone}</div>}
                </div>
              ) : '—',
          },
        ]
      : []),
    {
      title: 'Khu vực / Lô trồng',
      render: (_, s) => (
        <div>
          <div>{s.plotName}</div>
          {s.plotLocation && <div className="text-xs text-gray-500">{s.plotLocation}</div>}
        </div>
      ),
    },
    {
      title: 'Diện tích',
      dataIndex: 'areaHectares',
      align: 'right',
      width: 110,
      render: (a) => `${Number(a ?? 0).toLocaleString('vi-VN')} ha`,
    },
    {
      title: 'Thời gian',
      width: 190,
      render: (_, s) => {
        const inQuarantine = ['PLANNED', 'GROWING'].includes(s.status) && s.safeHarvestDate && dayjs(s.safeHarvestDate).isAfter(today, 'day')
        return (
          <div>
            <div>{fmtDate(s.startDate)} → {fmtDate(s.expectedHarvestDate)}</div>
            {inQuarantine && (
              <Tag color="orange" style={{ marginTop: 4, marginInlineEnd: 0 }}>
                Cách ly đến {fmtDate(s.safeHarvestDate)}
              </Tag>
            )}
          </div>
        )
      },
    },
    {
      title: 'Trạng thái',
      dataIndex: 'status',
      width: 130,
      render: (s) => <Tag color={SEASON_STATUS[s]?.color}>{statusLabel(s)}</Tag>,
    },
    {
      title: 'Thao tác',
      width: 120,
      render: (_, s) => (
        <Link to={`/seasons/${s.seasonId}`}>
          <Button size="small">Chi tiết</Button>
        </Link>
      ),
    },
  ]

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Space style={{ justifyContent: 'space-between', width: '100%' }} wrap>
        <Typography.Title level={4} style={{ margin: 0 }}>Mùa vụ</Typography.Title>
        {canManage && (
          <Button type="primary" onClick={() => { createMutation.reset(); setOpen(true) }}>
            Tạo mùa vụ
          </Button>
        )}
      </Space>

      <Row gutter={[12, 12]}>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic title="Tổng mùa vụ" value={stats.total} />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic
              title="Đang canh tác"
              value={stats.growing}
              valueStyle={{ color: '#15803d' }}
              suffix={<span className="text-xs text-gray-500">({stats.growingArea} ha)</span>}
            />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic
              title="Đã thu hoạch"
              value={stats.harvested}
              valueStyle={{ color: stats.harvested > 0 ? '#d97706' : undefined }}
            />
          </Card>
        </Col>
        <Col xs={12} md={6}>
          <Card size="small">
            <Statistic
              title="Đang cách ly BVTV"
              value={stats.quarantined}
              valueStyle={{ color: stats.quarantined > 0 ? '#d46b08' : undefined }}
            />
          </Card>
        </Col>
      </Row>

      <Card size="small">
        <Space wrap>
          <Input.Search
            allowClear
            placeholder="Tìm theo mã, tên, lô trồng"
            onSearch={(v) => {
              setSearch(v.trim())
              setPaging((p) => ({ ...p, page: 1 }))
            }}
            style={{ width: 260 }}
          />
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            placeholder="Sản phẩm"
            options={productOptions}
            loading={products.isLoading}
            value={productId}
            onChange={(v) => {
              setProductId(v)
              setPaging((p) => ({ ...p, page: 1 }))
            }}
            style={{ width: 200 }}
          />
          <Select
            allowClear
            placeholder="Trạng thái"
            options={statusOptions}
            value={status}
            onChange={(v) => {
              setStatus(v)
              setPaging((p) => ({ ...p, page: 1 }))
            }}
            style={{ width: 170 }}
          />
        </Space>
      </Card>

      <Card size="small">
        {query.error && <Alert className="mb-4" type="error" showIcon message={parseError(query.error).messages.join(' | ')} />}
        <Table
          rowKey="seasonId"
          size="small"
          columns={columns}
          dataSource={items}
          loading={query.isFetching}
          locale={{ emptyText: 'Chưa có mùa vụ nào' }}
          pagination={{
            current: paging.page,
            pageSize: paging.pageSize,
            total: totalCount,
            showSizeChanger: true,
            showTotal: (t) => `Tổng ${t} mùa vụ`,
            onChange: (page, pageSize) => setPaging({ page, pageSize }),
          }}
          scroll={{ x: 960 }}
        />
      </Card>

      <SeasonFormModal
        open={open}
        loading={createMutation.isPending}
        error={createMutation.error}
        onCancel={() => setOpen(false)}
        onSubmit={(payload) => createMutation.mutate(payload)}
      />
    </Space>
  )
}
