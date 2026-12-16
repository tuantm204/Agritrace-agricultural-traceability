import { describe, expect, it } from 'vitest'
import { validateMerge, validateSplit } from './splitMerge'

describe('validateSplit', () => {
  it('hợp lệ khi tổng nhỏ hơn hoặc bằng lô cha', () => {
    expect(validateSplit(500, [100, 150])).toBeNull()
    expect(validateSplit(500, [250, 250])).toBeNull()
  })
  it('báo lỗi khi không có lô con', () => {
    expect(validateSplit(500, [])).toMatch(/ít nhất/)
  })
  it('báo lỗi khi có số lượng <= 0 hoặc không phải số', () => {
    expect(validateSplit(500, [100, 0])).toMatch(/lớn hơn 0/)
    expect(validateSplit(500, [-5])).toMatch(/lớn hơn 0/)
    expect(validateSplit(500, ['abc'])).toMatch(/lớn hơn 0/)
  })
  it('báo lỗi khi tổng vượt lô cha', () => {
    expect(validateSplit(500, [300, 201])).toMatch(/vượt quá/)
  })
})

describe('validateMerge', () => {
  const batchMap = {
    1: { batchCode: 'B1', productId: 10, quantity: 100 },
    2: { batchCode: 'B2', productId: 10, quantity: 50 },
    3: { batchCode: 'B3', productId: 20, quantity: 80 },
  }
  it('hợp lệ khi cùng sản phẩm và số lượng đủ', () => {
    expect(validateMerge([{ batchId: 1, quantity: 40 }, { batchId: 2, quantity: 50 }], batchMap)).toBeNull()
  })
  it('cần ít nhất 2 lô', () => {
    expect(validateMerge([{ batchId: 1, quantity: 10 }], batchMap)).toMatch(/ít nhất 2/)
  })
  it('không cho trùng lô nguồn', () => {
    expect(validateMerge([{ batchId: 1, quantity: 10 }, { batchId: 1, quantity: 10 }], batchMap)).toMatch(/trùng/)
  })
  it('báo lỗi khi khác sản phẩm', () => {
    expect(validateMerge([{ batchId: 1, quantity: 10 }, { batchId: 3, quantity: 10 }], batchMap)).toMatch(/cùng loại/)
  })
  it('báo lỗi khi số lượng <= 0 hoặc vượt lượng hiện có', () => {
    expect(validateMerge([{ batchId: 1, quantity: 0 }, { batchId: 2, quantity: 10 }], batchMap)).toMatch(/lớn hơn 0/)
    expect(validateMerge([{ batchId: 1, quantity: 10 }, { batchId: 2, quantity: 51 }], batchMap)).toMatch(/vượt quá/)
  })
})
