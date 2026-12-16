import axiosClient from '../../services/axiosClient'

export const eventsApi = {
  list: (batchId, params) => axiosClient.get(`/batches/${batchId}/events`, { params }),
  create: (batchId, payload) => axiosClient.post(`/batches/${batchId}/events`, payload),
  verifyIntegrity: (batchId) => axiosClient.get(`/batches/${batchId}/events/verify-integrity`),
}
