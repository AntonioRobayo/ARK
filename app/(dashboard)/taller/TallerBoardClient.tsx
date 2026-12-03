'use client'

import { useTransition, useState } from 'react'
import Link from 'next/link'
import { addAssignment } from '../work-orders/[id]/assignment-actions'
import { completePhase, activateNextPhase } from '../work-orders/[id]/route-actions'

type Area = { id: string; name: string; color: string; sort_order: number }
type WorkOrder = {
  id: string
  number: string
  status: string
  vehicle: { plate: string; brand: string; model: string } | null
  customer: { first_name: string; last_name: string } | null
}
type ActiveRoute = {
  id: string
  area_id: string
  order: number
  status: string
  started_at: string | null
  notes: string | null
  work_order: WorkOrder | null
}
type Assignment = {
  id: string
  status: string
  ot_area_route_id: string | null
  technician: { id: string; first_name: string; last_name: string } | null
}
type Technician = { id: string; first_name: string; last_name: string; role: string }

interface Props {
  areas: Area[]
  activeRoutes: ActiveRoute[]
  assignments: Assignment[]
  availableTechnicians: Technician[]
  canEdit: boolean
}

function AssignTechForm({
  routeId,
  workOrderId,
  areaId,
  techs,
  onDone,
}: {
  routeId: string
  workOrderId: string
  areaId: string
  techs: Technician[]
  onDone: () => void
}) {
  const [isPending, startTransition] = useTransition()
  return (
    <form
      className="mt-2 flex gap-1.5 items-center"
      onSubmit={e => {
        e.preventDefault()
        const fd = new FormData(e.currentTarget)
        startTransition(async () => {
          await addAssignment(fd)
          onDone()
        })
      }}
    >
      <input type="hidden" name="work_order_id" value={workOrderId} />
      <input type="hidden" name="ot_area_route_id" value={routeId} />
      <input type="hidden" name="area_id" value={areaId} />
      <select
        name="technician_id"
        required
        className="flex-1 border border-gray-200 rounded-lg px-2 py-1 text-xs bg-white focus:outline-none focus:ring-1 focus:ring-slate-300"
      >
        <option value="">Técnico...</option>
        {techs.map(t => (
          <option key={t.id} value={t.id}>{t.first_name} {t.last_name}</option>
        ))}
      </select>
      <button
        type="submit"
        disabled={isPending}
        className="text-xs font-medium px-2.5 py-1 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white rounded-lg transition-colors"
      >
        {isPending ? '...' : 'OK'}
      </button>
      <button type="button" onClick={onDone} className="text-xs text-gray-400 hover:text-gray-900 px-1">✕</button>
    </form>
  )
}

