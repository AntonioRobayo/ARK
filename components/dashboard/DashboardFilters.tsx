'use client'

import { useState } from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'

interface Props {
  branches: { id: string; name: string }[]
  selectedBranch: string | null
  canPickBranch: boolean
  lockedBranchName: string | null
  showRange: boolean
  rangeKey: string
  fromDate: string
  toDate: string
}

const RANGES: { key: string; label: string }[] = [
  { key: 'hoy', label: 'Hoy' },
  { key: '7d', label: '7 días' },
  { key: 'mes', label: 'Este mes' },
  { key: 'mes_ant', label: 'Mes anterior' },
  { key: 'custom', label: 'Personalizado' },
]

export function DashboardFilters({
  branches, selectedBranch, canPickBranch, lockedBranchName, showRange, rangeKey, fromDate, toDate,
}: Props) {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const [desde, setDesde] = useState(fromDate)
  const [hasta, setHasta] = useState(toDate)

  function push(mutate: (p: URLSearchParams) => void) {
    const p = new URLSearchParams(searchParams.toString())
    mutate(p)
    const qs = p.toString()
    router.push(qs ? `${pathname}?${qs}` : pathname)
  }

  function setBranch(id: string) {
    push(p => { if (id) p.set('sede', id); else p.delete('sede') })
  }

  function setRange(key: string) {
    push(p => {
      p.delete('desde'); p.delete('hasta')
      if (key === 'mes') p.delete('rango'); else p.set('rango', key)
      if (key === 'custom') { p.set('desde', desde); p.set('hasta', hasta) }
    })
  }

  function applyCustom() {
    if (!desde || !hasta) return
    push(p => { p.set('rango', 'custom'); p.set('desde', desde); p.set('hasta', hasta) })
  }

  const showBranchSelect = branches.length > 1 && canPickBranch
  const showLocked = branches.length > 1 && !canPickBranch && lockedBranchName
  if (!showBranchSelect && !showLocked && !showRange) return null

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 bg-white border border-gray-200 rounded-xl px-4 py-2.5">
      {showBranchSelect && (
        <label className="flex items-center gap-2 text-xs font-medium text-gray-500">
          Sede
          <select
            value={selectedBranch ?? ''}
            onChange={e => setBranch(e.target.value)}
            className="border border-gray-200 rounded-lg px-2.5 py-1.5 text-sm text-gray-800 bg-white focus:outline-none focus:ring-2 focus:ring-[#FF7316]"
          >
            <option value="">Todas las sedes</option>
            {branches.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        </label>
      )}

      {showLocked && (
        <span className="text-xs font-medium text-gray-500">
          Sede: <span className="text-gray-800">{lockedBranchName}</span>
        </span>
      )}

      {showRange && (
        <div className="flex flex-wrap items-center gap-1.5">
          {RANGES.map(r => (
            <button
              key={r.key}
              type="button"
              onClick={() => setRange(r.key)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                rangeKey === r.key
                  ? 'bg-[#FF7316] text-white'
                  : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
              }`}
            >
              {r.label}
            </button>
          ))}
        </div>
      )}

      {showRange && rangeKey === 'custom' && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
          <input type="date" value={desde} max={hasta || undefined} onChange={e => setDesde(e.target.value)}
            className="border border-gray-200 rounded-lg px-2 py-1 text-sm text-gray-800" />
          <span>a</span>
          <input type="date" value={hasta} min={desde || undefined} onChange={e => setHasta(e.target.value)}
            className="border border-gray-200 rounded-lg px-2 py-1 text-sm text-gray-800" />
          <button type="button" onClick={applyCustom}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-[#FF7316] hover:bg-[#EA580C] transition-colors">
            Aplicar
          </button>
        </div>
      )}
    </div>
  )
}
