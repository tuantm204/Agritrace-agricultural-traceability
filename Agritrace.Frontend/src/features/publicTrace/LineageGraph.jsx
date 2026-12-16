import { useMemo } from 'react'
import { Background, BaseEdge, Controls, EdgeLabelRenderer, MarkerType, ReactFlow } from '@xyflow/react'
import '@xyflow/react/dist/style.css'

const NODE_WIDTH = 240
const X_GAP = 290
const Y_GAP = 230
const JUNCTION_WIDTH = 76
const JUNCTION_OFFSET_Y = 74

const RELATION_META = {
  SPLIT: { label: 'Tách lô', color: '#2563eb' },
  MERGE: { label: 'Gộp lô', color: '#7c3aed' },
}

// Đường vuông góc bo góc nhẹ, hỗ trợ đi vòng ngoài khi nhảy vượt tầng để không cắt ngang node ở giữa.
function buildOrthogonalPath(sx, sy, tx, ty, midY, detourX, r = 10) {
  if (detourX != null) {
    const r1 = Math.min(r, Math.abs(detourX - sx) / 2, 14)
    const r2 = Math.min(r, Math.abs(tx - detourX) / 2, 14)
    const d1 = detourX >= sx ? 1 : -1
    const d2 = tx >= detourX ? 1 : -1
    const topY = sy + 24
    const botY = Math.max(topY + 24, midY)
    return [
      `M ${sx} ${sy}`,
      `L ${sx} ${topY - r1}`,
      `Q ${sx} ${topY} ${sx + d1 * r1} ${topY}`,
      `L ${detourX - d1 * r1} ${topY}`,
      `Q ${detourX} ${topY} ${detourX} ${topY + r1}`,
      `L ${detourX} ${botY - r2}`,
      `Q ${detourX} ${botY} ${detourX + d2 * r2} ${botY}`,
      `L ${tx - d2 * r2} ${botY}`,
      `Q ${tx} ${botY} ${tx} ${botY + r2}`,
      `L ${tx} ${ty}`,
    ].join(' ')
  }

  const dx = tx - sx
  if (Math.abs(dx) < 2) {
    return `M ${sx} ${sy} L ${tx} ${ty}`
  }
  const dir = dx > 0 ? 1 : -1
  const safeR = Math.min(r, Math.abs(dx) / 2, Math.max(4, Math.abs(midY - sy) - 2), Math.max(4, Math.abs(ty - midY) - 2))
  const vDir1 = midY >= sy ? 1 : -1
  const vDir2 = ty >= midY ? 1 : -1

  return [
    `M ${sx} ${sy}`,
    `L ${sx} ${midY - vDir1 * safeR}`,
    `Q ${sx} ${midY} ${sx + dir * safeR} ${midY}`,
    `L ${tx - dir * safeR} ${midY}`,
    `Q ${tx} ${midY} ${tx} ${midY + vDir2 * safeR}`,
    `L ${tx} ${ty}`,
  ].join(' ')
}

function SeparatedOrthogonalEdge({ id, sourceX, sourceY, targetX, targetY, style, markerEnd, data }) {
  const laneRatio = data?.laneRatio ?? 0.5
  const sx = sourceX + (data?.sourceOffset ?? 0)
  const tx = targetX + (data?.targetOffset ?? 0)
  const midY = sourceY + (targetY - sourceY) * laneRatio
  const edgePath = buildOrthogonalPath(sx, sourceY, tx, targetY, midY, data?.detourX ?? null, 10)
  const labelX = (sx + tx) / 2
  const labelY = midY
  const color = data?.color ?? '#64748b'

  return (
    <>
      <BaseEdge id={id} path={edgePath} style={style} markerEnd={markerEnd} />
      {data?.label && (
        <EdgeLabelRenderer>
          <div
            style={{
              position: 'absolute',
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              pointerEvents: 'none',
              background: '#ffffff',
              color,
              border: `1px solid ${color}55`,
              borderRadius: 6,
              padding: '1px 7px',
              fontSize: 11,
              fontWeight: 600,
              lineHeight: '16px',
              boxShadow: '0 1px 3px rgba(15, 23, 42, 0.08)',
              zIndex: 10,
              whiteSpace: 'nowrap',
            }}
          >
            {data.label}
          </div>
        </EdgeLabelRenderer>
      )}
    </>
  )
}

const EDGE_TYPES = { separated: SeparatedOrthogonalEdge }

