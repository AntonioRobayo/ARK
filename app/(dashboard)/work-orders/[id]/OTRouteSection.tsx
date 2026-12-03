'use client'

import { useTransition, useState } from 'react'
import { addAreaToRoute, removeAreaFromRoute, activateNextPhase, completePhase } from './route-actions'
import { addAssignment } from './assignment-actions'

type Area = { id: string; name: string; color: string }
type RoutePhase = {
  id: string
  area_id: string
  order: number
  status: 'pending' | 'active' | 'done'
  started_at: string | null
  finished_at: string | null
  notes: string | null
  area: Area | null
}
type Technician = { id: string; first_name: string; last_name: string; role: string }
type Assignment = {
  id: string
  status: string
  ot_area_route_id: string | null
  technician: { id: string; first_name: string; last_name: string }
}

interface Props {
  workOrderId: string
  route: RoutePhase[]
  availableAreas: Area[]
  availableTechnicians: Technician[]
  assignments: Assignment[]
  canEdit: boolean
}

const PHASE_STATUS: Record<string, { label: string; cls: string }> = {
  pending: { label: 'Pendiente', cls: 'text-gray-500 bg-gray-100' },
  active:  { label: 'En proceso', cls: 'text-amber-700 bg-amber-50' },
  done:    { label: 'Completada', cls: 'text-emerald-700 bg-emerald-50' },
}

