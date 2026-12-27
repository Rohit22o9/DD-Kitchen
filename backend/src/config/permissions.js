/**
 * What a staff_admin account may do. Super admins always have every
 * permission. A staff account with no `permissions` field (created before
 * permissions existed) keeps full staff access.
 *
 * Finance (/invoices) and administration (/superadmin) are never granted by a
 * permission: they need the super_admin role.
 */
const PERMISSIONS = {
  bookings: 'View, create, approve, change and cancel kitchen bookings',
  payments: 'Record customer payments',
  storage: 'Manage storage bay bookings',
  customers: 'View customer accounts and compliance documents',
  enquiries: 'View and answer enquiries',
  availability: 'Block out kitchen time',
  settings: 'Change prices, hours and contact details',
  reports: 'View reports and export data',
};

const PERMISSION_KEYS = Object.keys(PERMISSIONS);

const hasPermission = (user, key) => {
  if (!user) return false;
  if (user.role === 'super_admin') return true;
  if (user.role !== 'staff_admin') return false;
  const list = user.permissions;
  return list === undefined || list === null || list.includes(key);
};

const effectivePermissions = (user) => PERMISSION_KEYS.filter((k) => hasPermission(user, k));

module.exports = { PERMISSIONS, PERMISSION_KEYS, hasPermission, effectivePermissions };
