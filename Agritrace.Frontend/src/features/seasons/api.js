import axiosClient from '../../services/axiosClient'

export const seasonsApi = {
  list: (params) => axiosClient.get('/seasons', { params }),
  getById: (id) => axiosClient.get(`/seasons/${id}`),
  create: (payload) => axiosClient.post('/seasons', payload),
  update: (id, payload) => axiosClient.put(`/seasons/${id}`, payload),
  changeStatus: (id, payload) => axiosClient.patch(`/seasons/${id}/status`, payload),
  allocation: (id) => axiosClient.get(`/seasons/${id}/allocation`),
  listLogs: (id, params) => axiosClient.get(`/seasons/${id}/logs`, { params }),
  addLog: (id, values) => {
    const fd = new FormData()
    Object.entries(values).forEach(([key, value]) => {
      if (value == null || value === '') return
      fd.append(key, value instanceof Blob ? value : String(value))
    })
    return axiosClient.post(`/seasons/${id}/logs`, fd, { headers: { 'Content-Type': 'multipart/form-data' } })
  },
  aiDiaryText: (text) => axiosClient.post('/seasons/ai-diary/text', { text }, { timeout: 60_000 }),
  aiDiaryVoice: (audioFile, filename = 'diary.webm') => {
    const fd = new FormData()
    fd.append('audio', audioFile, audioFile?.name || filename)
    return axiosClient.post('/seasons/ai-diary/voice', fd, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 90_000,
    })
  },
}
