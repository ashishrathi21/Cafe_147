import { prisma } from '../config/database.js'
import { roundMoney } from '../utils/money.js'

const SETTINGS_ID = 'default'

export async function getBusinessSettings() {
  const settings = await prisma.businessSettings.findUnique({ where: { id: SETTINGS_ID } })
  return settings || { id: SETTINGS_ID, upiId: null, defaultOpeningCash: 0 }
}

export async function updateBusinessSettings(data) {
  return prisma.businessSettings.upsert({
    where: { id: SETTINGS_ID },
    create: {
      id: SETTINGS_ID,
      upiId: data.upiId?.trim() || null,
      defaultOpeningCash: roundMoney(data.defaultOpeningCash),
    },
    update: {
      upiId: data.upiId?.trim() || null,
      defaultOpeningCash: roundMoney(data.defaultOpeningCash),
    },
  })
}