function CompletePhaseModal({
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
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-50 rounded-lg transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="px-4 py-2 text-sm font-medium bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg transition-colors"
            >
              {isPending ? 'Guardando...' : 'Completar fase'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export function OTRouteSection({
  workOrderId,
  route,
  availableAreas,
  availableTechnicians,
  assignments,
  canEdit,
}: Props) {
  const [isPending, startTransition] = useTransition()
  const [showAdd, setShowAdd] = useState(false)
  const [completingId, setCompletingId] = useState<string | null>(null)
  const [assigningPhaseId, setAssigningPhaseId] = useState<string | null>(null)

  const hasActivePhase = route.some(r => r.status === 'active')

  const usedAreaIds = new Set(route.map(r => r.area_id))
  const availableToAdd = availableAreas.filter(a => !usedAreaIds.has(a.id))

  return (
    <div>
      {/* Ruta secuencial */}
      {route.length === 0 ? (
        <p className="text-sm text-gray-400 mb-3">Sin ruta definida.</p>
      ) : (
        <div className="space-y-2 mb-3">
          {route.map((phase, idx) => {
            const st = PHASE_STATUS[phase.status]
            const phaseAssignments = assignments.filter(a => a.ot_area_route_id === phase.id)
            const isNextPending = !hasActivePhase && phase.status === 'pending'

            return (
              <div
                key={phase.id}
                className={`rounded-lg border p-3 ${
                  phase.status === 'active'
                    ? 'border-amber-200 bg-amber-50/40'
                    : phase.status === 'done'
                    ? 'border-emerald-100 bg-emerald-50/20'
                    : 'border-gray-100 bg-white'
                }`}
              >
                {/* Header de la fase */}
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold text-gray-400 w-5 shrink-0 text-right">{idx + 1}.</span>
                  {phase.area && (
                    <span
                      className="inline-flex items-center gap-1.5 text-xs font-semibold px-2 py-0.5 rounded-full"
                      style={{ backgroundColor: phase.area.color + '20', color: phase.area.color }}
                    >
                      <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: phase.area.color }} />
                      {phase.area.name}
                    </span>
                  )}
                  <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${st.cls}`}>{st.label}</span>

                  {/* Acciones */}
                  {canEdit && (
                    <div className="ml-auto flex gap-1 shrink-0">
                      {isNextPending && (
                        <form action={activateNextPhase}>
                          <input type="hidden" name="route_id" value={phase.id} />
                          <input type="hidden" name="work_order_id" value={workOrderId} />
                          <button
                            type="submit"
                            className="text-xs font-medium px-2.5 py-1 bg-amber-50 text-amber-700 hover:bg-amber-100 rounded-lg transition-colors"
                          >
                            Activar
                          </button>
                        </form>
                      )}
                      {phase.status === 'active' && (
                        <>
                          <button
                            onClick={() => setAssigningPhaseId(assigningPhaseId === phase.id ? null : phase.id)}
                            className="text-xs font-medium px-2.5 py-1 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-lg transition-colors"
                          >
                            + Técnico
                          </button>
                          <button
                            onClick={() => setCompletingId(phase.id)}
                            className="text-xs font-medium px-2.5 py-1 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-lg transition-colors"
                          >
                            Completar
                          </button>
                        </>
                      )}
                      {phase.status === 'pending' && (
                        <form action={removeAreaFromRoute}>
                          <input type="hidden" name="route_id" value={phase.id} />
                          <input type="hidden" name="work_order_id" value={workOrderId} />
                          <button
                            type="submit"
                            className="text-xs font-medium px-2 py-1 text-gray-400 hover:text-red-500 rounded-lg transition-colors"
                            title="Quitar fase"
                          >
                            ✕
                          </button>
                        </form>
                      )}
                    </div>
                  )}
                </div>

                {/* Timestamps */}
                {phase.started_at && (
                  <p className="text-xs text-gray-400 mt-1 ml-7">
                    Inicio: {new Date(phase.started_at).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })}
                    {phase.finished_at && ` → ${new Date(phase.finished_at).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })}`}
                  </p>
                )}
                {phase.notes && <p className="text-xs text-gray-500 mt-1 ml-7">{phase.notes}</p>}

                {/* Técnicos en esta fase */}
                {phaseAssignments.length > 0 && (
                  <div className="mt-2 ml-7 flex flex-wrap gap-1.5">
                    {phaseAssignments.map(a => (
                      <span key={a.id} className="text-xs bg-white border border-gray-200 px-2 py-0.5 rounded-full text-gray-700">
                        {a.technician.first_name} {a.technician.last_name}
                      </span>
                    ))}
                  </div>
                )}

                {/* Inline: agregar técnico */}
                {assigningPhaseId === phase.id && canEdit && (
                  <form
                    className="mt-2 ml-7 flex gap-2 flex-wrap items-end"
                    onSubmit={e => {
                      e.preventDefault()
                      const fd = new FormData(e.currentTarget)
                      fd.set('area_id', phase.area_id)
                      fd.set('ot_area_route_id', phase.id)
                      startTransition(async () => {
                        await addAssignment(fd)
                        setAssigningPhaseId(null)
                      })
                    }}
                  >
                    <input type="hidden" name="work_order_id" value={workOrderId} />
                    <input type="hidden" name="ot_area_route_id" value={phase.id} />
                    <input type="hidden" name="area_id" value={phase.area_id} />
                    <div className="flex-1 min-w-36">
                      <select
                        name="technician_id"
                        required
                        className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-300"
                      >
                        <option value="">Técnico...</option>
                        {availableTechnicians.map(t => (
                          <option key={t.id} value={t.id}>
                            {t.first_name} {t.last_name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex gap-1">
                      <button
                        type="submit"
                        disabled={isPending}
                        className="text-xs font-medium px-3 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white rounded-lg transition-colors"
                      >
                        {isPending ? '...' : 'Asignar'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setAssigningPhaseId(null)}
                        className="text-xs text-gray-500 hover:text-gray-900 px-2 py-1.5"
                      >
                        ✕
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )
          })}
        </div>
      )}

      {/* Agregar área a la ruta */}
      {canEdit && availableToAdd.length > 0 && (
        <>
          {!showAdd ? (
            <button
              onClick={() => setShowAdd(true)}
              className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-900 transition-colors"
            >
              <span className="text-lg leading-none">+</span>
              Agregar área a la ruta
            </button>
          ) : (
            <form
              className="flex flex-wrap gap-2 items-end mt-1"
              onSubmit={e => {
                e.preventDefault()
                const fd = new FormData(e.currentTarget)
                startTransition(async () => {
                  await addAreaToRoute(fd)
                  setShowAdd(false)
                })
              }}
            >
              <input type="hidden" name="work_order_id" value={workOrderId} />
              <div className="flex-1 min-w-36">
                <label className="block text-xs font-medium text-gray-600 mb-1">Área</label>
                <select
                  name="area_id"
                  required
                  className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-300"
                >
                  <option value="">Seleccionar...</option>
                  {availableToAdd.map(a => (
                    <option key={a.id} value={a.id}>{a.name}</option>
                  ))}
                </select>
              </div>
              <div className="flex gap-1.5">
                <button
                  type="submit"
                  disabled={isPending}
                  className="text-sm font-medium px-3 py-1.5 bg-slate-800 hover:bg-slate-700 disabled:opacity-50 text-white rounded-lg transition-colors"
                >
                  {isPending ? '...' : 'Agregar'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="text-sm text-gray-500 hover:text-gray-900 px-2 py-1.5"
                >
                  Cancelar
                </button>
              </div>
            </form>
          )}
        </>
      )}

      {completingId && (
        <CompletePhaseModal
          routeId={completingId}
          workOrderId={workOrderId}
          onClose={() => setCompletingId(null)}
        />
      )}
    </div>
  )
}
