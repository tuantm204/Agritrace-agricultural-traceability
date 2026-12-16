import { describe, expect, it } from 'vitest'
import { expiryStatus, fmtDateOnly, gradeInfo, resolveMergedGrade } from './qualityGrade'

const now = new Date(2026, 11, 10, 23, 30)

describe('expiryStatus', () => {
  it('không có HSD', () => expect(expiryStatus(null, now).key).toBe('NONE'))
  it('đã hết hạn', () => expect(expiryStatus('2026-12-09T00:00:00', now).key).toBe('EXPIRED'))
  it('hết hạn hôm nay', () => expect(expiryStatus('2026-12-10', now)).toMatchObject({ key: 'SOON', daysLeft: 0 }))
  it('sắp hết hạn', () => expect(expiryStatus('2026-12-17', now)).toMatchObject({ key: 'SOON', daysLeft: 7 }))
  it('còn hạn', () => expect(expiryStatus('2026-12-18', now).key).toBe('VALID'))
})

describe('format', () => {
  it('hiển thị ngày không lệch múi giờ', () => expect(fmtDateOnly('2027-01-15T00:00:00Z')).toBe('15/01/2027'))
  it('nhãn hạng', () => {
    expect(gradeInfo('EXPORT').label).toBe('Xuất khẩu')
    expect(gradeInfo('X')).toBeNull()
  })
})

describe('resolveMergedGrade', () => {
  it('cùng hạng giữ nguyên và không đánh dấu khác loại', () => {
    expect(resolveMergedGrade(['GRADE_1', 'GRADE_1'])).toEqual({ mergedGrade: 'GRADE_1', isMixed: false })
  })
  it('khác hạng hạ về hạng thấp nhất (EXPORT > GRADE_1 > GRADE_2)', () => {
    expect(resolveMergedGrade(['GRADE_1', 'GRADE_2'])).toEqual({ mergedGrade: 'GRADE_2', isMixed: true })
    expect(resolveMergedGrade(['EXPORT', 'GRADE_1'])).toEqual({ mergedGrade: 'GRADE_1', isMixed: true })
    expect(resolveMergedGrade(['EXPORT', 'GRADE_2'])).toEqual({ mergedGrade: 'GRADE_2', isMixed: true })
  })
  it('gộp với lô chưa phân hạng trả về null và đánh dấu khác loại', () => {
    expect(resolveMergedGrade(['GRADE_1', null])).toEqual({ mergedGrade: null, isMixed: true })
    expect(resolveMergedGrade([null, null])).toEqual({ mergedGrade: null, isMixed: false })
  })
})
