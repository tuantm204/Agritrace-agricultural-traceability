import { describe, expect, it } from 'vitest'
import { normalizeResponse } from './normalizeResponse'

describe('normalizeResponse', () => {
  it('đọc envelope hiện tại của BE (isSuccess/result/errorMessages)', () => {
    const r = normalizeResponse({ statusCode: 200, isSuccess: true, errorMessages: [], result: { id: 1 } })
    expect(r.isSuccess).toBe(true)
    expect(r.data).toEqual({ id: 1 })
    expect(r.errors).toEqual([])
    expect(r.statusCode).toBe(200)
  })

  it('đọc envelope spec v2.0 (success/data/errors)', () => {
    const r = normalizeResponse({ success: true, data: { items: [] }, message: 'ok', errors: null })
    expect(r.isSuccess).toBe(true)
    expect(r.data).toEqual({ items: [] })
    expect(r.message).toBe('ok')
    expect(r.errors).toEqual([])
  })

  it('trả isSuccess=false và danh sách lỗi', () => {
    const r = normalizeResponse({ isSuccess: false, errorMessages: ['Lỗi A', 'Lỗi B'], result: null })
    expect(r.isSuccess).toBe(false)
    expect(r.errors).toEqual(['Lỗi A', 'Lỗi B'])
    expect(r.data).toBeNull()
  })

  it('làm phẳng errors dạng object', () => {
    const r = normalizeResponse({ success: false, errors: { name: ['Bắt buộc'], email: ['Sai định dạng'] } })
    expect(r.errors).toEqual(['Bắt buộc', 'Sai định dạng'])
  })

  it('body không có envelope được coi là dữ liệu thô', () => {
    const r = normalizeResponse({ items: [1, 2] })
    expect(r.isSuccess).toBe(true)
    expect(r.data).toEqual({ items: [1, 2] })
  })

  it('xử lý mảng và null', () => {
    expect(normalizeResponse([1, 2]).data).toEqual([1, 2])
    expect(normalizeResponse(null).data).toBeNull()
  })
})
