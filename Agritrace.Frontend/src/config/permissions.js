import { ROLES, ORG_TYPES, EVENT_TYPES } from './roles'

const { ADMIN, ORGADMIN, FARMER, OPERATOR, INSPECTOR } = ROLES

// Ma trận phân quyền theo API_Specification §2.2
export const PERMISSIONS = {
  'organizations.manage': [ADMIN],
  'users.manage': [ADMIN, ORGADMIN],
  'products.manage': [ADMIN, ORGADMIN],
  'batches.create': [ADMIN, ORGADMIN, FARMER],
  'seasons.manage': [ADMIN, ORGADMIN, FARMER],
  'batches.upload-image': [ADMIN, ORGADMIN, FARMER, OPERATOR],
  'events.create': [ADMIN, ORGADMIN, FARMER, OPERATOR],
  'events.verify': [ADMIN, INSPECTOR],
  'batches.split-merge': [ADMIN, ORGADMIN, OPERATOR],
  'batches.transfer': [ADMIN, ORGADMIN, OPERATOR],
  'inspections.read': [ADMIN, ORGADMIN, INSPECTOR],
  'inspections.create': [INSPECTOR],
  'certificates.read': [ADMIN, ORGADMIN, INSPECTOR],
  'certificates.create': [INSPECTOR],
  'certificates.manage': [ADMIN, ORGADMIN, INSPECTOR],
  'recalls.manage': [ADMIN, INSPECTOR],
  'analytics.overview': [ADMIN],
  'analytics.charts': [ADMIN, ORGADMIN],
  'analytics.traceback': [ADMIN, INSPECTOR],
}

export const can = (role, permission) => Boolean(role && PERMISSIONS[permission]?.includes(role))

const SPLIT_MERGE_ORG_TYPES = [ORG_TYPES.PROCESSOR, ORG_TYPES.DISTRIBUTOR]
export const canSplitMerge = (user) =>
  Boolean(
    user &&
      can(user.role, 'batches.split-merge') &&
      (user.role === ROLES.ADMIN || SPLIT_MERGE_ORG_TYPES.includes(user.organizationType)),
  )

export const isTransferredOut = (user, batch) =>
  Boolean(
    user &&
      batch &&
      user.role !== ROLES.ADMIN &&
      user.role !== ROLES.INSPECTOR &&
      user.organizationId != null &&
      batch.currentOrganizationId != null &&
      batch.currentOrganizationId !== user.organizationId &&
      !(batch.pendingTransfer?.status === 'PENDING' && batch.pendingTransfer.toOrganizationId === user.organizationId),
  )

export const canTransfer = (user, batch) => {
  if (!user || !batch || !can(user.role, 'batches.transfer')) return false
  if (batch.isRecalled || Number(batch.quantity ?? 0) <= 0) return false
  if (batch.latestInspectionResult === 'FAIL') return false
  if (batch.pendingTransfer?.status === 'PENDING') return false
  if (user.role === ROLES.ADMIN) return true
  if (user.organizationType === ORG_TYPES.FARM && batch.latestInspectionResult !== 'PASS') return false
  return (
    user.organizationId != null &&
    user.organizationId === batch.currentOrganizationId &&
    user.organizationType !== ORG_TYPES.RETAILER
  )
}

export const canReceiveIncoming = (user) =>
  Boolean(
    user &&
      can(user.role, 'batches.transfer') &&
      user.organizationType &&
      user.organizationType !== ORG_TYPES.FARM,
  )

export const canRespondTransfer = (user, batch) => {
  if (!user || !batch || !can(user.role, 'batches.transfer')) return false
  const pending = batch.pendingTransfer
  if (!pending || pending.status !== 'PENDING') return false
  if (user.role === ROLES.ADMIN) return true
  return user.organizationId != null && user.organizationId === pending.toOrganizationId
}

export const MAX_FAILED_INSPECTIONS = 3

export const canRequestReinspection = (user, batch) => {
  if (!user || !batch) return false
  if (batch.isRecalled || batch.isCancelled || Number(batch.quantity ?? 0) <= 0) return false
  if (batch.latestInspectionResult !== 'FAIL') return false
  if (Number(batch.failedInspectionCount ?? 0) >= MAX_FAILED_INSPECTIONS) return false
  if (user.role === ROLES.ADMIN) return true
  return (
    [ROLES.ORGADMIN, ROLES.FARMER, ROLES.OPERATOR].includes(user.role) &&
    user.organizationId != null &&
    user.organizationId === batch.currentOrganizationId
  )
}

export const canCancelBatch = (user, batch) => {
  if (!user || !batch) return false
  if (batch.isRecalled || batch.isCancelled || Number(batch.quantity ?? 0) <= 0) return false
  if (batch.latestInspectionResult !== 'FAIL') return false
  if (user.role === ROLES.ADMIN) return true
  return (
    [ROLES.ORGADMIN, ROLES.FARMER, ROLES.OPERATOR].includes(user.role) &&
    user.organizationId != null &&
    user.organizationId === batch.currentOrganizationId
  )
}

export const canViewSeasons = (user) =>
  Boolean(
    user &&
      (user.role === ROLES.ADMIN ||
        user.role === ROLES.INSPECTOR ||
        user.organizationType === ORG_TYPES.FARM),
  )

export const canManageProducts = (user) =>
  Boolean(
    user &&
      can(user.role, 'products.manage') &&
      (user.role === ROLES.ADMIN || user.organizationType === ORG_TYPES.FARM),
  )

export const canCreateBatch = (user) =>
  Boolean(
    user &&
      can(user.role, 'batches.create') &&
      (user.role === ROLES.ADMIN || user.organizationType === ORG_TYPES.FARM),
  )

// Sự kiện được phép ghi theo Organization.Type (§2.3). INSPECTOR ghi INSPECT bất kể loại tổ chức.
const EVENTS_BY_ORG_TYPE = {
  [ORG_TYPES.FARM]: [EVENT_TYPES.HARVEST],
  [ORG_TYPES.PROCESSOR]: [
    EVENT_TYPES.RECEIVE,
    EVENT_TYPES.PROCESS,
    EVENT_TYPES.PACKAGE,
    EVENT_TYPES.TRANSPORT,
    EVENT_TYPES.SPLIT,
    EVENT_TYPES.MERGE,
  ],
  [ORG_TYPES.DISTRIBUTOR]: [EVENT_TYPES.TRANSPORT, EVENT_TYPES.RECEIVE, EVENT_TYPES.SPLIT, EVENT_TYPES.MERGE],
  [ORG_TYPES.RETAILER]: [EVENT_TYPES.RECEIVE],
}

export function allowedEventTypes(user) {
  if (!user) return []
  if (user.role === ROLES.INSPECTOR) return [EVENT_TYPES.INSPECT]
  const list = EVENTS_BY_ORG_TYPE[user.organizationType] ?? []
  // SPLIT/MERGE đi qua endpoint riêng, không ghi qua form sự kiện thường.
  return list.filter((t) => t !== EVENT_TYPES.SPLIT && t !== EVENT_TYPES.MERGE)
}
