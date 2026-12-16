import axiosClient from '../../services/axiosClient'

export const organizationsApi = {
  list: (params) => axiosClient.get('/organizations', { params }),
  getById: (id) => axiosClient.get(`/organizations/${id}`),
  create: (payload) => axiosClient.post('/organizations', payload),
  update: (id, payload) => axiosClient.put(`/organizations/${id}`, payload),
  setStatus: (id, status) => axiosClient.patch(`/organizations/${id}/status`, { status }),
}
