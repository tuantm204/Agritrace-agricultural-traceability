import axiosClient from '../../services/axiosClient'

export const notificationsApi = {
  list: (params) => axiosClient.get('/notifications', { params }),
  unreadCount: () => axiosClient.get('/notifications/unread-count'),
  markRead: (id) => axiosClient.patch(`/notifications/${id}/read`),
  markAllRead: () => axiosClient.patch('/notifications/read-all'),
}
