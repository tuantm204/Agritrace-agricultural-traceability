import dayjs from 'dayjs'

export const SEASON_STATUS = {
  PLANNED: { label: 'Lên kế hoạch', color: 'default' },
  GROWING: { label: 'Đang canh tác', color: 'green' },
  HARVESTED: { label: 'Đã thu hoạch', color: 'gold' },
  CLOSED: { label: 'Đã đóng', color: 'blue' },
  CANCELLED: { label: 'Đã hủy', color: 'red' },
}

// Khớp CropSeason.ChangeStatus ở BE.
export const NEXT_STATUSES = {
  PLANNED: ['GROWING', 'CANCELLED'],
  GROWING: ['HARVESTED', 'CANCELLED'],
  HARVESTED: ['CLOSED'],
  CLOSED: [],
  CANCELLED: [],
}

export const EDITABLE_STATUSES = ['PLANNED', 'GROWING']
export const OPEN_STATUSES = ['PLANNED', 'GROWING', 'HARVESTED']
export const LOGGABLE_STATUSES = ['GROWING', 'HARVESTED']

export const ACTIVITY_TYPES = {
  LAND_PREP: { label: 'Làm đất', color: 'default' },
  SOWING: { label: 'Gieo trồng', color: 'green' },
  WATERING: { label: 'Tưới nước', color: 'blue' },
  FERTILIZING: { label: 'Bón phân', color: 'orange' },
  PEST_CONTROL: { label: 'Phun thuốc BVTV', color: 'red' },
  WEEDING: { label: 'Làm cỏ', color: 'cyan' },
  HARVESTING: { label: 'Thu hoạch', color: 'gold' },
  OTHER: { label: 'Khác', color: 'gray' },
}

export const MATERIAL_ACTIVITIES = ['FERTILIZING', 'PEST_CONTROL']

export const statusLabel = (s) => SEASON_STATUS[s]?.label ?? s
export const activityLabel = (a) => ACTIVITY_TYPES[a]?.label ?? a

export const toDateStr = (d) => (d ? dayjs(d).format('YYYY-MM-DD') : undefined)
export const fmtDate = (d) => (d ? dayjs(d).format('DD/MM/YYYY') : '—')
export const blank = (s) => (typeof s === 'string' ? s.trim() || undefined : s ?? undefined)

export const statusOptions = Object.entries(SEASON_STATUS).map(([value, v]) => ({ value, label: v.label }))
export const activityOptions = Object.entries(ACTIVITY_TYPES).map(([value, v]) => ({ value, label: v.label }))
