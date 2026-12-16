import axiosClient from '../../services/axiosClient'

export const analyticsApi = {
  overview: () => axiosClient.get('/analytics/overview'),
  batchDistribution: () => axiosClient.get('/analytics/batch-distribution'),
  processingTime: () => axiosClient.get('/analytics/processing-time'),
  traceback: (batchId) => axiosClient.get(`/analytics/traceback/${batchId}`),
}

// Spec chưa mô tả response: chấp nhận mảng trực tiếp hoặc { items }.
export const toList = (data) => (Array.isArray(data) ? data : data?.items ?? [])
