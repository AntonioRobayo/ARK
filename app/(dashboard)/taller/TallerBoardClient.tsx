'use client'

import { useTransition, useState, useEffect } from 'react'
import Link from 'next/link'
import { updatePhaseStatus } from '../work-orders/[id]/area-route-actions'
import { startPhaseWorkSession, pauseWorkSession } from './work-session-actions'
import { TallerPolling } from '@/components/taller/TallerPolling'

type Area = { id: string; name: string; color: string; sort_order: number; is_system?: boolean }
type WorkOrder = {
  id: string
  number: string
  status: string
  vehicle: { plate: string; brand: string; model: string } | null
  customer: { first_name: string; last_name: string } | null
}
type WorkSession = {
  id: string
  ot_assignment_id: string
  started_at: string
  ended_at: string | null
  duration_minutes: number | null
}
type ActiveRoute = {
  id: string
  area_id: string
  order: number
  status: string
  started_at: string | null
  notes: string | null
  work_order: WorkOrder | null
  _assigned_to_id?: string | null
  _assigned_to?: { id: string; first_name: string; last_name: string } | null
  _assignment_id?: string | null
  _open_session?: WorkSession | null
  _total_minutes?: number
}
type Assignment = {
  id: string
  status: string
  ot_area_route_id: string | null
  technician: { id: string; first_name: string; last_name: string } | null
  active_session: null
  total_minutes: number
}
type Technician = { id: string; first_name: string; last_name: string; role: string }
type PendingStartOT = {
  id: string
  number: string
  priority: string | null
  vehicle: { plate: string; brand: string; model: string } | null
  customer: { first_name: string; last_name: string } | null
}

interface Props {
  areas: Area[]
  activeRoutes: ActiveRoute[]
  assignments: Assignment[]
  availableTechnicians: Technician[]
  canEdit: boolean
  currentUserId?: string
  currentUserRole?: string
  otIdsWithPendingParts?: Set<string>
  pendingStartOTs?: PendingStartOT[]
}

const ADMIN_ROLES = ['owner', 'admin', 'shop_manager', 'technical_lead']

