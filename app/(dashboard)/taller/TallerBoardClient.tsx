'use client'

import { useTransition, useState, useEffect } from 'react'
import Link from 'next/link'
import { addAssignment } from '../work-orders/[id]/assignment-actions'
import { completePhase, activateNextPhase, unblockPhase } from '../work-orders/[id]/route-actions'
import { startWorkSession, pauseWorkSession } from './work-session-actions'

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
type WorkSession = {
  id: string
  ot_assignment_id: string
  started_at: string
  ended_at: string | null
  duration_minutes: number | null
}
type Assignment = {
  id: string
  status: string
  ot_area_route_id: string | null
  technician: { id: string; first_name: string; last_name: string } | null
  active_session: WorkSession | null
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

function formatMinutes(minutes: number): string {
  if (minutes < 60) return `${minutes}m`
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`
}

const SESSION_ERROR_MESSAGES: Record<string, string> = {
  'Session already active': 'Ya hay una sesión activa',
  'Assignment already done': 'Esta asignación ya fue completada',
  'Unauthorized':            'Sin permiso para esta acción',
  'Assignment not found':    'Asignación no encontrada',
}

function getErrorMessage(code: string): string {
  return SESSION_ERROR_MESSAGES[code] ?? 'Ocurrió un error, intenta de nuevo'
}

// Timer en vivo para sesión activa
function LiveTimer({ startedAt }: { startedAt: string }) {
  const [elapsed, setElapsed] = useState(
    Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000)
  )
  useEffect(() => {
    const id = setInterval(() => setElapsed(s => s + 1), 1000)
    return () => clearInterval(id)
  }, [startedAt])

  const totalMin = Math.floor(elapsed / 60)
  const secs     = elapsed % 60
  const display  = totalMin < 60
    ? `${totalMin}m ${secs.toString().padStart(2, '0')}s`
    : `${Math.floor(totalMin / 60)}h ${totalMin % 60}m`

  return (
    <div className="flex items-center gap-1 text-xs text-amber-600 font-mono whitespace-nowrap">
      <span className="inline-block w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse" />
      {display}
    </div>
  )
}

function AssignTechForm({
  routeId, workOrderId, areaId, techs, onDone,
}: {
  routeId: string; workOrderId: string; areaId: string; techs: Technician[]; onDone: () => void
}) {
  const [isPending, startTransition] = useTransition()
  return (
    <form
      className="mt-2 flex gap-1.5 items-center"
      onSubmit={e => {
        e.preventDefault()
        const fd = new FormData(e.currentTarget)
        startTransition(async () => { await addAssignment(fd); onDone() })
      }}
    >
      <input type="hidden" name="work_order_id" value={workOrderId} />
      <input type="hidden" name="ot_area_route_id" value={routeId} />
      <input type="hidden" name="area_id" value={areaId} />
      <select
        name="technician_id"
        required
        className="flex-1 border border-gray-200 rounded-lg px-2 py-1.5 text-sm bg-white focus:outline-none focus:ring-1 focus:ring-slate-300"
      >
        <option value="">Seleccionar técnico...</option>
        {techs.map(t => (
          <option key={t.id} value={t.id}>{t.first_name} {t.last_name}</option>
        ))}
      </select>
      <button
        type="submit"
        disabled={isPending}
        className="text-sm font-medium px-3 py-1.5 bg-[#FF7316] hover:bg-[#EA580C] disabled:opacity-50 text-white rounded-lg transition-colors shrink-0"
      >
        {isPending ? 'Asignando...' : 'Asignar'}
      </button>
      <button type="button" onClick={onDone} className="text-sm text-gray-400 hover:text-gray-900 px-1.5">✕</button>
    </form>
  )
}

function CompleteModal({
  routeId, workOrderId, onClose,
}: {
  routeId: string; workOrderId: string; onClose: () => void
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
            startTransition(async () => { await completePhase(fd); onClose() })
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
              {isPending ? 'Guardando...' : 'Completar fase'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

// Fila de técnico con controles de sesión rediseñados
function TechnicianRow({
  assignment,
  canControlSession,
}: {
  assignment: Assignment
  canControlSession: boolean
}) {
  const [isPending, startTransition] = useTransition()
  const [error, setError]     = useState<string | null>(null)
  const [didStart, setDidStart] = useState(false)
  const tech = assignment.technician
  if (!tech) return null

  const activeSession = assignment.active_session
  const totalMinutes  = assignment.total_minutes

  async function handleStart() {
    setError(null)
    startTransition(async () => {
      const result = await startWorkSession(assignment.id)
      if (result?.error) {
        setError(getErrorMessage(result.error))
      } else {
        setDidStart(true)
        setTimeout(() => setDidStart(false), 2000)
      }
    })
  }

  async function handlePause() {
    setError(null)
    startTransition(async () => {
      const result = await pauseWorkSession(activeSession!.id)
      if (result?.error) {
        setError(getErrorMessage(result.error))
      }
    })
  }

  return (
    <div className="rounded-lg bg-gray-50 border border-gray-100 px-3 py-2">
      {/* Nombre + tiempo acumulado */}
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className="text-sm font-medium text-gray-800 truncate">
          {tech.first_name} {tech.last_name}
        </span>
        {totalMinutes > 0 && (
          <span className="text-xs text-gray-400 shrink-0">
            Total: {formatMinutes(totalMinutes)}
          </span>
        )}
      </div>

      {/* Sesión activa + botones */}
      <div className="flex items-center gap-2 flex-wrap">
        {activeSession
          ? <LiveTimer startedAt={activeSession.started_at} />
          : <span className="text-xs text-gray-400">Sin sesión activa</span>
        }

        {canControlSession && (
          <div className="ml-auto shrink-0">
            {activeSession ? (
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
                  ${didStart
                    ? 'bg-emerald-700 text-white'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                  }`}
              >
                {isPending ? 'Iniciando...' : didStart ? '✓ Iniciado' : '▶ Iniciar'}
              </button>
            )}
          </div>
        )}
      </div>

      {/* Error inline */}
      {error && (
        <p className="mt-1.5 text-xs text-red-600 bg-red-50 border border-red-100 rounded px-2 py-1">
          {error}
        </p>
      )}
    </div>
  )
}

