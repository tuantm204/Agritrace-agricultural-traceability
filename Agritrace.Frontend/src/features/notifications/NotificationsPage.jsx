import { useMemo, useState } from 'react'
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Alert, Badge, Button, Card, Empty, Input, List, Segmented, Space, Tag, Typography } from 'antd'
import dayjs from 'dayjs'
import { notificationsApi } from './api'
import { parseError } from '../../utils/errorHandler'

const fmtDateTime = (d) => (d ? dayjs(d).format('DD/MM/YYYY HH:mm') : '—')

function relativeTime(d) {
  if (!d) return ''
  const diffMin = dayjs().diff(dayjs(d), 'minute')
  if (diffMin < 1) return 'Vừa xong'
  if (diffMin < 60) return `${diffMin} phút trước`
  const diffHour = Math.floor(diffMin / 60)
  if (diffHour < 24) return `${diffHour} giờ trước`
  const diffDay = Math.floor(diffHour / 24)
  if (diffDay < 7) return `${diffDay} ngày trước`
  return ''
}

function classifyNotification(n) {
  const text = `${n.title ?? ''} ${n.message ?? ''}`.toLowerCase()
  if (text.includes('thu hồi') || text.includes('recall')) return { label: 'Thu hồi', color: 'red', urgent: true }
  if (text.includes('kiểm định') || text.includes('inspect')) return { label: 'Kiểm định', color: 'purple', urgent: false }
  if (text.includes('chứng nhận') || text.includes('certificate')) return { label: 'Chứng nhận', color: 'blue', urgent: false }
  return { label: 'Hệ thống', color: 'default', urgent: false }
}

export default function NotificationsPage() {
  const qc = useQueryClient()
  const [paging, setPaging] = useState({ page: 1, pageSize: 20 })
  const [filterMode, setFilterMode] = useState('ALL')
  const [search, setSearch] = useState('')

  const query = useQuery({
    queryKey: ['notifications', 'list', paging],
    queryFn: () => notificationsApi.list(paging),
    placeholderData: keepPreviousData,
  })
  const unreadQuery = useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: notificationsApi.unreadCount,
  })

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['notifications'] })
    qc.invalidateQueries({ queryKey: ['farmer-dashboard', 'notifications'] })
  }

  const readMutation = useMutation({ mutationFn: notificationsApi.markRead, onSuccess: refresh })
  const readAllMutation = useMutation({ mutationFn: notificationsApi.markAllRead, onSuccess: refresh })
  const error = query.error || readMutation.error || readAllMutation.error

  const items = useMemo(() => query.data?.items ?? [], [query.data])
  const totalCount = query.data?.totalCount ?? items.length
  const unreadCount = unreadQuery.data?.unreadCount ?? items.filter((n) => !n.isRead).length

  const filtered = useMemo(() => {
    const kw = search.trim().toLowerCase()
    return items.filter((n) => {
      if (filterMode === 'UNREAD' && n.isRead) return false
      if (filterMode === 'READ' && !n.isRead) return false
      if (kw) {
        const text = `${n.title ?? ''} ${n.message ?? ''}`.toLowerCase()
        if (!text.includes(kw)) return false
      }
      return true
    })
  }, [items, filterMode, search])

  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Space style={{ justifyContent: 'space-between', width: '100%' }} wrap>
        <Space size="small">
          <Typography.Title level={4} style={{ margin: 0 }}>Thông báo</Typography.Title>
          {unreadCount > 0 && <Badge count={unreadCount} />}
        </Space>
        <Space wrap size="small">
          <Button onClick={refresh} loading={query.isFetching}>Làm mới</Button>
          <Button
            type="primary"
            ghost
            disabled={unreadCount === 0}
            loading={readAllMutation.isPending}
            onClick={() => readAllMutation.mutate()}
          >
            Đánh dấu tất cả đã đọc
          </Button>
        </Space>
      </Space>

      <Card size="small">
        <Space style={{ justifyContent: 'space-between', width: '100%' }} wrap>
          <Segmented
            value={filterMode}
            onChange={setFilterMode}
            options={[
              { value: 'ALL', label: `Tất cả (${totalCount})` },
              { value: 'UNREAD', label: `Chưa đọc (${unreadCount})` },
              { value: 'READ', label: 'Đã đọc' },
            ]}
          />
          <Input.Search
            allowClear
            placeholder="Tìm theo tiêu đề hoặc nội dung..."
            style={{ width: 280 }}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </Space>
      </Card>

      <Card size="small">
        {error && <Alert className="mb-3" type="error" showIcon message={parseError(error).messages.join(' | ')} />}
        <List
          loading={query.isFetching}
          dataSource={filtered}
          locale={{
            emptyText: (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={filterMode === 'UNREAD' ? 'Không có thông báo chưa đọc' : 'Chưa có thông báo nào'}
              />
            ),
          }}
          pagination={{
            current: paging.page,
            pageSize: paging.pageSize,
            total: filterMode === 'ALL' && !search.trim() ? totalCount : filtered.length,
            showSizeChanger: true,
            showTotal: (t) => `Tổng ${t} thông báo`,
            onChange: (page, pageSize) => setPaging({ page, pageSize }),
          }}
          renderItem={(n) => {
            const kind = classifyNotification(n)
            const rel = relativeTime(n.createdAt)
            const unreadBg = kind.urgent ? '#fff2f0' : '#f6ffed'
            return (
              <List.Item
                style={{
                  background: n.isRead ? undefined : unreadBg,
                  paddingInline: 16,
                  borderRadius: 6,
                  marginBottom: 4,
                }}
                actions={
                  n.isRead
                    ? []
                    : [
                        <Button
                          key="read"
                          size="small"
                          type="link"
                          loading={readMutation.isPending && readMutation.variables === n.notificationId}
                          onClick={() => readMutation.mutate(n.notificationId)}
                        >
                          Đánh dấu đã đọc
                        </Button>,
                      ]
                }
              >
                <List.Item.Meta
                  title={
                    <Space wrap size="small">
                      {!n.isRead && <Badge status={kind.urgent ? 'error' : 'success'} />}
                      <Tag color={kind.color} style={{ marginInlineEnd: 0 }}>{kind.label}</Tag>
                      <Typography.Text strong={!n.isRead}>{n.title}</Typography.Text>
                    </Space>
                  }
                  description={
                    <div>
                      <Typography.Paragraph style={{ marginBottom: 4, color: '#374151' }}>
                        {n.message}
                      </Typography.Paragraph>
                      <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                        {fmtDateTime(n.createdAt)}{rel ? ` · ${rel}` : ''}
                      </Typography.Text>
                    </div>
                  }
                />
              </List.Item>
            )
          }}
        />
      </Card>
    </Space>
  )
}
