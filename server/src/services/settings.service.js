import { prisma } from '../config/database.js'
import { roundMoney } from '../utils/money.js'
import { recordAuditLog } from './audit.service.js'

const SETTINGS_ID = 'default'

export async function getBusinessSettings() {
  const settings = await prisma.businessSettings.findUnique({ where: { id: SETTINGS_ID } })
  return settings || {
    id: SETTINGS_ID,
    businessName: 'Cafe 147',
    cafeTagline: null,
    businessAddress: null,
    businessCity: null,
    businessPhone: null,
    businessEmail: null,
    gstRate: 0,
    serviceChargeRate: 0,
    receiptFooter: null,
    upiId: null,
    defaultOpeningCash: 0,
    qrOrderingEnabled: true,
    overtimeRoundingMinutes: 15,
    peakHoursEnabled: false,
    peakWeekendDays: 'SAT,SUN',
    peakStartTime: null,
    peakEndTime: null,
    rdExtraChargeOn30Min: true,
    allowOvernightTabs: true,
    allowMultipleGroupsPerTable: false,
    staffCanRecordExpenses: true,
  }
}

export async function updateBusinessSettings(data, actorId = null) {
  const payload = {
    ...(data.businessName !== undefined ? { businessName: data.businessName.trim() } : {}),
    ...(data.cafeTagline !== undefined ? { cafeTagline: data.cafeTagline?.trim() || null } : {}),
    ...(data.businessAddress !== undefined ? { businessAddress: data.businessAddress?.trim() || null } : {}),
    ...(data.businessCity !== undefined ? { businessCity: data.businessCity?.trim() || null } : {}),
    ...(data.businessPhone !== undefined ? { businessPhone: data.businessPhone?.trim() || null } : {}),
    ...(data.businessEmail !== undefined ? { businessEmail: data.businessEmail?.trim() || null } : {}),
    ...(data.gstRate !== undefined ? { gstRate: data.gstRate } : {}),
    ...(data.serviceChargeRate !== undefined ? { serviceChargeRate: data.serviceChargeRate } : {}),
    ...(data.receiptFooter !== undefined ? { receiptFooter: data.receiptFooter?.trim() || null } : {}),
    ...(data.upiId !== undefined ? { upiId: data.upiId?.trim() || null } : {}),
    ...(data.defaultOpeningCash !== undefined ? { defaultOpeningCash: roundMoney(data.defaultOpeningCash) } : {}),
    ...(data.qrOrderingEnabled !== undefined ? { qrOrderingEnabled: data.qrOrderingEnabled } : {}),
    ...(data.overtimeRoundingMinutes !== undefined ? { overtimeRoundingMinutes: data.overtimeRoundingMinutes } : {}),
    ...(data.peakHoursEnabled !== undefined ? { peakHoursEnabled: data.peakHoursEnabled } : {}),
    ...(data.peakWeekendDays !== undefined ? { peakWeekendDays: data.peakWeekendDays } : {}),
    ...(data.peakStartTime !== undefined ? { peakStartTime: data.peakStartTime || null } : {}),
    ...(data.peakEndTime !== undefined ? { peakEndTime: data.peakEndTime || null } : {}),
    ...(data.rdExtraChargeOn30Min !== undefined ? { rdExtraChargeOn30Min: data.rdExtraChargeOn30Min } : {}),
    ...(data.allowOvernightTabs !== undefined ? { allowOvernightTabs: data.allowOvernightTabs } : {}),
    ...(data.allowMultipleGroupsPerTable !== undefined ? { allowMultipleGroupsPerTable: data.allowMultipleGroupsPerTable } : {}),
    ...(data.staffCanRecordExpenses !== undefined ? { staffCanRecordExpenses: data.staffCanRecordExpenses } : {}),
  }

  const updated = await prisma.businessSettings.upsert({
    where: { id: SETTINGS_ID },
    create: { id: SETTINGS_ID, ...payload },
    update: payload,
  })

  await recordAuditLog({
    actorId,
    action: 'SETTINGS_UPDATED',
    entityType: 'BusinessSettings',
    entityId: SETTINGS_ID,
    details: payload,
  })

  return updated
}
