import axiosClient from '../../services/axiosClient'

export const publicTraceApi = {
  getTrace: (batchId) => axiosClient.get(`/public/trace/${batchId}`),
  getLineage: (batchId) => axiosClient.get(`/public/trace/${batchId}/lineage`),
}

// Lấy batchId từ nội dung QR: URL dạng .../trace/123 hoặc chỉ là số.
export function extractBatchId(text) {
  if (!text) return null
  const trimmed = String(text).trim()
  if (/^\d+$/.test(trimmed)) return trimmed
  const m = trimmed.match(/\/trace\/(\d+)/)
  return m ? m[1] : null
}