// Xếp tầng theo đường đi DÀI NHẤT (longest-path DAG layering) để mọi mũi tên luôn đi từ trên xuống dưới.
function layoutLineage(nodes = [], edges = []) {
  const idSet = new Set(nodes.map((n) => n.batchId))
  const parentsOf = new Map(nodes.map((n) => [n.batchId, []]))
  const childrenOf = new Map(nodes.map((n) => [n.batchId, []]))
  const indeg = new Map(nodes.map((n) => [n.batchId, 0]))

  edges.forEach((e) => {
    if (!idSet.has(e.sourceBatchId) || !idSet.has(e.targetBatchId) || e.sourceBatchId === e.targetBatchId) return
    parentsOf.get(e.targetBatchId).push(e.sourceBatchId)
    childrenOf.get(e.sourceBatchId).push(e.targetBatchId)
    indeg.set(e.targetBatchId, (indeg.get(e.targetBatchId) ?? 0) + 1)
  })

  const level = new Map(nodes.map((n) => [n.batchId, 0]))
  const remIndeg = new Map(indeg)
  const queue = nodes.filter((n) => (remIndeg.get(n.batchId) ?? 0) === 0).map((n) => n.batchId)

  while (queue.length > 0) {
    const id = queue.shift()
    const curLv = level.get(id) ?? 0
    for (const childId of childrenOf.get(id) ?? []) {
      const nextLv = curLv + 1
      if (nextLv > (level.get(childId) ?? 0)) {
        level.set(childId, nextLv)
      }
      const nextIn = (remIndeg.get(childId) ?? 1) - 1
      remIndeg.set(childId, nextIn)
      if (nextIn === 0) queue.push(childId)
    }
  }

  const buckets = new Map()
  nodes.forEach((n) => {
    const lv = level.get(n.batchId) ?? 0
    if (!buckets.has(lv)) buckets.set(lv, [])
    buckets.get(lv).push(n)
  })

  const sortedLevels = [...buckets.keys()].sort((a, b) => a - b)
  const xPos = new Map()
  const positioned = []

  sortedLevels.forEach((lv) => {
    const group = buckets.get(lv)
    if (lv === 0) {
      group.sort((a, b) => {
        const aChildren = (childrenOf.get(a.batchId) ?? []).join(',')
        const bChildren = (childrenOf.get(b.batchId) ?? []).join(',')
        if (aChildren !== bChildren) return aChildren.localeCompare(bChildren)
        return a.batchId - b.batchId
      })
    } else {
      group.sort((a, b) => {
        const pa = parentsOf.get(a.batchId) ?? []
        const pb = parentsOf.get(b.batchId) ?? []
        const avgA = pa.length ? pa.reduce((s, p) => s + (xPos.get(p) ?? 0), 0) / pa.length : 0
        const avgB = pb.length ? pb.reduce((s, p) => s + (xPos.get(p) ?? 0), 0) / pb.length : 0
        if (avgA !== avgB) return avgA - avgB
        return a.batchId - b.batchId
      })
    }

    const offset = ((group.length - 1) * X_GAP) / 2
    group.forEach((n, idx) => {
      const x = idx * X_GAP - offset
      const y = lv * Y_GAP
      xPos.set(n.batchId, x)
      positioned.push({
        n,
        lv,
        x,
        y,
        isRoot: (parentsOf.get(n.batchId)?.length ?? 0) === 0,
      })
    })
  })

  return positioned
}

