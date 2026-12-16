import axiosClient from '../../services/axiosClient'

export const authApi = {
  login: (payload) => axiosClient.post('/auth/login', payload),
  logout: (refreshToken) => axiosClient.post('/auth/logout', { refreshToken }),
  me: () => axiosClient.get('/auth/me'),
  'changePassword': (payload) => axiosClient.put('/auth/change-password', payload),
}
