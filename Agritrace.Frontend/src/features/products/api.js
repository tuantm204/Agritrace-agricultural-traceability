import axiosClient from '../../services/axiosClient'

export const productsApi = {
  list: (params) => axiosClient.get('/products', { params }),
  getById: (id) => axiosClient.get(`/products/${id}`),
  create: (payload) => axiosClient.post('/products', payload),
  update: (id, payload) => axiosClient.put(`/products/${id}`, payload),
  uploadImage: (id, file) => {
    const fd = new FormData()
    fd.append('file', file)
    return axiosClient.post(`/products/${id}/image`, fd, { headers: { 'Content-Type': 'multipart/form-data' } })
  },
  deleteImage: (id) => axiosClient.delete(`/products/${id}/image`),
}
