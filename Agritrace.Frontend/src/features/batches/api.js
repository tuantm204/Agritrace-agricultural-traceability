import axiosClient from '../../services/axiosClient'

export const batchesApi = {
  list: (params) => axiosClient.get('/batches', { params }),
  getById: (id) => axiosClient.get(`/batches/${id}`),
  create: (payload) => axiosClient.post('/batches', payload),
  split: (id, payload) => axiosClient.post(`/batches/${id}/split`, payload),
  merge: (payload) => axiosClient.post('/batches/merge', payload),
  incomingTransfers: (params) => axiosClient.get('/batches/incoming-transfers', { params }),
  rejectedTransfers: (params) => axiosClient.get('/batches/rejected-transfers', { params }),
  transferTargets: (id) => axiosClient.get(`/batches/${id}/transfer-targets`),
  transfer: (id, payload) => axiosClient.post(`/batches/${id}/transfer`, payload),
  acceptTransfer: (id, payload = {}) => axiosClient.post(`/batches/${id}/transfer/accept`, payload),
  rejectTransfer: (id, payload) => axiosClient.post(`/batches/${id}/transfer/reject`, payload),
  requestReinspection: (id, payload) => axiosClient.post(`/batches/${id}/inspections/request-reinspection`, payload),
  cancel: (id, payload) => axiosClient.post(`/batches/${id}/cancel`, payload),
  downloadQr: (id) => axiosClient.get(`/batches/${id}/qr-code`, { responseType: 'blob' }),
  uploadImage: (id, { file, caption, displayOrder, eventId }) => {
    const fd = new FormData()
    fd.append('file', file)
    if (caption) fd.append('caption', caption)
    if (displayOrder != null) fd.append('displayOrder', String(displayOrder))
    if (eventId != null) fd.append('eventId', String(eventId))
    return axiosClient.post(`/batches/${id}/images`, fd, { headers: { 'Content-Type': 'multipart/form-data' } })
  },
}

export function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}