function CompleteModal({
  routeId,
  workOrderId,
  onClose,
}: {
  routeId: string
  workOrderId: string
  onClose: () => void
}) {
  const [isPending, startTransition] = useTransition()
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-xl p-6 w-full max-w-sm">
        <h3 className="font-semibold text-gray-900 mb-3">Completar fase</h3>
        <form
          onSubmit={e => {
            e.preventDefault()
            const fd = new FormData(e.currentTarget)
            startTransition(async () => {
              await completePhase(fd)
              onClose()
            })
          }}
        >
          <input type="hidden" name="route_id" value={routeId} />
          <input type="hidden" name="work_order_id" value={workOrderId} />
          <div className="mb-4">
            <label className="block text-sm font-medium text-gray-700 mb-1">Notas (opcional)</label>
            <textarea
              name="notes"
              rows={3}
              placeholder="Qué se realizó, observaciones..."
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300 resize-none"
            />
          </div>
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={onClose} className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-50 rounded-lg">
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="px-4 py-2 text-sm font-medium bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg"
            >
              {isPending ? 'Guardando...' : 'Completar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function VehicleCard({
  route,
  phaseAssignments,
  techs,
  canEdit,
}: {
  route: ActiveRoute
  phaseAssignments: Assignment[]
  techs: Technician[]
  canEdit: boolean
}) {
  const [showAssign, setShowAssign] = useState(false)
  const [completing, setCompleting] = useState(false)
  const ot = route.work_order
  if (!ot) return null

  const elapsed = route.started_at
    ? Math.floor((Date.now() - new Date(route.started_at).getTime()) / 60000)
    : null

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-3 shadow-sm hover:shadow-md transition-shadow">
      {/* OT number + link */}
      <div className="flex items-center justify-between mb-1.5">
        <Link
          href={`/work-orders/${ot.id}`}
          className="font-mono font-bold text-sm text-gray-900 hover:text-slate-600"
        >
          {ot.number}
        </Link>
        {elapsed !== null && (
          <span className={`text-xs font-medium ${elapsed > 120 ? 'text-red-500' : 'text-gray-400'}`}>
            {elapsed < 60 ? `${elapsed}m` : `${Math.floor(elapsed / 60)}h ${elapsed % 60}m`}
          </span>
        )}
      </div>

      {/* Vehículo */}
      {ot.vehicle && (
        <p className="font-mono text-xs font-semibold text-gray-700">
          {ot.vehicle.plate}
          <span className="font-sans font-normal text-gray-400 ml-1">
            {ot.vehicle.brand} {ot.vehicle.model}
          </span>
        </p>
      )}

      {/* Cliente */}
      {ot.customer && (
        <p className="text-xs text-gray-400 mt-0.5">
          {ot.customer.first_name} {ot.customer.last_name}
        </p>
      )}

      {/* Técnicos asignados */}
      {phaseAssignments.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {phaseAssignments.map(a => (
            <span key={a.id} className="text-xs bg-gray-50 border border-gray-100 px-2 py-0.5 rounded-full text-gray-600">
              {a.technician?.first_name} {a.technician?.last_name}
            </span>
          ))}
        </div>
      )}

      {/* Asignar técnico inline */}
      {showAssign && canEdit && (
        <AssignTechForm
          routeId={route.id}
          workOrderId={ot.id}
          areaId={route.area_id}
          techs={techs}
          onDone={() => setShowAssign(false)}
        />
      )}

      {/* Acciones */}
      {canEdit && (
        <div className="mt-2.5 pt-2 border-t border-gray-100 flex gap-1.5 flex-wrap">
          {!showAssign && (
            <button
              onClick={() => setShowAssign(true)}
              className="text-xs font-medium px-2.5 py-1 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-lg transition-colors"
            >
              + Técnico
            </button>
          )}
          <button
            onClick={() => setCompleting(true)}
            className="text-xs font-medium px-2.5 py-1 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-lg transition-colors"
          >
            Completar fase
          </button>
        </div>
      )}

      {completing && (
        <CompleteModal
          routeId={route.id}
          workOrderId={ot.id}
          onClose={() => setCompleting(false)}
        />
      )}
    </div>
  )
}

export function TallerBoardClient({ areas, activeRoutes, assignments, availableTechnicians, canEdit }: Props) {
  return (
    <div className="overflow-x-auto pb-4">
      <div className="flex gap-4 min-w-max">
        {areas.map(area => {
          const areaRoutes = activeRoutes.filter(r => r.area_id === area.id)

          return (
            <div key={area.id} className="w-72 shrink-0">
              {/* Columna header */}
              <div
                className="flex items-center gap-2 px-3 py-2 rounded-lg mb-3"
                style={{ backgroundColor: area.color + '15', borderLeft: `3px solid ${area.color}` }}
              >
                <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: area.color }} />
                <span className="font-semibold text-sm text-gray-800">{area.name}</span>
                <span className="ml-auto text-xs font-medium text-gray-400 bg-white/60 px-1.5 py-0.5 rounded-full">
                  {areaRoutes.length}
                </span>
              </div>

              {/* Tarjetas */}
              <div className="space-y-3">
                {areaRoutes.length === 0 ? (
                  <div className="text-center py-8 text-xs text-gray-300">
                    Sin vehículos activos
                  </div>
                ) : (
                  areaRoutes.map(route => (
                    <VehicleCard
                      key={route.id}
                      route={route}
                      phaseAssignments={assignments.filter(a => a.ot_area_route_id === route.id)}
                      techs={availableTechnicians}
                      canEdit={canEdit}
                    />
                  ))
                )}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
