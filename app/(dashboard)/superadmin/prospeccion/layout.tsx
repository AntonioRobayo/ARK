'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const CRM_NAV = [
  { href: '/superadmin/prospeccion',             label: 'Cola del día' },
  { href: '/superadmin/prospeccion/todos',       label: 'Todos los prospectos' },
  { href: '/superadmin/prospeccion/estadisticas',label: 'Estadísticas' },
  { href: '/superadmin/prospeccion/no-contactar',label: 'No contactar' },
  { href: '/superadmin/prospeccion/plantillas',  label: 'Plantillas' },
]

export default function ProspeccionLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()

  return (
    <div className="space-y-4">
      <div className="flex gap-1 p-1 rounded-xl bg-gray-50 border border-gray-200 w-fit">
        {CRM_NAV.map(item => {
          const isActive = item.href === '/superadmin/prospeccion'
            ? pathname === '/superadmin/prospeccion'
            : pathname.startsWith(item.href)

          return (
            <Link
              key={item.href}
              href={item.href}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-white shadow-sm text-gray-900 border border-gray-200'
                  : 'text-gray-500 hover:text-gray-700 hover:bg-white/60'
              }`}
            >
              {item.label}
            </Link>
          )
        })}
      </div>
      {children}
    </div>
  )
}
