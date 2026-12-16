import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Alert, Button, Card, Col, Empty, Row, Space, Spin, Statistic, Table, Tag, Typography } from 'antd'
import { ArrowLeftOutlined, BranchesOutlined, QrcodeOutlined } from '@ant-design/icons'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import LineageGraph from './LineageGraph'
import { publicTraceApi } from './api'
import { parseError } from '../../utils/errorHandler'

const RELATION_TAG = {
  SPLIT: { label: 'Tách lô', color: 'blue' },
  MERGE: { label: 'Gộp lô', color: 'purple' },
}

export default function LineagePage() {
  const { batchId } = useParams()
  const location = useLocation()
  const navigate = useNavigate()
  const isInternal = location.pathname.startsWith('/batches/')
  const detailPath = (id) => (isInternal ? `/batches/${id}` : `/trace/${id}`)

  const query = useQuery({
    queryKey: ['public-lineage', batchId],
    queryFn: () => publicTraceApi.getLineage(batchId),
    retry: false,
  })

  const { nodes = [], edges = [] } = query.data ?? {}

  const summary = useMemo(() => {
    const incomingMap = new Map()
    const outgoingMap = new Map()
    edges.forEach((e) => {
      if (!incomingMap.has(e.targetBatchId)) incomingMap.set(e.targetBatchId, [])
      incomingMap.get(e.targetBatchId).push(e)
      if (!outgoingMap.has(e.sourceBatchId)) outgoingMap.set(e.sourceBatchId, [])
      outgoingMap.get(e.sourceBatchId).push(e)
    })

    const currentNode = nodes.find((n) => String(n.batchId) === String(batchId))
    const parentCount = (incomingMap.get(Number(batchId)) ?? []).length
    const childCount = (outgoingMap.get(Number(batchId)) ?? []).length
    const splitCount = edges.filter((e) => e.relationType === 'SPLIT').length
    const mergeCount = edges.filter((e) => e.relationType === 'MERGE').length

    const rows = nodes.map((n) => {
      const inc = incomingMap.get(n.batchId) ?? []
      const out = outgoingMap.get(n.batchId) ?? []
      const isCurrent = String(n.batchId) === String(batchId)
      const relTypes = [...new Set([...inc.map((e) => e.relationType), ...out.map((e) => e.relationType)])]
      let roleLabel = 'Lô liên quan'
      let roleColor = 'default'
      if (isCurrent) {
        roleLabel = 'Lô hiện tại'
        roleColor = 'green'
      } else if (inc.length === 0 && out.length > 0) {
        roleLabel = 'Lô gốc'
        roleColor = 'blue'
      } else if (out.length === 0 && inc.length > 0) {
        roleLabel = 'Lô thành phẩm'
        roleColor = 'purple'
      }
      return { ...n, isCurrent, roleLabel, roleColor, relTypes }
    })

    return { currentNode, parentCount, childCount, splitCount, mergeCount, rows }
  }, [nodes, edges, batchId])

  if (query.isLoading) return <div className="text-center py-12"><Spin /></div>
  if (query.error) {
    return (
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <Link to={detailPath(batchId)}>
          <Button icon={<ArrowLeftOutlined />}>Quay lại chi tiết lô</Button>
        </Link>
        <Alert type="error" showIcon message={parseError(query.error).messages.join(' | ')} />
      </Space>
    )
  }

  const currentCode = summary.currentNode?.batchCode ?? `#${batchId}`
  const hasLineage = nodes.length > 1 || edges.length > 0

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Card size="small">
        <Space style={{ justifyContent: 'space-between', width: '100%' }} wrap>
          <Space direction="vertical" size={2}>
            <Space wrap size={6}>
              {isInternal ? (
                <>
                  <Link to="/batches">Lô hàng</Link>
                  <span>/</span>
                  <Link to={`/batches/${batchId}`}>{currentCode}</Link>
                  <span>/</span>
                  <strong>Phả hệ lô</strong>
                </>
              ) : (
                <>
                  <Link to={`/trace/${batchId}`}>{currentCode}</Link>
                  <span>/</span>
                  <strong>Phả hệ lô</strong>
                </>
              )}
            </Space>
            <Typography.Title level={4} style={{ margin: 0 }}>
              <BranchesOutlined style={{ color: '#15803d', marginRight: 8 }} />
              Phả hệ lô hàng {currentCode}
            </Typography.Title>
          </Space>

          <Space wrap size="small">
            <Link to={detailPath(batchId)}>
              <Button icon={<ArrowLeftOutlined />}>Quay lại chi tiết lô</Button>
            </Link>
            {isInternal && (
              <Link to={`/trace/${batchId}`} target="_blank">
                <Button icon={<QrcodeOutlined />}>Trang QR công khai</Button>
              </Link>
            )}
          </Space>
        </Space>
      </Card>

      <Row gutter={[12, 12]}>
        <Col xs={12} sm={6}>
          <Card size="small">
            <Statistic title="Tổng lô trong phả hệ" value={nodes.length} />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small">
            <Statistic title="Lô nguồn trực tiếp" value={summary.parentCount} valueStyle={{ color: '#2563eb' }} />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small">
            <Statistic title="Lô con trực tiếp" value={summary.childCount} valueStyle={{ color: '#15803d' }} />
          </Card>
        </Col>
        <Col xs={12} sm={6}>
          <Card size="small">
            <Statistic
              title="Liên kết tách / gộp"
              value={edges.length}
              suffix={
                edges.length > 0 ? (
                  <span className="text-xs text-gray-500">
                    ({summary.splitCount} tách · {summary.mergeCount} gộp)
                  </span>
                ) : undefined
              }
            />
          </Card>
        </Col>
      </Row>

      <Card
        size="small"
        title="Sơ đồ phả hệ"
        extra={
          <Space wrap size={6}>
            <Tag color="green">Lô hiện tại</Tag>
            <Tag color="red">Đang thu hồi</Tag>
            <Tag color="orange">Đã xử lý thu hồi</Tag>
            <Tag color="blue">Tách lô</Tag>
            <Tag color="purple">Gộp lô</Tag>
          </Space>
        }
      >
        {!hasLineage ? (
          <Empty
            className="py-8"
            description="Lô hàng này chưa có lịch sử tách hoặc gộp với lô khác"
          >
            <Link to={detailPath(batchId)}>
              <Button type="primary">Quay lại chi tiết lô</Button>
            </Link>
          </Empty>
        ) : (
          <>
            <Typography.Text type="secondary" style={{ display: 'block', marginBottom: 10, fontSize: 12 }}>
              Bấm vào bất kỳ lô nào trên sơ đồ để mở trang chi tiết của lô đó. Có thể kéo hoặc thu phóng bằng thanh điều khiển góc dưới bên trái.
            </Typography.Text>
            <LineageGraph
              nodes={nodes}
              edges={edges}
              currentBatchId={batchId}
              onNodeClick={(id) => navigate(detailPath(id))}
            />
          </>
        )}
      </Card>

      {hasLineage && (
        <Card size="small" title={`Danh sách các lô liên quan (${summary.rows.length})`}>
          <Table
            rowKey="batchId"
            size="small"
            dataSource={summary.rows}
            pagination={false}
            scroll={{ x: 560 }}
            columns={[
              {
                title: 'Mã lô',
                dataIndex: 'batchCode',
                render: (code, r) => (
                  <Link to={detailPath(r.batchId)} style={{ fontWeight: 600, fontFamily: 'monospace' }}>
                    {code}
                  </Link>
                ),
              },
              {
                title: 'Vai trò',
                dataIndex: 'roleLabel',
                width: 200,
                render: (label, r) => (
                  <Space size={4} wrap>
                    <Tag color={r.roleColor} style={{ marginInlineEnd: 0 }}>{label}</Tag>
                    {r.isRecalled && <Tag color="red" style={{ marginInlineEnd: 0 }}>Đang thu hồi</Tag>}
                    {!r.isRecalled && r.recallStatus === 'RESOLVED' && (
                      <Tag color="orange" style={{ marginInlineEnd: 0 }}>Đã xử lý thu hồi</Tag>
                    )}
                  </Space>
                ),
              },
              {
                title: 'Số lượng',
                dataIndex: 'quantity',
                width: 130,
                render: (q) => `${Number(q ?? 0).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} kg`,
              },
              {
                title: 'Quan hệ',
                dataIndex: 'relTypes',
                width: 160,
                render: (types) =>
                  types.length > 0 ? (
                    <Space size={4} wrap>
                      {types.map((t) => (
                        <Tag key={t} color={RELATION_TAG[t]?.color}>{RELATION_TAG[t]?.label ?? t}</Tag>
                      ))}
                    </Space>
                  ) : '—',
              },
              {
                title: 'Thao tác',
                width: 110,
                render: (_, r) =>
                  r.isCurrent ? (
                    <Tag color="green">Đang xem</Tag>
                  ) : (
                    <Link to={detailPath(r.batchId)}>
                      <Button size="small">Chi tiết</Button>
                    </Link>
                  ),
              },
            ]}
          />
        </Card>
      )}
    </Space>
  )
}