function VehicleCard({
  route, phaseAssignments, techs, canEdit, currentUserId, currentUserRole, hasPendingParts,
}: {
  route: ActiveRoute
  phaseAssignments: Assignment[]
  techs: Technician[]
  canEdit: boolean
  currentUserId?: string
  currentUserRole?: string
  hasPendingParts?: boolean
}) {
  const [showAssign,    setShowAssign]    = useState(false)
  const [completing,    setCompleting]    = useState(false)
  const [unblocking,    setUnblocking]    = useState(false)
  const [isPending,     startTransition]  = useTransition()
  const ot = route.work_order
  if (!ot) return null

  const isBlocked = route.status === 'blocked'
  const canControlAny = ['owner', 'admin', 'shop_manager', 'technical_lead'].includes(currentUserRole ?? '')

  const elapsed = route.started_at
    ? Math.floor((Date.now() - new Date(route.started_at).getTime()) / 60000)
    : null

  return (
    <div className={`bg-white border rounded-xl shadow-sm hover:shadow-md transition-shadow ${
      isBlocked ? 'border-red-300' : 'border-gray-200'
    }`}>
      {/* Banner de bloqueado — muy visible */}
      {isBlocked && (
        <div className="bg-red-500 text-white text-xs font-semibold px-3 py-1.5 rounded-t-xl flex items-center justify-between">
          <span>⚠ Fase bloqueada{route.notes ? ` — ${route.notes}` : ''}</span>
          {canEdit && (
            <button
              disabled={isPending}
              onClick={() => {
                if (!unblocking) { setUnblocking(true); return }
                startTransition(async () => {
                  await unblockPhase(route.id, ot.id)
                  setUnblocking(false)
                })
              }}
              className="ml-3 text-xs font-bold bg-white/20 hover:bg-white/30 disabled:opacity-50 px-2.5 py-0.5 rounded transition-colors"
            >
              {isPending ? 'Desbloqueando...' : unblocking ? '¿Confirmar?' : 'Desbloquear'}
            </button>
          )}
          {unblocking && !isPending && (
            <button
              onClick={() => setUnblocking(false)}
              className="ml-1 text-xs text-white/70 hover:text-white"
            >
              ✕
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
              {elapsed < 60 ? `${elapsed}m en área` : `${Math.floor(elapsed / 60)}h ${elapsed % 60}m en área`}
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

        {/* Badge de repuestos pendientes */}
        {hasPendingParts && (
          <div className="mt-2 inline-flex items-center gap-1 bg-orange-50 border border-orange-200 text-orange-700 text-xs font-medium px-2 py-0.5 rounded-full">
            <span>📦</span> Repuestos pendientes
          </div>
        )}

        {/* Técnicos con controles */}
        {phaseAssignments.length > 0 && (
          <div className="mt-3 space-y-2">
            {phaseAssignments.map(a => {
              const isMine   = a.technician?.id === currentUserId
              const canCtrl  = canControlAny || isMine
              return (
                <TechnicianRow
                  key={a.id}
                  assignment={a}
                  canControlSession={canCtrl && !isBlocked}
                />
              )
            })}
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
        {canEdit && !isBlocked && (
          <div className="mt-3 pt-2.5 border-t border-gray-100 flex gap-2 flex-wrap">
            {!showAssign && (
              <button
                onClick={() => setShowAssign(true)}
                className="text-sm font-medium px-3 py-1.5 bg-blue-50 text-blue-700 hover:bg-blue-100 rounded-lg transition-colors"
              >
                + Técnico
              </button>
            )}
            <button
              onClick={() => setCompleting(true)}
              className="text-sm font-semibold px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors ml-auto"
            >
              ✓ Completar fase
            </button>
          </div>
        )}
      </div>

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

export function TallerBoardClient({
  areas, activeRoutes, assignments, availableTechnicians, canEdit, currentUserId, currentUserRole,
  otIdsWithPendingParts, pendingStartOTs,
}: Props) {
  const blockedCount = activeRoutes.filter(r => r.status === 'blocked').length

  return (
    <div>
      {/* Aviso global si hay fases bloqueadas */}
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

          {/* Columna "Por iniciar" — OTs autorizadas sin ruta activa */}
          {(pendingStartOTs?.length ?? 0) > 0 && (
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

          {areas.map(area => {
            const areaRoutes = activeRoutes.filter(r => r.area_id === area.id)

            return (
              <div key={area.id} className="w-80 shrink-0">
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
    </div>
  )
}
