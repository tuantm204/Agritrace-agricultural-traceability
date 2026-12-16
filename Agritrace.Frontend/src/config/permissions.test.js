import { describe, expect, it } from 'vitest'
import { allowedEventTypes, can, canCreateBatch, canManageProducts, canViewSeasons } from './permissions'

describe('can', () => {
  it('cho phép đúng role', () => {
    expect(can('ADMIN', 'organizations.manage')).toBe(true)
    expect(can('ORGADMIN', 'organizations.manage')).toBe(false)
    expect(can('INSPECTOR', 'inspections.create')).toBe(true)
    expect(can('ADMIN', 'inspections.create')).toBe(false)
    expect(can('ADMIN', 'recalls.manage')).toBe(true)
    expect(can('FARMER', 'recalls.manage')).toBe(false)
  })

  it('từ chối khi thiếu role hoặc permission không tồn tại', () => {
    expect(can(undefined, 'users.manage')).toBe(false)
    expect(can('ADMIN', 'khong.ton.tai')).toBe(false)
  })

  it('phân quyền analytics', () => {
    expect(can('ADMIN', 'analytics.overview')).toBe(true)
    expect(can('ORGADMIN', 'analytics.overview')).toBe(false)
    expect(can('ORGADMIN', 'analytics.charts')).toBe(true)
    expect(can('INSPECTOR', 'analytics.traceback')).toBe(true)
  })
})

describe('allowedEventTypes', () => {
  it('lọc sự kiện theo loại tổ chức', () => {
    expect(allowedEventTypes({ role: 'FARMER', organizationType: 'FARM' })).toEqual(['HARVEST'])
    expect(allowedEventTypes({ role: 'OPERATOR', organizationType: 'PROCESSOR' })).toEqual([
      'RECEIVE',
      'PROCESS',
      'PACKAGE',
      'TRANSPORT',
    ])
    expect(allowedEventTypes({ role: 'OPERATOR', organizationType: 'DISTRIBUTOR' })).toEqual(['TRANSPORT', 'RECEIVE'])
    expect(allowedEventTypes({ role: 'OPERATOR', organizationType: 'RETAILER' })).toEqual(['RECEIVE'])
  })

  it('INSPECTOR chỉ ghi INSPECT, không user thì rỗng', () => {
    expect(allowedEventTypes({ role: 'INSPECTOR', organizationType: 'FARM' })).toEqual(['INSPECT'])
    expect(allowedEventTypes(null)).toEqual([])
  })
})

describe('canViewSeasons', () => {
  it('chỉ hiện Mùa vụ cho ADMIN, INSPECTOR và tổ chức FARM', () => {
    expect(canViewSeasons({ role: 'ADMIN', organizationType: null })).toBe(true)
    expect(canViewSeasons({ role: 'INSPECTOR', organizationType: null })).toBe(true)
    expect(canViewSeasons({ role: 'ORGADMIN', organizationType: 'FARM' })).toBe(true)
    expect(canViewSeasons({ role: 'FARMER', organizationType: 'FARM' })).toBe(true)
    expect(canViewSeasons({ role: 'ORGADMIN', organizationType: 'PROCESSOR' })).toBe(false)
    expect(canViewSeasons({ role: 'OPERATOR', organizationType: 'PROCESSOR' })).toBe(false)
    expect(canViewSeasons({ role: 'OPERATOR', organizationType: 'DISTRIBUTOR' })).toBe(false)
    expect(canViewSeasons({ role: 'OPERATOR', organizationType: 'RETAILER' })).toBe(false)
    expect(canViewSeasons(null)).toBe(false)
  })
})

describe('canManageProducts & canCreateBatch', () => {
  it('chỉ cho phép ADMIN và tổ chức FARM thêm/sửa sản phẩm hoặc tạo lô mới', () => {
    expect(canManageProducts({ role: 'ADMIN', organizationType: null })).toBe(true)
    expect(canManageProducts({ role: 'ORGADMIN', organizationType: 'FARM' })).toBe(true)
    expect(canManageProducts({ role: 'ORGADMIN', organizationType: 'PROCESSOR' })).toBe(false)
    expect(canManageProducts({ role: 'ORGADMIN', organizationType: 'DISTRIBUTOR' })).toBe(false)
    expect(canManageProducts({ role: 'ORGADMIN', organizationType: 'RETAILER' })).toBe(false)

    expect(canCreateBatch({ role: 'ADMIN', organizationType: null })).toBe(true)
    expect(canCreateBatch({ role: 'FARMER', organizationType: 'FARM' })).toBe(true)
    expect(canCreateBatch({ role: 'ORGADMIN', organizationType: 'FARM' })).toBe(true)
    expect(canCreateBatch({ role: 'ORGADMIN', organizationType: 'PROCESSOR' })).toBe(false)
    expect(canCreateBatch({ role: 'OPERATOR', organizationType: 'PROCESSOR' })).toBe(false)
  })
})
