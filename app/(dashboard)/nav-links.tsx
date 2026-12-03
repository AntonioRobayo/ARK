'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { useTranslations } from 'next-intl'

// Routes each role is allowed to see. Superadmins always see everything.
const NAV_ROLES: Record<string, string[]> = {
  '/dashboard':    ['owner','admin','shop_manager','mechanic','receptionist','parts_manager','accountant','bodega'],
  '/work-orders':  ['owner','admin','shop_manager','technical_lead','mechanic','receptionist','parts_manager'],
  '/customers':    ['owner','admin','shop_manager','mechanic','receptionist','parts_manager','accountant'],
  '/vehicles':     ['owner','admin','shop_manager','mechanic','receptionist'],
  '/appointments': ['owner','admin','shop_manager','mechanic','receptionist'],
  '/inventory':    ['owner','admin','shop_manager','mechanic','parts_manager','bodega'],
  '/taller':       ['owner','admin','shop_manager','technical_lead','receptionist','mechanic'],
  '/caja':         ['owner','admin','shop_manager','receptionist'],
  '/bodega':       ['owner','admin','shop_manager','parts_manager','bodega'],
  '/billing':      ['owner','admin','shop_manager','receptionist','accountant'],
  '/reports':      ['owner','admin','shop_manager','accountant'],
  '/settings':     ['owner','admin','shop_manager'],
}

const NAV = [
  { href: '/dashboard',    tKey: 'dashboard' as const,
    icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/></svg>,
  },
  { href: '/work-orders',  tKey: 'workOrders' as const,
    icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><line x1="9" y1="12" x2="15" y2="12"/><line x1="9" y1="16" x2="13" y2="16"/></svg>,
  },
  { href: '/customers',    tKey: 'customers' as const,
    icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M23 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>,
  },
  { href: '/vehicles',     tKey: 'vehicles' as const,
    icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="5.5" cy="17.5" r="2.5"/><circle cx="18.5" cy="17.5" r="2.5"/><path d="M15 6H9L6 10h13l-2-4H15z"/><path d="M5 17.5V11l2-1h10l2 1v6.5"/></svg>,
  },
  { href: '/appointments', tKey: 'appointments' as const,
    icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="4" width="18" height="18" rx="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>,
  },
  { href: '/inventory',    tKey: 'inventory' as const,
    icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><polyline points="3.27 6.96 12 12.01 20.73 6.96"/><line x1="12" y1="22.08" x2="12" y2="12"/></svg>,
  },
  { href: '/taller',       tKey: 'taller' as const,
    icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="3" width="18" height="4" rx="1"/><rect x="3" y="10" width="8" height="11" rx="1"/><rect x="13" y="10" width="8" height="5" rx="1"/><rect x="13" y="18" width="8" height="3" rx="1"/></svg>,
  },
  { href: '/caja',         tKey: 'caja' as const,
    icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="6" width="20" height="12" rx="2"/><path d="M22 10H2"/><circle cx="7" cy="14" r="1" fill="currentColor"/><circle cx="12" cy="14" r="1" fill="currentColor"/></svg>,
  },
  { href: '/bodega',       tKey: 'bodega' as const,
    icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><rect x="2" y="7" width="20" height="14" rx="2"/><path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2"/><line x1="12" y1="12" x2="12" y2="16"/><line x1="10" y1="14" x2="14" y2="14"/></svg>,
  },
  { href: '/billing',      tKey: 'billing' as const,
    icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="12" y1="18" x2="12" y2="12"/><line x1="9" y1="15" x2="15" y2="15"/></svg>,
  },
  { href: '/reports',      tKey: 'reports' as const,
    icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>,
  },
  { href: '/settings',     tKey: 'settings' as const,
    icon: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>,
  },
]

const SUPERADMIN_ICON = <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>

export function NavLinks({ isSuperadmin, role, assignmentCount, onNavClick }: { isSuperadmin?: boolean; role?: string | null; assignmentCount?: number; onNavClick?: () => void }) {
  const pathname = usePathname()
  const t = useTranslations('nav')

  const visibleNav = isSuperadmin
    ? NAV
    : NAV.filter(item => {
        const allowed = NAV_ROLES[item.href]
        if (!allowed) return true
        if (!role) return item.href === '/dashboard'
        return allowed.includes(role)
      })

  return (
    <nav className="flex-1 px-3 py-3 overflow-y-auto overflow-x-hidden">
      <div className="space-y-0.5">
        {visibleNav.map(item => {
          const isActive = pathname === item.href || (item.href !== '/dashboard' && pathname.startsWith(item.href))
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavClick}
              className="w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors"
              style={isActive ? { backgroundColor: '#FF7316', color: '#fff' } : { color: 'rgba(255,255,255,0.55)' }}
            >
              <span className="shrink-0">{item.icon}</span>
              <span className="font-medium min-w-0 truncate flex-1">{t(item.tKey)}</span>
              {item.href === '/taller' && assignmentCount != null && assignmentCount > 0 && (
                <span
                  className="shrink-0 min-w-[18px] h-[18px] flex items-center justify-center rounded-full text-[11px] font-bold px-1"
                  style={isActive
                    ? { backgroundColor: 'rgba(255,255,255,0.3)', color: '#fff' }
                    : { backgroundColor: '#FF7316', color: '#fff' }
                  }
                >
                  {assignmentCount > 9 ? '9+' : assignmentCount}
                </span>
              )}
            </Link>
          )
        })}
      </div>

      {isSuperadmin && (
        <>
          <div className="my-3 mx-1" style={{ borderTop: '1px solid rgba(255,255,255,0.07)' }} />
          <p className="px-3 mb-1 text-xs font-semibold uppercase tracking-widest" style={{ color: 'rgba(255,255,255,0.2)' }}>
            {t('platform')}
          </p>
          {(() => {
            const isActive = pathname === '/superadmin' || pathname.startsWith('/superadmin')
            return (
              <Link
                href="/superadmin"
                onClick={onNavClick}
                className="flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors"
                style={isActive ? { backgroundColor: '#FF7316', color: '#fff' } : { color: 'rgba(255,255,255,0.55)' }}
              >
                <span className="shrink-0">{SUPERADMIN_ICON}</span>
                <span className="font-medium">{t('superadmin')}</span>
              </Link>
            )
          })()}
        </>
      )}
    </nav>
  )
}
