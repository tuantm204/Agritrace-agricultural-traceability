import axiosClient from '../../services/axiosClient'

export const recallsApi = {
  list: () => axiosClient.get('/recalls'),
  create: (payload) => axiosClient.post('/recalls', payload),
  resolve: (id) => axiosClient.patch(`/recalls/${id}/resolve`),
}
