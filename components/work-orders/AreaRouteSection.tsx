'use client'

import { useRef, useState, useOptimistic, useTransition } from 'react'
import {
  addAreaPhase,
  removeAreaPhase,
  assignTechnicianToPhase,
  updatePhaseStatus,
} from '@/app/(dashboard)/work-orders/[id]/area-route-actions'
import { pauseWorkSession, startPhaseWorkSession } from '@/app/(dashboard)/taller/work-session-actions'

import { PhaseTimeLog, type WorkSessionEntry } from './PhaseTimeLog'

const STATUS_LABEL: Record<string, string> = {
  pending: 'Pendiente',
  in_progress: 'En proceso',
  completed: 'Completado',
  skipped: 'Omitido',
}

const STATUS_COLOR: Record<string, string> = {
  pending: 'bg-gray-100 text-gray-500',
  in_progress: 'bg-blue-50 text-blue-600',
  completed: 'bg-emerald-50 text-emerald-600',
  skipped: 'bg-amber-50 text-amber-500',
}

export interface AreaPhase {
  id: string
  phase_order: number
  status: string
  area_id: string
  area: { name: string; color: string | null } | null
  assigned_to_id: string | null
  assigned_to: { first_name: string; last_name: string | null } | null
  started_at: string | null
  completed_at: string | null
}

export interface WorkshopArea {
  id: string
  name: string
  color: string | null
}

export interface TenantUser {
  id: string
  first_name: string
  last_name: string | null
}

interface Props {
  otId: string
  otNumber: string
  phases: AreaPhase[]
  areas: WorkshopArea[]
  users: TenantUser[]
  activeSessionByArea?: Record<string, { assignmentId: string; sessionId: string }>
  sessionsByArea?: Record<string, WorkSessionEntry[]>
}

