import dayjs from 'dayjs'
import axiosClient from '../../services/axiosClient'

export function formatInspectionCode(id, createdAt) {
  if (id == null || id === '') return '—'
  const seq = String(id).padStart(4, '0')
  const datePart = createdAt ? dayjs(createdAt).format('YYYYMMDD') : null
  return datePart ? `KD-${datePart}-${seq}` : `KD-${seq}`
}

const normalizeVn = (s) =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, 'd')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()

export function checkProductMismatch(expectedProductName, fruitCounts) {
  const expectedNorm = normalizeVn(expectedProductName)
  if (!expectedNorm || !fruitCounts) return { mismatched: false }
  const detected = Object.keys(fruitCounts).filter((name) => {
    const n = normalizeVn(name)
    return n && n !== 'khong ro'
  })
  if (detected.length === 0) return { mismatched: false }
  const matched = detected.some((name) => {
    const detNorm = normalizeVn(name)
    return expectedNorm.includes(detNorm) || detNorm.includes(expectedNorm)
  })
  if (matched) return { mismatched: false }
  return {
    mismatched: true,
    expectedName: expectedProductName,
    detectedNames: detected,
    message: `Ảnh không khớp sản phẩm của lô! Lô hàng là "${expectedProductName}", nhưng AI nhận diện trong ảnh là ${detected.join(', ')}. Vui lòng chụp hoặc tải đúng ảnh sản phẩm "${expectedProductName}".`,
  }
}

export const inspectionsApi = {
  search: (params) => axiosClient.get('/inspections', { params }),
  pending: (params) => axiosClient.get('/inspections/pending', { params }),
  list: (batchId) => axiosClient.get(`/batches/${batchId}/inspections`),
  create: (batchId, payload) => axiosClient.post(`/batches/${batchId}/inspections`, payload),
  getById: (id) => axiosClient.get(`/inspections/${id}`),
  analyzeAiQc: (file) => {
    const form = new FormData()
    form.append('image', file)
    return axiosClient.post('/inspections/ai-qc', form, {
      headers: { 'Content-Type': 'multipart/form-data' },
      timeout: 90_000,
    })
  },
}

export const certificatesApi = {
  search: (params) => axiosClient.get('/certificates', { params }),
  list: (batchId) => axiosClient.get(`/batches/${batchId}/certificates`),
  create: (batchId, payload) => axiosClient.post(`/batches/${batchId}/certificates`, payload),
  revoke: (id) => axiosClient.patch(`/certificates/${id}/revoke`),
  update: (id, payload) => axiosClient.patch(`/certificates/${id}`, payload),
  uploadFile: (file) => {
    const form = new FormData()
    form.append('file', file)
    return axiosClient.post('/certificates/files', form, { headers: { 'Content-Type': 'multipart/form-data' } })
  },
}
