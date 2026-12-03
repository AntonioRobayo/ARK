'use client'

import { useTransition, useState } from 'react'
import { addAssignment, removeAssignment, startAssignment, finishAssignment } from './assignment-actions'

type Area = { id: string; name: string; color: string }
type Technician = { id: string; first_name: string; last_name: string; role: string }
type Assignment = {
  id: string
  status: string
  started_at: string | null
  finished_at: string | null
  notes: string | null
  area: Area | null
  technician: { id: string; first_name: string; last_name: string }
}

interface Props {
  workOrderId: string
  assignments: Assignment[]
  availableTechnicians: Technician[]
  areas: Area[]
  canEdit: boolean
}

const STATUS_LABEL: Record<string, string> = {
  assigned:    'Asignado',
  in_progress: 'En proceso',
  done:        'Finalizado',
}

const STATUS_COLOR: Record<string, string> = {
  assigned:    'text-blue-700 bg-blue-50',
  in_progress: 'text-amber-700 bg-amber-50',
  done:        'text-emerald-700 bg-emerald-50',
}

function FinishModal({ assignmentId, workOrderId, onClose }: { assignmentId: string; workOrderId: string; onClose: () => void }) {
  const [isPending, startTransition] = useTransition()
  return (
    <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
      <div className="bg-white rounded-xl shadow-xl p-6 w-full max-w-sm">
        <h3 className="font-semibold text-gray-900 mb-3">Finalizar trabajo</h3>
        <form onSubmit={e => {
          e.preventDefault()
          const fd = new FormData(e.currentTarget)
          startTransition(async () => {
            await finishAssignment(fd)
            onClose()
          })
        }}>
          <input type="hidden" name="assignment_id" value={assignmentId} />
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
            <button type="button" onClick={onClose} className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-50 rounded-lg transition-colors">
              Cancelar
            </button>
            <button
              type="submit"
              disabled={isPending}
              className="px-4 py-2 text-sm font-medium bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-lg transition-colors"
            >
              {isPending ? 'Guardando...' : 'Finalizar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

export function AssignmentsSection({ workOrderId, assignments, availableTechnicians, areas, canEdit }: Props) {
  const [isPending, startTransition] = useTransition()
  const [showAdd, setShowAdd] = useState(false)
  const [finishingId, setFinishingId] = useState<string | null>(null)

  return (
    <div>
      {/* Assignment list */}
      {assignments.length > 0 && (
        <div className="space-y-2 mb-4">
          {assignments.map(a => (
            <div key={a.id} className="flex items-center gap-3 p-3 bg-gray-50 rounded-lg">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-medium text-gray-900 text-sm">
                    {a.technician.first_name} {a.technician.last_name}
                  </span>
                  {a.area && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-medium px-2 py-0.5 rounded-full" style={{ backgroundColor: a.area.color + '20', color: a.area.color }}>
                      <span className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: a.area.color }} />
                      {a.area.name}
                    </span>
                  )}
                  <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${STATUS_COLOR[a.status] ?? 'text-gray-500 bg-gray-100'}`}>
                    {STATUS_LABEL[a.status] ?? a.status}
                  </span>
                </div>
                {a.notes && <p className="text-xs text-gray-500 mt-0.5 truncate">{a.notes}</p>}
                {a.started_at && (
                  <p className="text-xs text-gray-400 mt-0.5">
                    Inicio: {new Date(a.started_at).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })}
                    {a.finished_at && ` → ${new Date(a.finished_at).toLocaleString('es-CO', { dateStyle: 'short', timeStyle: 'short' })}`}
                  </p>
                )}
              </div>

              {canEdit && (
                <div className="flex gap-1 shrink-0">
                  {a.status === 'assigned' && (
                    <form action={startAssignment}>
                      <input type="hidden" name="assignment_id" value={a.id} />
                      <input type="hidden" name="work_order_id" value={workOrderId} />
                      <button
                        type="submit"
                        className="text-xs font-medium px-2.5 py-1 bg-amber-50 text-amber-700 hover:bg-amber-100 rounded-lg transition-colors"
                      >
                        Iniciar
                      </button>
                    </form>
                  )}
                  {a.status === 'in_progress' && (
                    <button
                      onClick={() => setFinishingId(a.id)}
                      className="text-xs font-medium px-2.5 py-1 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 rounded-lg transition-colors"
                    >
                      Finalizar
                    </button>
                  )}
                  {a.status !== 'done' && (
                    <form action={removeAssignment}>
                      <input type="hidden" name="assignment_id" value={a.id} />
                      <input type="hidden" name="work_order_id" value={workOrderId} />
                      <button
                        type="submit"
                        className="text-xs font-medium px-2 py-1 text-gray-400 hover:text-red-500 rounded-lg transition-colors"
                        title="Quitar asignación"
                      >
                        ✕
                      </button>
                    </form>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Add button */}
      {canEdit && (
        <>
          {!showAdd ? (
            <button
              onClick={() => setShowAdd(true)}
              className="flex items-center gap-1.5 text-sm text-gray-500 hover:text-gray-900 transition-colors"
            >
              <span className="text-lg leading-none">+</span>
              Asignar técnico
            </button>
          ) : (
            <form
              onSubmit={e => {
                e.preventDefault()
                const fd = new FormData(e.currentTarget)
                startTransition(async () => {
                  await addAssignment(fd)
                  setShowAdd(false)
                })
              }}
              className="flex flex-wrap gap-2 items-end"
            >
              <input type="hidden" name="work_order_id" value={workOrderId} />
              <div className="flex-1 min-w-36">
                <label className="block text-xs font-medium text-gray-600 mb-1">Técnico</label>
                <select
                  name="technician_id"
                  required
                  className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-300"
                >
                  <option value="">Seleccionar...</option>
                  {availableTechnicians.map(t => (
                    <option key={t.id} value={t.id}>
                      {t.first_name} {t.last_name}
                    </option>
                  ))}
                </select>
              </div>
              {areas.length > 0 && (
                <div className="flex-1 min-w-28">
                  <label className="block text-xs font-medium text-gray-600 mb-1">Área</label>
                  <select
                    name="area_id"
                    className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-300"
                  >
                    <option value="">Sin área</option>
                    {areas.map(a => (
                      <option key={a.id} value={a.id}>{a.name}</option>
                    ))}
                  </select>
                </div>
              )}
              <div className="flex gap-1.5">
                <button
                  type="submit"
                  disabled={isPending}
                  className="text-sm font-medium px-3 py-1.5 bg-[#FF7316] hover:bg-[#EA580C] disabled:opacity-50 text-white rounded-lg transition-colors"
                >
                  {isPending ? 'Asignando...' : 'Asignar'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowAdd(false)}
                  className="text-sm text-gray-500 hover:text-gray-900 px-2 py-1.5 transition-colors"
                >
                  Cancelar
                </button>
              </div>
            </form>
          )}
        </>
      )}

      {assignments.length === 0 && !showAdd && (
        <p className="text-sm text-gray-400">Sin técnicos asignados.</p>
      )}

      {finishingId && (
        <FinishModal
          assignmentId={finishingId}
          workOrderId={workOrderId}
          onClose={() => setFinishingId(null)}
        />
      )}
    </div>
  )
}