export function AreaRouteSection({ otId, otNumber, phases, areas, users, activeSessionByArea = {}, sessionsByArea = {} }: Props) {
  const technicianNames = Object.fromEntries(users.map(u => [u.id, `${u.first_name} ${u.last_name ?? ''}`.trim()]))
  const addFormRef = useRef<HTMLFormElement>(null)
  const [isPending, startTransition] = useTransition()
  const [optimisticPhases, applyOptimistic] = useOptimistic(
    phases,
    (state, { phaseId, status }: { phaseId: string; status: string }) =>
      state.map(p => p.id === phaseId ? { ...p, status } : p),
  )

  // Timer buttons switch on click; React restores the server value if the action fails
  const [runningByArea, setRunning] = useOptimistic(
    activeSessionByArea,
    (state, { areaId, running }: { areaId: string; running: boolean }) => {
      const next = { ...state }
      if (running) next[areaId] = { assignmentId: '', sessionId: '' }
      else delete next[areaId]
      return next
    },
  )
  const [timerError, setTimerError] = useState<string | null>(null)

  function toggleTimer(areaId: string, running: boolean, action: () => Promise<{ error?: string } | void>) {
    setTimerError(null)
    startTransition(async () => {
      setRunning({ areaId, running })
      const result = await action()
      if (result?.error) setTimerError('No se pudo actualizar el temporizador.')
    })
  }

  const usedAreaIds = new Set(optimisticPhases.map(p => p.area_id))
  const availableAreas = areas.filter(a => !usedAreaIds.has(a.id))

  function handleStatusChange(phaseId: string, status: string, formData: FormData) {
    startTransition(async () => {
      applyOptimistic({ phaseId, status })
      await updatePhaseStatus(formData)
    })
  }

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4">
      <div className="flex items-center justify-between mb-3">
        <p className="text-xs font-medium text-gray-400 uppercase tracking-wide">Ruta por áreas</p>
        <span className="text-xs text-gray-400">{phases.length} fase{phases.length !== 1 ? 's' : ''}</span>
      </div>

      {timerError && <p className="mb-2 text-xs text-red-600">{timerError}</p>}

      {/* Lista de fases */}
      {phases.length > 0 ? (
        <div className="space-y-2 mb-4">
          {optimisticPhases.map((phase, idx) => (
            <div key={phase.id} className="border border-gray-100 rounded-lg p-3 bg-gray-50">
              <div className="flex items-start gap-2.5">
                {/* Número de orden */}
                <span className="flex-shrink-0 w-5 h-5 rounded-full bg-gray-200 text-gray-500 text-xs font-bold flex items-center justify-center mt-0.5">
                  {idx + 1}
                </span>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    {/* Color dot + nombre de área */}
                    <div className="flex items-center gap-1.5">
                      {phase.area?.color && (
                        <span
                          className="w-2.5 h-2.5 rounded-full flex-shrink-0"
                          style={{ backgroundColor: phase.area.color }}
                        />
                      )}
                      <span className="text-sm font-medium text-gray-800">
                        {phase.area?.name ?? 'Área desconocida'}
                      </span>
                    </div>

                    {/* Badge de estado */}
                    <span className={`text-xs px-1.5 py-0.5 rounded font-medium ${STATUS_COLOR[phase.status] ?? 'bg-gray-100 text-gray-500'}`}>
                      {STATUS_LABEL[phase.status] ?? phase.status}
                    </span>
                  </div>

                  {/* Técnico asignado */}
                  <div className="mt-2">
                    <form action={assignTechnicianToPhase} className="flex items-center gap-2">
                      <input type="hidden" name="phase_id" value={phase.id} />
                      <input type="hidden" name="work_order_id" value={otId} />
                      <select
                        key={phase.id + (phase.assigned_to_id ?? '')}
                        name="technician_id"
                        defaultValue={phase.assigned_to_id ?? ''}
                        onChange={e => {
                          const form = e.currentTarget.form
                          if (form) form.requestSubmit()
                        }}
                        className="text-xs border border-gray-200 rounded-lg px-2 py-1.5 focus:outline-none focus:ring-2 focus:ring-slate-400 bg-white"
                      >
                        <option value="">Sin asignar</option>
                        {users.map(u => (
                          <option key={u.id} value={u.id}>
                            {u.first_name} {u.last_name ?? ''}
                          </option>
                        ))}
                      </select>
                    </form>
                  </div>

                  {/* Botones de estado */}
                  <div className="mt-2 flex items-center gap-2 flex-wrap">
                    {phase.status === 'pending' && (
                      <>
                        <form action={(fd) => handleStatusChange(phase.id, 'in_progress', fd)}>
                          <input type="hidden" name="phase_id" value={phase.id} />
                          <input type="hidden" name="work_order_id" value={otId} />
                          <input type="hidden" name="area_id" value={phase.area_id} />
                          <input type="hidden" name="status" value="in_progress" />
                          <input type="hidden" name="assigned_to_id" value={phase.assigned_to_id ?? ''} />
                          <input type="hidden" name="ot_number" value={otNumber} />
                          <input type="hidden" name="area_name" value={phase.area?.name ?? ''} />
                          <button type="submit" disabled={isPending}
                            className="text-xs px-2.5 py-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-lg font-medium transition-colors">
                            Iniciar
                          </button>
                        </form>
                        <form action={(fd) => handleStatusChange(phase.id, 'skipped', fd)}>
                          <input type="hidden" name="phase_id" value={phase.id} />
                          <input type="hidden" name="work_order_id" value={otId} />
                          <input type="hidden" name="status" value="skipped" />
                          <input type="hidden" name="assigned_to_id" value={phase.assigned_to_id ?? ''} />
                          <input type="hidden" name="ot_number" value={otNumber} />
                          <input type="hidden" name="area_name" value={phase.area?.name ?? ''} />
                          <button type="submit" disabled={isPending}
                            className="text-xs px-2.5 py-1 border border-gray-200 text-gray-500 hover:bg-gray-100 disabled:opacity-60 rounded-lg transition-colors">
                            Omitir
                          </button>
                        </form>
                        <form action={removeAreaPhase}>
                          <input type="hidden" name="phase_id" value={phase.id} />
                          <input type="hidden" name="work_order_id" value={otId} />
                          <button type="submit" disabled={isPending}
                            className="text-xs px-2 py-1 text-red-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-60 rounded-lg transition-colors">
                            ✕
                          </button>
                        </form>
                      </>
                    )}
                    {phase.status === 'in_progress' && (
                      <>
                        <form action={(fd) => handleStatusChange(phase.id, 'completed', fd)}>
                          <input type="hidden" name="phase_id" value={phase.id} />
                          <input type="hidden" name="work_order_id" value={otId} />
                          <input type="hidden" name="status" value="completed" />
                          <input type="hidden" name="assigned_to_id" value={phase.assigned_to_id ?? ''} />
                          <input type="hidden" name="ot_number" value={otNumber} />
                          <input type="hidden" name="area_name" value={phase.area?.name ?? ''} />
                          <button type="submit" disabled={isPending}
                            className="text-xs px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white rounded-lg font-medium transition-colors">
                            Completar
                          </button>
                        </form>
                        {!runningByArea[phase.area_id] && phase.assigned_to_id && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => toggleTimer(phase.area_id, true, () => startPhaseWorkSession(phase.id))}
                            className="text-xs px-2.5 py-1 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white rounded-lg font-medium transition-colors"
                          >
                            ▶ Iniciar
                          </button>
                        )}
                        {runningByArea[phase.area_id] && (
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => {
                              const session = activeSessionByArea[phase.area_id]
                              if (!session) return
                              toggleTimer(phase.area_id, false, () => pauseWorkSession(session.sessionId))
                            }}
                            className="text-xs px-2.5 py-1 border border-amber-200 text-amber-600 hover:bg-amber-50 disabled:opacity-60 rounded-lg transition-colors"
                          >
                            ⏸ Pausar
                          </button>
                        )}
                      </>
                    )}
                    {phase.started_at && (
                      <span className="text-xs text-gray-300">
                        {phase.status === 'completed' ? 'Completado' : 'Disponible desde'}{' '}
                        {new Date(phase.completed_at ?? phase.started_at!).toLocaleDateString('es-CO', {
                          day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
                        })}
                      </span>
                    )}
                  </div>

                  <PhaseTimeLog sessions={sessionsByArea[phase.area_id] ?? []} technicianNames={technicianNames} />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-gray-400 py-1 mb-4">Sin áreas asignadas a esta OT.</p>
      )}

      {/* Agregar área */}
      {availableAreas.length > 0 && (
        <form ref={addFormRef} action={addAreaPhase} className="border-t border-gray-100 pt-3 flex items-center gap-2">
          <input type="hidden" name="work_order_id" value={otId} />
          <select
            name="area_id"
            required
            className="flex-1 text-sm border border-gray-200 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-slate-400 bg-white"
          >
            <option value="">Seleccionar área…</option>
            {availableAreas.map(a => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="text-sm bg-slate-800 hover:bg-slate-700 text-white font-medium px-3 py-2 rounded-lg transition-colors whitespace-nowrap"
          >
            + Agregar
          </button>
        </form>
      )}
      {availableAreas.length === 0 && areas.length > 0 && phases.length > 0 && (
        <p className="text-xs text-gray-300 border-t border-gray-100 pt-3">
          Todas las áreas ya están en la ruta.
        </p>
      )}
      {areas.length === 0 && (
        <p className="text-xs text-gray-400 border-t border-gray-100 pt-3">
          No hay áreas configuradas.{' '}
          <a href="/settings/areas" className="underline hover:text-gray-600">Configurar áreas →</a>
        </p>
      )}
    </div>
  )
}
