import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BellOutlined } from '@ant-design/icons'
import { Badge, Button, Empty, List, Popover, Space, Spin, Typography } from 'antd'
import dayjs from 'dayjs'
import { useNavigate } from 'react-router-dom'
import { notificationsApi } from './api'

const POLL_MS = 30000

export default function NotificationBell() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)

  const unreadQuery = useQuery({
    queryKey: ['notifications', 'unread-count'],
    queryFn: notificationsApi.unreadCount,
    refetchInterval: POLL_MS,
  })
  const recentQuery = useQuery({
    queryKey: ['notifications', 'popover'],
    queryFn: () => notificationsApi.list({ page: 1, pageSize: 5 }),
    enabled: open,
  })

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['notifications'] })
    qc.invalidateQueries({ queryKey: ['farmer-dashboard', 'notifications'] })
  }
  const readMutation = useMutation({ mutationFn: notificationsApi.markRead, onSuccess: refresh })
  const readAllMutation = useMutation({ mutationFn: notificationsApi.markAllRead, onSuccess: refresh })

  const unreadCount = unreadQuery.data?.unreadCount ?? 0
  const items = recentQuery.data?.items ?? []

  const content = (
    <div style={{ width: 340 }}>
      <Space style={{ justifyContent: 'space-between', width: '100%', marginBottom: 8 }}>
        <Typography.Text strong>Thông báo mới nhất</Typography.Text>
        {unreadCount > 0 && (
          <Button size="small" type="link" loading={readAllMutation.isPending} onClick={() => readAllMutation.mutate()}>
            Đọc tất cả
          </Button>
        )}
      </Space>
      {recentQuery.isLoading ? (
        <div className="text-center py-6"><Spin size="small" /></div>
      ) : items.length === 0 ? (
        <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có thông báo nào" style={{ margin: '12px 0' }} />
      ) : (
        <List
          size="small"
          dataSource={items}
          renderItem={(n) => (
            <List.Item
              style={{
                background: n.isRead ? undefined : '#f6ffed',
                padding: '8px 10px',
                borderRadius: 6,
                marginBottom: 4,
                cursor: n.isRead ? 'default' : 'pointer',
              }}
              onClick={() => {
                if (!n.isRead) readMutation.mutate(n.notificationId)
              }}
            >
              <List.Item.Meta
                title={
                  <Space size={6}>
                    {!n.isRead && <Badge status="success" />}
                    <Typography.Text strong={!n.isRead} style={{ fontSize: 13 }}>{n.title}</Typography.Text>
                  </Space>
                }
                description={
                  <div>
                    <Typography.Paragraph ellipsis={{ rows: 2 }} style={{ fontSize: 12, marginBottom: 2 }}>
                      {n.message}
                    </Typography.Paragraph>
                    <Typography.Text type="secondary" style={{ fontSize: 11 }}>
                      {n.createdAt ? dayjs(n.createdAt).format('DD/MM/YYYY HH:mm') : ''}
                    </Typography.Text>
                  </div>
                }
              />
            </List.Item>
          )}
        />
      )}
      <div style={{ textAlign: 'center', borderTop: '1px solid #f0f0f0', paddingTop: 8, marginTop: 4 }}>
        <Button
          type="link"
          size="small"
          onClick={() => {
            setOpen(false)
            navigate('/notifications')
          }}
        >
          Xem tất cả thông báo
        </Button>
      </div>
    </div>
  )

  return (
    <Popover content={content} trigger="click" placement="bottomRight" open={open} onOpenChange={setOpen}>
      <Badge count={unreadCount} size="small" overflowCount={99} offset={[-2, 2]}>
        <Button
          type="text"
          shape="circle"
          icon={<BellOutlined style={{ fontSize: 17 }} />}
          aria-label="Thông báo"
        />
      </Badge>
    </Popover>
  )
}