export default function LineageGraph({ nodes, edges, currentBatchId, metaMap, onNodeClick }) {
  const positioned = useMemo(() => layoutLineage(nodes, edges), [nodes, edges])

  const { flowNodes, flowEdges } = useMemo(() => {
    const posMap = new Map(positioned.map((p) => [p.n.batchId, p]))
    const recalledIds = new Set(
      nodes
        .filter((n) => Boolean(metaMap?.get(n.batchId)?.isRecalled ?? n.isRecalled))
        .map((n) => n.batchId),
    )
    const resolvedRecallIds = new Set(
      nodes
        .filter((n) => {
          if (recalledIds.has(n.batchId)) return false
          const st = metaMap?.get(n.batchId)?.recallStatus ?? n.recallStatus
          return st === 'RESOLVED'
        })
        .map((n) => n.batchId),
    )

    // 1. Tạo các node lô hàng chính
    const builtNodes = positioned.map(({ n, x, y, isRoot }) => {
      const meta = metaMap?.get(n.batchId)
      const isRecalled = recalledIds.has(n.batchId)
      const isResolvedRecall = resolvedRecallIds.has(n.batchId)
      const isCurrent = String(n.batchId) === String(currentBatchId)
      const isEmpty = Number(n.quantity ?? 0) <= 0
      const unit = meta?.productUnit || 'kg'
      const qtyText = `${Number(n.quantity ?? 0).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} ${unit}`
      const badgeText = isRecalled
        ? 'Đang thu hồi'
        : isResolvedRecall
          ? 'Đã xử lý thu hồi'
          : isCurrent
            ? 'Lô hiện tại'
            : isRoot
              ? 'Lô gốc'
              : isEmpty
                ? 'Đã xuất hết'
                : null
      const badgeStyle = isRecalled
        ? { background: '#fee2e2', color: '#b91c1c' }
        : isResolvedRecall
          ? { background: '#ffedd5', color: '#c2410c' }
          : isCurrent
            ? { background: '#15803d', color: '#fff' }
            : isRoot
              ? { background: '#dbeafe', color: '#1d4ed8' }
              : { background: '#f3f4f6', color: '#6b7280' }

      const inspPassed = meta?.latestInspectionResult === 'PASS'
      const inspFailed = meta?.latestInspectionResult === 'FAIL'

      return {
        id: String(n.batchId),
        position: { x, y },
        data: {
          batchId: n.batchId,
          label: (
            <div style={{ textAlign: 'left', lineHeight: 1.45 }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, marginBottom: 4 }}>
                <span style={{ fontWeight: 700, fontSize: 12, color: isCurrent ? '#14532d' : '#111827', fontFamily: 'monospace' }}>
                  {n.batchCode}
                </span>
                {badgeText && (
                  <span
                    style={{
                      ...badgeStyle,
                      fontSize: 10,
                      fontWeight: 600,
                      padding: '1px 7px',
                      borderRadius: 999,
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {badgeText}
                  </span>
                )}
              </div>
              <div style={{ fontSize: 12, color: isEmpty ? '#9ca3af' : '#374151', fontWeight: 500 }}>
                {meta?.productName ? `${meta.productName} · ` : 'Số lượng: '}{qtyText}
              </div>
              {meta?.currentOrganizationName && (
                <div style={{ fontSize: 11, color: '#6b7280', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                  {meta.currentOrganizationName}
                </div>
              )}
              {(inspPassed || inspFailed) && (
                <div style={{ marginTop: 6, display: 'flex', gap: 4, flexWrap: 'wrap' }}>
                  <span
                    style={{
                      fontSize: 10,
                      fontWeight: 600,
                      padding: '1px 6px',
                      borderRadius: 5,
                      background: inspPassed ? '#dcfce7' : '#fee2e2',
                      color: inspPassed ? '#15803d' : '#b91c1c',
                    }}
                  >
                    {inspPassed ? '✓ Đạt chuẩn' : '✕ Không đạt'}
                  </span>
                </div>
              )}
            </div>
          ),
        },
        style: {
          width: NODE_WIDTH,
          padding: '10px 13px',
          background: isRecalled ? '#fef2f2' : isResolvedRecall ? '#fffbeb' : isCurrent ? '#f0fdf4' : isEmpty ? '#fafafa' : '#ffffff',
          border: isRecalled
            ? '2px solid #dc2626'
            : isResolvedRecall
              ? '2px solid #d97706'
              : isCurrent
                ? '2px solid #15803d'
                : isRoot
                  ? '1.5px solid #93c5fd'
                  : '1px solid #d1d5db',
          borderRadius: 12,
          boxShadow: isCurrent ? '0 4px 14px rgba(21, 128, 61, 0.16)' : '0 2px 6px rgba(15, 23, 42, 0.06)',
          cursor: 'pointer',
        },
      }
    })

    // 2. Gom các cạnh Gộp lô (MERGE) có cùng lô đích (>= 2 lô nguồn) qua 1 nút hội tụ "Gộp lô"
    //    -> nhiều lô nguồn chụm vào nút "Gộp lô", sau đó CHỈ CÓ 1 ĐƯỜNG DUY NHẤT đi thẳng vào lô đích!
    const mergeByTarget = new Map()
    const regularEdges = []
    edges.forEach((e) => {
      if (e.relationType === 'MERGE') {
        if (!mergeByTarget.has(e.targetBatchId)) mergeByTarget.set(e.targetBatchId, [])
        mergeByTarget.get(e.targetBatchId).push(e)
      } else {
        regularEdges.push(e)
      }
    })

    const junctionPos = new Map()
    const rawLinks = []

    mergeByTarget.forEach((mEdges, targetId) => {
      if (mEdges.length < 2) {
        regularEdges.push(...mEdges)
        return
      }
      const targetPos = posMap.get(targetId)
      if (!targetPos) return

      const junctionId = `merge-${targetId}`
      const jx = targetPos.x + (NODE_WIDTH - JUNCTION_WIDTH) / 2
      const jy = targetPos.y - JUNCTION_OFFSET_Y
      const isRecalledMerge = recalledIds.has(targetId) && mEdges.some((e) => recalledIds.has(e.sourceBatchId))
      const isResolvedMerge = !isRecalledMerge && resolvedRecallIds.has(targetId) && mEdges.some((e) => resolvedRecallIds.has(e.sourceBatchId))
      const jColor = isRecalledMerge ? '#dc2626' : isResolvedMerge ? '#d97706' : RELATION_META.MERGE.color

      junctionPos.set(junctionId, { x: targetPos.x, lv: targetPos.lv })
      builtNodes.push({
        id: junctionId,
        position: { x: jx, y: jy },
        draggable: false,
        selectable: false,
        data: {
          isJunction: true,
          label: (
            <div style={{ fontSize: 11, fontWeight: 700, color: jColor, lineHeight: '16px', textAlign: 'center' }}>
              Gộp lô
            </div>
          ),
        },
        style: {
          width: JUNCTION_WIDTH,
          padding: '4px 10px',
          background: isRecalledMerge ? '#fef2f2' : isResolvedMerge ? '#fffbeb' : '#f5f3ff',
          border: `1.5px solid ${jColor}`,
          borderRadius: 999,
          boxShadow: '0 1px 4px rgba(15, 23, 42, 0.08)',
          cursor: 'default',
        },
      })

      // Các nhánh từ từng lô nguồn -> nút hội tụ Gộp lô
      mEdges.forEach((e) => {
        rawLinks.push({
          id: `${e.sourceBatchId}-${junctionId}`,
          sourceId: String(e.sourceBatchId),
          targetId: junctionId,
          srcBatchId: e.sourceBatchId,
          dstBatchId: targetId,
          relationType: 'MERGE',
          isMergeBranch: true,
          isRecalled: recalledIds.has(e.sourceBatchId) && recalledIds.has(targetId),
          isResolvedRecall: resolvedRecallIds.has(e.sourceBatchId) && resolvedRecallIds.has(targetId),
        })
      })

      // 1 đường duy nhất từ nút hội tụ Gộp lô -> lô đích
      rawLinks.push({
        id: `${junctionId}-${targetId}`,
        sourceId: junctionId,
        targetId: String(targetId),
        srcBatchId: targetId,
        dstBatchId: targetId,
        relationType: 'MERGE',
        isMergeTrunk: true,
        isRecalled: isRecalledMerge,
        isResolvedRecall: isResolvedMerge,
      })
    })

    regularEdges.forEach((e) => {
      rawLinks.push({
        id: `${e.sourceBatchId}-${e.targetBatchId}-${e.relationType}`,
        sourceId: String(e.sourceBatchId),
        targetId: String(e.targetBatchId),
        srcBatchId: e.sourceBatchId,
        dstBatchId: e.targetBatchId,
        relationType: e.relationType,
        isRecalled: recalledIds.has(e.sourceBatchId) && recalledIds.has(e.targetBatchId),
        isResolvedRecall: resolvedRecallIds.has(e.sourceBatchId) && resolvedRecallIds.has(e.targetBatchId),
      })
    })

    // Tính ranh giới X của từng tầng để định tuyến vòng ngoài cho các cạnh nhảy vượt tầng (> 1 tầng)
    const levelBounds = new Map()
    positioned.forEach((p) => {
      const cur = levelBounds.get(p.lv) ?? { minX: Infinity, maxX: -Infinity }
      cur.minX = Math.min(cur.minX, p.x)
      cur.maxX = Math.max(cur.maxX, p.x + NODE_WIDTH)
      levelBounds.set(p.lv, cur)
    })

    // Tách cổng ra cho từng node nguồn và chia làn ngang riêng giữa các tầng
    const outGroups = new Map()
    const bandGroups = new Map()
    rawLinks.forEach((lk, idx) => {
      if (lk.isMergeTrunk) return
      if (!outGroups.has(lk.sourceId)) outGroups.set(lk.sourceId, [])
      outGroups.get(lk.sourceId).push(idx)

      const srcLv = posMap.get(lk.srcBatchId)?.lv ?? 0
      const dstLv = posMap.get(lk.dstBatchId)?.lv ?? 1
      const bandKey = `${srcLv}-${dstLv}`
      if (!bandGroups.has(bandKey)) bandGroups.set(bandKey, [])
      bandGroups.get(bandKey).push(idx)
    })

    outGroups.forEach((idxs) =>
      idxs.sort((a, b) => (posMap.get(rawLinks[a].dstBatchId)?.x ?? 0) - (posMap.get(rawLinks[b].dstBatchId)?.x ?? 0)),
    )

    let rightDetourCount = 0
    let leftDetourCount = 0

    const builtEdges = rawLinks.map((lk, idx) => {
      const meta = RELATION_META[lk.relationType] ?? { label: lk.relationType, color: '#64748b' }
      const edgeColor = lk.isRecalled ? '#dc2626' : lk.isResolvedRecall ? '#d97706' : meta.color

      if (lk.isMergeTrunk) {
        return {
          id: lk.id,
          source: lk.sourceId,
          target: lk.targetId,
          type: 'separated',
          animated: lk.isRecalled,
          markerEnd: { type: MarkerType.ArrowClosed, color: edgeColor, width: 17, height: 17 },
          style: { stroke: edgeColor, strokeWidth: 2.5 },
          data: { color: edgeColor, laneRatio: 0.5, sourceOffset: 0, targetOffset: 0 },
        }
      }

      const outList = outGroups.get(lk.sourceId) ?? [idx]
      const outPos = outList.indexOf(idx)
      const sourceOffset = outList.length > 1 ? (outPos - (outList.length - 1) / 2) * 24 : 0

      const srcPos = posMap.get(lk.srcBatchId)
      const dstPos = posMap.get(lk.dstBatchId)
      const srcLv = srcPos?.lv ?? 0
      const dstLv = dstPos?.lv ?? 1
      const bandList = bandGroups.get(`${srcLv}-${dstLv}`) ?? [idx]
      const bandPos = bandList.indexOf(idx)
      const laneRatio = bandList.length === 1 ? 0.5 : 0.28 + (bandPos / (bandList.length - 1)) * 0.44

      // Nếu dây nhảy qua >= 2 tầng (VD: tầng 0 xuống tầng 2), cho đi vòng hành lang ngoài để không cắt ngang node tầng giữa
      let detourX = null
      if (dstLv - srcLv > 1 && srcPos && dstPos) {
        let minMid = Infinity
        let maxMid = -Infinity
        for (let lv = srcLv + 1; lv < dstLv; lv += 1) {
          const b = levelBounds.get(lv)
          if (b) {
            minMid = Math.min(minMid, b.minX)
            maxMid = Math.max(maxMid, b.maxX)
          }
        }
        if (minMid !== Infinity && maxMid !== -Infinity) {
          const srcCenter = srcPos.x + NODE_WIDTH / 2
          const midCenter = (minMid + maxMid) / 2
          if (srcCenter >= midCenter) {
            detourX = maxMid + 36 + rightDetourCount * 22
            rightDetourCount += 1
          } else {
            detourX = minMid - 36 - leftDetourCount * 22
            leftDetourCount += 1
          }
        }
      }

      return {
        id: lk.id,
        source: lk.sourceId,
        target: lk.targetId,
        type: 'separated',
        animated: lk.relationType === 'SPLIT' || lk.isRecalled,
        markerEnd: lk.isMergeBranch ? undefined : { type: MarkerType.ArrowClosed, color: edgeColor, width: 16, height: 16 },
        style: { stroke: edgeColor, strokeWidth: lk.isRecalled ? 2.5 : 2 },
        data: {
          label: lk.isMergeBranch ? null : meta.label,
          color: edgeColor,
          sourceOffset,
          targetOffset: 0,
          laneRatio: detourX != null ? 0.92 : laneRatio,
          detourX,
        },
      }
    })

    return { flowNodes: builtNodes, flowEdges: builtEdges }
  }, [nodes, edges, positioned, currentBatchId, metaMap])

  return (
    <div style={{ height: 560, background: '#f8fafc', borderRadius: 10, border: '1px solid #e5e7eb', overflow: 'hidden' }}>
      <ReactFlow
        nodes={flowNodes}
        edges={flowEdges}
        edgeTypes={EDGE_TYPES}
        fitView
        fitViewOptions={{ padding: 0.22 }}
        nodesDraggable
        nodesConnectable={false}
        onNodeClick={(_, node) => {
          if (!node.data?.isJunction) onNodeClick?.(node.id)
        }}
      >
        <Background color="#cbd5e1" gap={18} size={1} />
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  )
}
