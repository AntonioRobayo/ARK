import type { PermissionCode } from './permissions'

/**
 * Maps each nav route to the minimum permission required to see it.
 * null = visible to all authenticated tenant users.
 * This drives both the server-side visibleHrefs computation and the
 * client-side NavLinks filter.
 */
export const NAV_REQUIRED_PERM: Record<string, PermissionCode | null> = {
  '/dashboard':    null,
  '/work-orders':  'ot.view',
  '/customers':    'customers.view',
  '/vehicles':     'customers.view',
  '/appointments': 'customers.view',
  '/inventory':    'inventory.view',
  '/taller':       'ot.view',
  '/caja':         'billing.view',
  '/bodega':       'inventory.dispatch',
  '/billing':      'billing.view',
  '/reports':      'reports.view',
  '/settings':     'users.invite',
}
