// Cafe 147 staff positions. ADMIN_ROLES are the positions with full access.
export const ROLES = {
  OWNER: 'OWNER',
  MANAGER: 'MANAGER',
  FRONT_DESK: 'FRONT_DESK',
  WAITER: 'WAITER',
  KITCHEN_STAFF: 'KITCHEN_STAFF',
}

export const ROLE_VALUES = Object.values(ROLES)

export const ADMIN_ROLES = [ROLES.OWNER, ROLES.MANAGER]

export function isAdminRole(role) {
  return ADMIN_ROLES.includes(role)
}
