// Cafe 147 staff positions and page visibility.
export const ROLE_LABELS = {
  OWNER: "Owner",
  MANAGER: "Manager",
  FRONT_DESK: "Front Desk",
  WAITER: "Waiter",
  KITCHEN_STAFF: "Kitchen Staff",
};

// Positions with full management access.
export const ADMIN_ROLES = ["OWNER", "MANAGER"];

export function isAdminRole(role) {
  return ADMIN_ROLES.includes(role);
}

export function roleLabel(role) {
  return ROLE_LABELS[role] || "Staff";
}

// Which positions can open each page.
export const PAGE_ROLES = {
  "/": ["OWNER", "MANAGER", "FRONT_DESK"],
  "/gaming": ["OWNER", "MANAGER", "FRONT_DESK"],
  "/orders": ["OWNER", "MANAGER", "FRONT_DESK", "WAITER"],
  "/live-orders": ["OWNER", "MANAGER", "FRONT_DESK", "WAITER", "KITCHEN_STAFF"],
  "/qr-management": ["OWNER", "MANAGER", "FRONT_DESK"],
  "/catalog": ["OWNER", "MANAGER"],
  "/bills": ["OWNER", "MANAGER", "FRONT_DESK"],
  "/ledger": ["OWNER", "MANAGER"],
  "/finance": ["OWNER", "MANAGER", "FRONT_DESK"],
  "/day-closing": ["OWNER", "MANAGER", "FRONT_DESK"],
  "/reports": ["OWNER", "MANAGER"],
  "/team": ["OWNER", "MANAGER"],
  "/settings": ["OWNER", "MANAGER"],
  "/account": ["OWNER", "MANAGER", "FRONT_DESK", "WAITER", "KITCHEN_STAFF"],
};

export function canAccessPath(role, path) {
  const allowed = PAGE_ROLES[path];
  return Boolean(allowed && allowed.includes(role));
}

// First page a position is allowed to open (used as the post-login landing).
export function landingPath(role) {
  return (
    Object.keys(PAGE_ROLES).find((path) => canAccessPath(role, path)) ||
    "/live-orders"
  );
}

export const ROLE_OPTIONS = Object.entries(ROLE_LABELS).map(([value, label]) => ({
  value,
  label,
}));
