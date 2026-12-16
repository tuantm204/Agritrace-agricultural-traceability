export const QUALITY_GRADES = [
  { value: 'GRADE_1', label: 'Loại 1', color: 'blue' },
  { value: 'GRADE_2', label: 'Loại 2', color: 'default' },
  { value: 'EXPORT', label: 'Xuất khẩu', color: 'purple' },
]

export const EXPIRY_SOON_DAYS = 7

export const gradeInfo = (grade) => QUALITY_GRADES.find((g) => g.value === grade) ?? null

const GRADE_RANK = { EXPORT: 3, GRADE_1: 2, GRADE_2: 1 }

// Gộp nhiều lô: hạ về hạng thấp nhất (EXPORT > GRADE_1 > GRADE_2). Nếu có lô chưa phân hạng -> null.
export function resolveMergedGrade(grades) {
  if (!grades || grades.length === 0) return { mergedGrade: null, isMixed: false }
  const normalized = grades.map((g) => (GRADE_RANK[g] ? g : null))
  const unique = [...new Set(normalized)]
  const isMixed = unique.length > 1
  if (normalized.some((g) => g === null)) return { mergedGrade: null, isMixed }
  const lowest = normalized.reduce((acc, g) => (GRADE_RANK[g] < GRADE_RANK[acc] ? g : acc), normalized[0])
  return { mergedGrade: lowest, isMixed }
}

// Chỉ lấy phần ngày để tránh lệch múi giờ.
export const toDateOnly = (value) => (value ? String(value).slice(0, 10) : null)

export const fmtDateOnly = (value) => {
  const d = toDateOnly(value)
  if (!d) return '—'
  const [y, m, day] = d.split('-')
  return `${day}/${m}/${y}`
}

const localToday = (now) =>
  `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`

export function expiryStatus(expiryDate, now = new Date()) {
  const d = toDateOnly(expiryDate)
  if (!d) return { key: 'NONE', color: 'default', label: 'Chưa đặt HSD', daysLeft: null }
  const daysLeft = Math.round((Date.parse(`${d}T00:00:00Z`) - Date.parse(`${localToday(now)}T00:00:00Z`)) / 86400000)
  if (daysLeft < 0) return { key: 'EXPIRED', color: 'red', label: 'Hết hạn', daysLeft }
  if (daysLeft <= EXPIRY_SOON_DAYS)
    return { key: 'SOON', color: 'orange', label: daysLeft === 0 ? 'Hết hạn hôm nay' : `Còn ${daysLeft} ngày`, daysLeft }
  return { key: 'VALID', color: 'green', label: 'Còn hạn', daysLeft }
}
