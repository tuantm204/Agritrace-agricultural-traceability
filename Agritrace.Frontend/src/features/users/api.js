import axiosClient from '../../services/axiosClient'

export const usersApi = {
  list: (params) => axiosClient.get('/users', { params }),
  getById: (id) => axiosClient.get(`/users/${id}`),
  create: (payload) => axiosClient.post('/users', payload),
  update: (id, payload) => axiosClient.put(`/users/${id}`, payload),
  setActive: (id, isActive) => axiosClient.patch(`/users/${id}/status`, { isActive }),
  uploadAvatar: (id, file) => {
    const fd = new FormData()
    fd.append('file', file)
    return axiosClient.post(`/users/${id}/avatar`, fd, { headers: { 'Content-Type': 'multipart/form-data' } })
  },
  deleteAvatar: (id) => axiosClient.delete(`/users/${id}/avatar`),
}
