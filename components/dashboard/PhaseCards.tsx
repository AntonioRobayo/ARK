import Link from 'next/link'
import { STATUS_COLOR, STATUS_LABEL } from '@/lib/work-order-utils'
import type { WorkOrderStatus } from '@/types/database'

export interface BoardPhase {
  id: string
  work_order_id: string
  area_id: string
  phase_order: number
  status: string
  area: { name: string; color: string | null } | null
  assigned_to: { first_name: string; last_name: string | null } | null
}

interface Vehicle { plate: string | null; brand: string | null; model: string | null }

export interface BoardOrder {
  id: string
  number: string
  status: string
  vehicle: Vehicle | null
}

const isOpen = (p: BoardPhase) => p.status !== 'completed' && p.status !== 'skipped'

const vehicleLabel = (v: Vehicle | null) =>
  v ? [v.plate, [v.brand, v.model].filter(Boolean).join(' ')].filter(Boolean).join(' · ') : ''

function Badge({ tone, children }: { tone: 'green' | 'amber' | 'gray'; children: React.ReactNode }) {
  const color = { green: 'bg-emerald-50 text-emerald-700', amber: 'bg-amber-50 text-amber-700', gray: 'bg-gray-100 text-gray-500' }[tone]
  return <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${color}`}>{children}</span>
}

function Card({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="bg-white border border-blue-200 rounded-xl overflow-hidden">
      <div className="px-4 py-3 border-b border-blue-100 bg-blue-50 flex items-center justify-between gap-3">
        <div>
          <p className="font-semibold text-blue-800 text-sm">{title}</p>
          <p className="text-xs text-blue-500 mt-0.5">{subtitle}</p>
        </div>
        <Link href="/taller" className="text-xs text-[#FF7316] hover:underline shrink-0">Taller →</Link>
      </div>
      <div className="divide-y divide-gray-50 max-h-[360px] overflow-y-auto">{children}</div>
    </div>
  )
}

/** Supervisors: every active vehicle, with the step it is on right now. */
export function ShopWorkCard({ orders, phases, runningKeys }: {
  orders: BoardOrder[]
  phases: BoardPhase[]
  /** `${work_order_id}:${area_id}` of the phases with a running timer */
  runningKeys: Set<string>
}) {
  if (orders.length === 0) return null

  return (
    <Card title="🔧 Trabajo en el taller" subtitle={`${orders.length} vehículo${orders.length !== 1 ? 's' : ''} · en qué va cada uno`}>
      {orders.map(order => {
        const open = phases.filter(p => p.work_order_id === order.id && isOpen(p))
        const current = open.find(p => p.status !== 'pending') ?? open[0]
        const next = open.filter(p => p !== current)
        const running = current && runningKeys.has(`${order.id}:${current.area_id}`)
        const person = current?.assigned_to
          ? `${current.assigned_to.first_name} ${current.assigned_to.last_name ?? ''}`.trim()
          : null

        return (
          <Link key={order.id} href={`/work-orders/${order.id}`} className="block px-4 py-3 hover:bg-gray-50 transition-colors">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-sm font-bold text-gray-800">{order.number}</span>
              <span className={`text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_COLOR[order.status as WorkOrderStatus]}`}>
                {STATUS_LABEL[order.status as WorkOrderStatus]}
              </span>
              <span className="text-xs text-gray-400 truncate">{vehicleLabel(order.vehicle)}</span>
            </div>
            {current ? (
              <div className="flex items-center gap-2 flex-wrap mt-1.5 text-xs text-gray-600">
                {current.area?.color && (
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: current.area.color }} />
                )}
                <span className="font-medium">{current.area?.name}</span>
                <span className={person ? 'text-gray-400' : 'text-amber-600'}>{person ?? 'Sin responsable'}</span>
                {running ? <Badge tone="green">Trabajando</Badge>
                  : current.status === 'pending' ? <Badge tone="gray">Por iniciar</Badge>
                  : <Badge tone="amber">Sin timer activo</Badge>}
              </div>
            ) : (
              <p className="mt-1.5 text-xs text-gray-400">Sin fases pendientes en la ruta</p>
            )}
            {next.length > 0 && (
              <p className="mt-1 text-xs text-gray-400">Después: {next.map(p => p.area?.name).join(' → ')}</p>
            )}
          </Link>
        )
      })}
    </Card>
  )
}

/** Everyone else: only their own phases, saying whether each one can be worked yet. */
export function MyPhasesCard({ mine, phases }: {
  mine: (BoardPhase & { work_order: BoardOrder | null })[]
  phases: BoardPhase[]
}) {
  if (mine.length === 0) return null

  return (
    <Card title="🔧 Mis fases asignadas" subtitle={`${mine.length} fase${mine.length !== 1 ? 's' : ''} sin terminar`}>
      {mine.map(phase => {
        const order = phase.work_order
        const before = phases.find(p =>
          p.work_order_id === phase.work_order_id && p.phase_order < phase.phase_order && isOpen(p))

        return (
          <Link key={phase.id} href={`/work-orders/${order?.id}`} className="block px-4 py-3 hover:bg-gray-50 transition-colors">
            <div className="flex items-center gap-2 flex-wrap">
              {phase.area?.color && (
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: phase.area.color }} />
              )}
              <span className="font-mono text-sm font-bold text-gray-800">{order?.number}</span>
              <span className="text-xs font-medium text-gray-500">{phase.area?.name}</span>
              {phase.status !== 'pending' ? <Badge tone="green">En proceso</Badge>
                : before ? <Badge tone="gray">En espera de {before.area?.name}</Badge>
                : <Badge tone="amber">Lista para iniciar</Badge>}
            </div>
            <p className="text-xs text-gray-400 mt-0.5 truncate">{vehicleLabel(order?.vehicle ?? null)}</p>
          </Link>
        )
      })}
    </Card>
  )
}
