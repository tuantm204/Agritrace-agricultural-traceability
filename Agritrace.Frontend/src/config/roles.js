export const ROLES = {
  ADMIN: 'ADMIN',
  ORGADMIN: 'ORGADMIN',
  FARMER: 'FARMER',
  OPERATOR: 'OPERATOR',
  INSPECTOR: 'INSPECTOR',
}

export const ROLE_LABEL = {
  [ROLES.ADMIN]: 'Quản trị viên hệ thống',
  [ROLES.ORGADMIN]: 'Quản trị tổ chức',
  [ROLES.FARMER]: 'Nông dân',
  [ROLES.OPERATOR]: 'Nhân viên vận hành',
  [ROLES.INSPECTOR]: 'Kiểm định viên',
}

export const roleLabel = (role) => ROLE_LABEL[role] ?? role

export const ORG_TYPES = {
  FARM: 'FARM',
  PROCESSOR: 'PROCESSOR',
  DISTRIBUTOR: 'DISTRIBUTOR',
  RETAILER: 'RETAILER',
}

export const ORG_TYPE_LABEL = {
  [ORG_TYPES.FARM]: 'Nông trại',
  [ORG_TYPES.PROCESSOR]: 'Cơ sở chế biến',
  [ORG_TYPES.DISTRIBUTOR]: 'Siêu thị / Nhà phân phối',
  [ORG_TYPES.RETAILER]: 'Siêu thị / Nhà phân phối',
}

export const orgTypeLabel = (type) => ORG_TYPE_LABEL[type] ?? type

export const EVENT_TYPES = {
  HARVEST: 'HARVEST',
  PROCESS: 'PROCESS',
  PACKAGE: 'PACKAGE',
  TRANSPORT: 'TRANSPORT',
  INSPECT: 'INSPECT',
  RECEIVE: 'RECEIVE',
  SPLIT: 'SPLIT',
  MERGE: 'MERGE',
}