function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes}m`
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

const SESSION_ERROR_MESSAGES: Record<string, string> = {
  'Session already active': 'Ya hay una sesión activa',
  'Assignment already done': 'Esta asignación ya fue completada',
  'Unauthorized': 'Sin permiso para esta acción',
  'No technician assigned': 'Sin técnico asignado',
  'Phase not found': 'Fase no encontrada',
}
function getErrorMsg(code: string) { return SESSION_ERROR_MESSAGES[code] ?? 'Error, intenta de nuevo' }

function LiveTimer({ startedAt }: { startedAt: string }) {
  const [elapsed, setElapsed] = useState(
    Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000)
  )
  useEffect(() => {
    const id = setInterval(() => setElapsed(s => s + 1), 1000)
    return () => clearInterval(id)
  }, [startedAt])
  const totalMin = Math.floor(elapsed / 60)
  const secs = elapsed % 60
  const display = totalMin < 60
    ? `${totalMin}m ${secs.toString().padStart(2, '0')}s`
    : `${Math.floor(totalMin / 60)}h ${totalMin % 60}m`
  return (
    <div className="flex items-center gap-1 text-xs text-amber-600 font-mono whitespace-nowrap">
      <span className="inline-block w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
      {display}
    </div>
  )
}

function CompleteModal({
  route, areaName, onClose,
}: {
  route: ActiveRoute
  areaName: string
  onClose: () => void
}) {
  const [isPending, startTransition] = useTransition()
  const ot = route.work_order
  if (!ot) return null

  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-xl p-6 w-full max-w-sm">
        <h3 className="font-semibold text-gray-900 mb-1">Completar fase</h3>
        <p className="text-xs text-gray-400 mb-4">{ot.number} · {areaName}</p>
        <form
          onSubmit={e => {
            e.preventDefault()
            const fd = new FormData(e.currentTarget)
            startTransition(async () => { await updatePhaseStatus(fd); onClose() })
          }}
        >
          <input type="hidden" name="phase_id" value={route.id} />
          <input type="hidden" name="work_order_id" value={ot.id} />
          <input type="hidden" name="status" value="completed" />
          <input type="hidden" name="ot_number" value={ot.number} />
          <input type="hidden" name="area_name" value={areaName} />
          <input type="hidden" name="assigned_to_id" value={route._assigned_to_id ?? ''} />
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
              {isPending ? 'Guardando...' : 'Completar fase'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

function TechnicianSessionRow({
  phaseId, assignedTo, openSession, totalMinutes, canControl, isBlocked,
}: {
  phaseId: string
  assignedTo: { id: string; first_name: string; last_name: string }
  openSession: WorkSession | null
  totalMinutes: number
  canControl: boolean
  isBlocked: boolean
}) {
  const [isPending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [didStart, setDidStart] = useState(false)

  function handleStart() {
    setError(null)
    startTransition(async () => {
      const result = await startPhaseWorkSession(phaseId)
      if (result?.error) setError(getErrorMsg(result.error))
      else { setDidStart(true); setTimeout(() => setDidStart(false), 2000) }
    })
  }

  function handlePause() {
    if (!openSession) return
    setError(null)
    startTransition(async () => {
      const result = await pauseWorkSession(openSession.id)
      if (result?.error) setError(getErrorMsg(result.error))
    })
  }

  return (
    <div className="mt-2 rounded-lg bg-gray-50 border border-gray-100 px-3 py-2">
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="w-5 h-5 rounded-full bg-slate-200 flex items-center justify-center text-xs text-slate-600 font-semibold shrink-0">
            {assignedTo.first_name[0]}{assignedTo.last_name[0]}
          </span>
          <span className="text-sm font-medium text-gray-800 truncate">
            {assignedTo.first_name} {assignedTo.last_name}
          </span>
        </div>
        {totalMinutes > 0 && (
          <span className="text-xs text-gray-400 shrink-0">
            Total: {formatMinutes(totalMinutes)}
          </span>
        )}
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        {openSession
          ? <LiveTimer startedAt={openSession.started_at} />
          : <span className="text-xs text-gray-400">Sin sesión activa</span>
        }

        {canControl && !isBlocked && (
          <div className="ml-auto shrink-0">
            {openSession ? (
              <button
                disabled={isPending}
                onClick={handlePause}
                className="inline-flex items-center gap-1.5 text-sm font-semibold px-3 py-1.5 min-w-[90px] justify-center bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-white rounded-lg transition-colors active:scale-95"
              >
                {isPending ? 'Pausando...' : '⏸ Pausar'}
              </button>
            ) : (
              <button
                disabled={isPending}
                onClick={handleStart}
                className={`inline-flex items-center gap-1.5 text-sm font-semibold px-3 py-1.5 min-w-[90px] justify-center rounded-lg transition-colors active:scale-95 disabled:opacity-50
                  ${didStart ? 'bg-emerald-700 text-white' : 'bg-emerald-600 hover:bg-emerald-700 text-white'}`}
              >
                {isPending ? 'Iniciando...' : didStart ? '✓ Iniciado' : '▶ Iniciar'}
              </button>
            )}
          </div>
        )}
      </div>

      {error && (
        <p className="mt-1.5 text-xs text-red-600 bg-red-50 border border-red-100 rounded px-2 py-1">{error}</p>
      )}
    </div>
  )
}

function VehicleCard({
  route, areaName, canEdit, currentUserId, currentUserRole, hasPendingParts,
}: {
  route: ActiveRoute
  areaName: string
  canEdit: boolean
  currentUserId?: string
  currentUserRole?: string
  hasPendingParts?: boolean
}) {
  const [completing, setCompleting] = useState(false)
  const [isPending, startTransition] = useTransition()
  const ot = route.work_order
  if (!ot) return null

  const isBlocked = route.status === 'blocked'
  const canControlAny = ['owner', 'admin', 'shop_manager', 'technical_lead', 'mechanic'].includes(currentUserRole ?? '')

  const elapsed = route.started_at
    ? Math.floor((Date.now() - new Date(route.started_at).getTime()) / 60000)
    : null

  const assignedTo = route._assigned_to

  function handleUnblock() {
    if (!ot) return
    startTransition(async () => {
      const fd = new FormData()
      fd.append('phase_id', route.id)
      fd.append('work_order_id', ot.id)
      fd.append('area_id', route.area_id ?? '')
      fd.append('status', 'in_progress')
      fd.append('ot_number', ot.number)
      fd.append('area_name', areaName)
      fd.append('assigned_to_id', route._assigned_to_id ?? '')
      await updatePhaseStatus(fd)
    })
  }

  return (
    <div className={`bg-white border rounded-xl shadow-sm hover:shadow-md transition-shadow ${
      isBlocked ? 'border-red-300' : 'border-gray-200'
    }`}>
      {isBlocked && (
        <div className="bg-red-500 text-white text-xs font-semibold px-3 py-1.5 rounded-t-xl flex items-center justify-between">
          <span>⚠ Fase bloqueada</span>
          {canEdit && (
            <button
              disabled={isPending}
              onClick={handleUnblock}
              className="ml-3 text-xs font-bold bg-white/20 hover:bg-white/30 disabled:opacity-50 px-2.5 py-0.5 rounded transition-colors"
            >
              {isPending ? 'Reactivando...' : 'Reactivar'}
            </button>
          )}
        </div>
      )}

      <div className="p-3">
        {/* OT number + elapsed */}
        <div className="flex items-center justify-between mb-1.5">
          <Link
            href={`/work-orders/${ot.id}`}
            className="font-mono font-bold text-sm text-gray-900 hover:text-slate-600 underline-offset-2 hover:underline"
          >
            {ot.number}
          </Link>
          {elapsed !== null && !isBlocked && (
            <span className={`text-xs font-medium tabular-nums ${elapsed > 120 ? 'text-red-500' : 'text-gray-400'}`}>
              {elapsed < 60 ? `${elapsed}m` : `${Math.floor(elapsed / 60)}h ${elapsed % 60}m`}
            </span>
          )}
        </div>

        {ot.vehicle && (
          <p className="font-mono text-xs font-semibold text-gray-700">
            {ot.vehicle.plate}
            <span className="font-sans font-normal text-gray-400 ml-1">
              {ot.vehicle.brand} {ot.vehicle.model}
            </span>
          </p>
        )}

        {ot.customer && (
          <p className="text-xs text-gray-400 mt-0.5">
            {ot.customer.first_name} {ot.customer.last_name}
          </p>
        )}

        {hasPendingParts && (
          <div className="mt-2 inline-flex items-center gap-1 bg-orange-50 border border-orange-200 text-orange-700 text-xs font-medium px-2 py-0.5 rounded-full">
            <span>📦</span> Repuestos pendientes
          </div>
        )}

        {/* Técnico asignado + controles de sesión */}
        {assignedTo ? (
          <TechnicianSessionRow
            phaseId={route.id}
            assignedTo={assignedTo}
            openSession={route._open_session ?? null}
            totalMinutes={route._total_minutes ?? 0}
            canControl={canControlAny || assignedTo.id === currentUserId}
            isBlocked={isBlocked}
          />
        ) : (
          canEdit && !isBlocked && (
            <div className="mt-2">
              <Link href={`/work-orders/${ot.id}`} className="text-xs text-amber-600 hover:underline">
                Sin técnico asignado → Ver OT
              </Link>
            </div>
          )
        )}

        {/* Acciones */}
        {canEdit && !isBlocked && (
          <div className="mt-3 pt-2.5 border-t border-gray-100 flex gap-2">
            <Link
              href={`/work-orders/${ot.id}`}
              className="text-xs text-gray-500 hover:text-gray-900"
            >
              Ver OT →
            </Link>
            <button
              onClick={() => setCompleting(true)}
              className="text-sm font-semibold px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors ml-auto"
            >
              ✓ Completar
            </button>
          </div>
        )}
      </div>

      {completing && (
        <CompleteModal
          route={route}
          areaName={areaName}
          onClose={() => setCompleting(false)}
        />
      )}
    </div>
  )
}

export function TallerBoardClient({
  areas, activeRoutes, assignments, availableTechnicians, canEdit, currentUserId, currentUserRole,
  otIdsWithPendingParts, pendingStartOTs,
}: Props) {
  const isAdmin = ADMIN_ROLES.includes(currentUserRole ?? '')
  const isMechanic = currentUserRole === 'mechanic'

  // Filtros (solo admin/manager)
  const [filterAreaIds, setFilterAreaIds] = useState<Set<string>>(new Set())
  const [filterTechId, setFilterTechId] = useState<string>('')

  // Vista de mecánico: solo sus fases
  const visibleRoutes = isMechanic
    ? activeRoutes.filter(r => r._assigned_to_id === currentUserId)
    : activeRoutes.filter(r => {
        if (filterAreaIds.size > 0 && !filterAreaIds.has(r.area_id)) return false
        if (filterTechId && r._assigned_to_id !== filterTechId) return false
        return true
      })

  const blockedCount = visibleRoutes.filter(r => r.status === 'blocked').length

  function toggleAreaFilter(areaId: string) {
    setFilterAreaIds(prev => {
      const next = new Set(prev)
      if (next.has(areaId)) next.delete(areaId); else next.add(areaId)
      return next
    })
  }

  return (
    <div>
      <TallerPolling intervalMs={15000} />
      {/* Banner de mecánico */}
      {isMechanic && (
        <div className="mb-4 flex items-center gap-2 bg-slate-50 border border-slate-200 text-slate-700 text-sm px-4 py-2.5 rounded-xl">
          <span>🔧</span>
          <span>Viendo solo tus asignaciones activas.</span>
        </div>
      )}

      {/* Filtros para admin/manager */}
      {isAdmin && (
        <div className="mb-4 flex flex-wrap gap-2 items-center">
          <span className="text-xs text-gray-400 font-medium">Filtrar por área:</span>
          {areas.map(area => {
            const active = filterAreaIds.has(area.id)
            return (
              <button
                key={area.id}
                onClick={() => toggleAreaFilter(area.id)}
                className={`text-xs px-2.5 py-1 rounded-full border font-medium transition-colors ${
                  active
                    ? 'text-white border-transparent'
                    : 'bg-white text-gray-600 border-gray-200 hover:border-gray-400'
                }`}
                style={active ? { backgroundColor: area.color, borderColor: area.color } : {}}
              >
                {area.name}
              </button>
            )
          })}

          {filterAreaIds.size > 0 && (
            <button
              onClick={() => setFilterAreaIds(new Set())}
              className="text-xs text-gray-400 hover:text-gray-900 px-1"
            >
              ✕ Limpiar
            </button>
          )}

          <span className="text-xs text-gray-300 mx-1">|</span>
          <span className="text-xs text-gray-400 font-medium">Usuario:</span>
          <select
            value={filterTechId}
            onChange={e => setFilterTechId(e.target.value)}
            className="text-xs border border-gray-200 rounded-lg px-2 py-1 bg-white focus:outline-none focus:ring-1 focus:ring-slate-300"
          >
            <option value="">Todos</option>
            {availableTechnicians.map(t => (
              <option key={t.id} value={t.id}>{t.first_name} {t.last_name}</option>
            ))}
          </select>
        </div>
      )}

      {/* Aviso de fases bloqueadas */}
      {blockedCount > 0 && (
        <div className="mb-4 flex items-center gap-2 bg-red-50 border border-red-200 text-red-700 text-sm px-4 py-2.5 rounded-xl">
          <span className="text-base">⚠</span>
          <span>
            {blockedCount === 1
              ? 'Hay 1 vehículo con fase bloqueada en el taller.'
              : `Hay ${blockedCount} vehículos con fases bloqueadas en el taller.`
            }
          </span>
        </div>
      )}

      <div className="overflow-x-auto pb-4">
        <div className="flex gap-4 min-w-max">

          {/* Columnas de áreas sistema: Recepción y Diagnóstico primero */}
          {areas.filter(a => a.is_system).map(area => {
            const areaRoutes = visibleRoutes.filter(r => r.area_id === area.id)
            if (isMechanic && areaRoutes.length === 0) return null
            if (filterAreaIds.size > 0 && !filterAreaIds.has(area.id)) return null
            return (
              <div key={area.id} className="w-80 shrink-0">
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
                <div className="space-y-3">
                  {areaRoutes.length === 0 ? (
                    <div className="text-center py-8 text-xs text-gray-300">Sin vehículos activos</div>
                  ) : (
                    areaRoutes.map(route => (
                      <VehicleCard
                        key={route.id}
                        route={route}
                        areaName={area.name}
                        canEdit={canEdit}
                        currentUserId={currentUserId}
                        currentUserRole={currentUserRole}
                        hasPendingParts={otIdsWithPendingParts?.has(route.work_order?.id ?? '')}
                      />
                    ))
                  )}
                </div>
              </div>
            )
          })}

          {/* Columna "Por iniciar" — después de Recepción/Diagnóstico, solo para admin/manager */}
          {isAdmin && (pendingStartOTs?.length ?? 0) > 0 && (
            <div className="w-72 shrink-0">
              <div className="flex items-center gap-2 px-3 py-2 rounded-lg mb-3 bg-amber-50 border-l-4 border-amber-400">
                <span className="text-amber-500 text-base">🕐</span>
                <span className="font-semibold text-sm text-gray-800">Por iniciar</span>
                <span className="ml-auto text-xs font-medium text-gray-400 bg-white/80 px-1.5 py-0.5 rounded-full">
                  {pendingStartOTs!.length}
                </span>
              </div>
              <div className="space-y-3">
                {pendingStartOTs!.map(ot => (
                  <div key={ot.id} className="bg-white border border-amber-200 rounded-xl shadow-sm p-3">
                    <div className="flex items-center justify-between mb-1">
                      <Link
                        href={`/work-orders/${ot.id}`}
                        className="font-mono font-bold text-sm text-gray-900 hover:text-slate-600 underline-offset-2 hover:underline"
                      >
                        {ot.number}
                      </Link>
                      {ot.priority && ot.priority !== 'normal' && (
                        <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${
                          ot.priority === 'urgent' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'
                        }`}>
                          {ot.priority === 'urgent' ? 'Urgente' : 'Alta'}
                        </span>
                      )}
                    </div>
                    {ot.vehicle && (
                      <p className="font-mono text-xs font-semibold text-gray-700">
                        {ot.vehicle.plate}
                        <span className="font-sans font-normal text-gray-400 ml-1">
                          {ot.vehicle.brand} {ot.vehicle.model}
                        </span>
                      </p>
                    )}
                    {ot.customer && (
                      <p className="text-xs text-gray-400 mt-0.5">
                        {ot.customer.first_name} {ot.customer.last_name}
                      </p>
                    )}
                    <Link
                      href={`/work-orders/${ot.id}`}
                      className="mt-2 inline-block text-xs font-medium text-amber-700 hover:underline"
                    >
                      Definir ruta →
                    </Link>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Columnas áreas no-sistema (Mecánica, Pintura, etc.) */}
          {areas.filter(a => !a.is_system).map(area => {
            const areaRoutes = visibleRoutes.filter(r => r.area_id === area.id)
            if (isMechanic && areaRoutes.length === 0) return null
            if (filterAreaIds.size > 0 && !filterAreaIds.has(area.id)) return null

            return (
              <div key={area.id} className="w-80 shrink-0">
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
                        areaName={area.name}
                        canEdit={canEdit}
                        currentUserId={currentUserId}
                        currentUserRole={currentUserRole}
                        hasPendingParts={otIdsWithPendingParts?.has(route.work_order?.id ?? '')}
                      />
                    ))
                  )}
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Estado vacío para mecánico sin asignaciones */}
      {isMechanic && visibleRoutes.length === 0 && (
        <div className="text-center py-16">
          <p className="text-gray-400 text-sm">No tienes fases activas asignadas en este momento.</p>
        </div>
      )}
    </div>
  )
}
