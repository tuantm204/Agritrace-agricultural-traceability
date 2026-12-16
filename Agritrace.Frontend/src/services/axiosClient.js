import axios from 'axios'
import { API_BASE_URL } from '../config/env'
import { normalizeResponse } from '../utils/normalizeResponse'
import { tokenStorage } from './tokenStorage'

const PUBLIC_PATTERNS = [/^\/public\//, /^\/auth\/login/, /^\/auth\/refresh-token/]
const isPublic = (url = '') => PUBLIC_PATTERNS.some((p) => p.test(url))

const axiosClient = axios.create({
  baseURL: API_BASE_URL,
  headers: { 'Content-Type': 'application/json' },
})

// Callback do app đăng ký (tránh import vòng với store).
let onAuthFailure = () => {}
export const setAuthFailureHandler = (fn) => {
  onAuthFailure = fn
}

axiosClient.interceptors.request.use((config) => {
  const token = tokenStorage.getAccessToken()
  if (token && !isPublic(config.url)) {
    config.headers.Authorization = `Bearer ${token}`
  }
  return config
})

const makeError = (status, errors, fallbackMessage, data) =>
  Object.assign(new Error(errors?.[0] || fallbackMessage || 'Request failed'), {
    status,
    errors: errors ?? [],
    data,
  })

let isRefreshing = false
let failedQueue = []
const flushQueue = (error, token) => {
  failedQueue.forEach((p) => (error ? p.reject(error) : p.resolve(token)))
  failedQueue = []
}

axiosClient.interceptors.response.use(
  (response) => {
    if (response.config.responseType === 'blob') return response.data
    const normalized = normalizeResponse(response.data)
    if (!normalized.isSuccess) {
      return Promise.reject(
        makeError(normalized.statusCode ?? response.status, normalized.errors, normalized.message, normalized.data),
      )
    }
    return normalized.data
  },
  async (error) => {
    const original = error.config
    const status = error.response?.status ?? 0

    if (status === 401 && original && !original._retry && !isPublic(original.url)) {
      const refreshToken = tokenStorage.getRefreshToken()
      if (!refreshToken) {
        tokenStorage.clear()
        onAuthFailure()
        return Promise.reject(makeError(401, [], 'Phiên đăng nhập đã hết hạn.'))
      }

      if (isRefreshing) {
        return new Promise((resolve, reject) => failedQueue.push({ resolve, reject })).then((token) => {
          original.headers.Authorization = `Bearer ${token}`
          return axiosClient(original)
        })
      }

      original._retry = true
      isRefreshing = true
      try {
        const res = await axios.post(`${API_BASE_URL}/auth/refresh-token`, { refreshToken })
        const data = normalizeResponse(res.data).data
        // BE dùng Token Rotation: refreshToken cũ bị revoke, phải lưu cặp mới.
        tokenStorage.setTokens(data)
        flushQueue(null, data.accessToken)
        original.headers.Authorization = `Bearer ${data.accessToken}`
        return axiosClient(original)
      } catch (refreshError) {
        flushQueue(refreshError, null)
        tokenStorage.clear()
        onAuthFailure()
        return Promise.reject(makeError(401, [], 'Phiên đăng nhập đã hết hạn.'))
      } finally {
        isRefreshing = false
      }
    }

    const body = error.response?.data
    const normalized = body && typeof body === 'object' ? normalizeResponse(body) : null
    const errors = normalized?.errors?.length ? normalized.errors : body?.errors ? Object.values(body.errors).flat() : []
    return Promise.reject(makeError(status, errors, error.message, normalized?.data))
  },
)

export default axiosClient
