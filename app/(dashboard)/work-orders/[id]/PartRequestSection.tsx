'use client'

import { useState, useTransition, useRef } from 'react'
import { requestPart } from './part-request-actions'

interface InventoryItem {
  id: string
  name: string
  internal_code: string | null
  unit_of_measure: string
}

interface PartRequest {
  id: string
  quantity: number
  item_name_free: string | null
  status: string
  notes: string | null
  created_at: string
  inventory_item: InventoryItem | null
  requester_name: string | null
}

interface Assignment {
  id: string
  area_name: string | null
}

interface Props {
  workOrderId: string
  pendingRequests: PartRequest[]
  inventoryItems: InventoryItem[]
  assignments: Assignment[]
  currentRole: string
}

const STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  pending:    { label: 'Pendiente',   cls: 'text-amber-600 bg-amber-50' },
  dispatched: { label: 'Despachado',  cls: 'text-emerald-600 bg-emerald-50' },
  rejected:   { label: 'Rechazado',   cls: 'text-red-600 bg-red-50' },
}

export function PartRequestSection({ workOrderId, pendingRequests, inventoryItems, assignments, currentRole }: Props) {
  const [open, setOpen] = useState(false)
  const [mode, setMode] = useState<'catalog' | 'free'>('catalog')
  const [search, setSearch] = useState('')
  const [selectedItem, setSelectedItem] = useState<InventoryItem | null>(null)
  const [isPending, startTransition] = useTransition()
  const formRef = useRef<HTMLFormElement>(null)

  const filtered = search.length >= 2
    ? inventoryItems.filter(i =>
        i.name.toLowerCase().includes(search.toLowerCase()) ||
        (i.internal_code?.toLowerCase().includes(search.toLowerCase()))
      ).slice(0, 8)
    : []

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    startTransition(async () => {
      await requestPart(fd)
      formRef.current?.reset()
      setSearch('')
      setSelectedItem(null)
      setOpen(false)
    })
  }

  const canRequest = ['mechanic', 'technical_lead', 'shop_manager', 'owner', 'admin', 'receptionist'].includes(currentRole)

  if (!canRequest && pendingRequests.length === 0) return null

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-4">
      <div className="flex items-center justify-between mb-3">
        <p className="text-xs font-medium text-gray-400 uppercase tracking-wide">
          Solicitudes de repuesto
          {pendingRequests.length > 0 && (
            <span className="ml-1.5 text-amber-500 font-semibold">{pendingRequests.length}</span>
          )}
        </p>
        {canRequest && (
          <button
            onClick={() => setOpen(v => !v)}
            className="text-xs text-slate-600 hover:text-slate-800 font-medium border border-gray-200 px-2.5 py-1 rounded-lg hover:bg-gray-50 transition-colors"
          >
            {open ? 'Cancelar' : '+ Solicitar'}
          </button>
        )}
      </div>

      {/* Existing requests */}
      {pendingRequests.length > 0 && (
        <div className="space-y-1.5 mb-3">
          {pendingRequests.map(pr => {
            const s = STATUS_LABEL[pr.status] ?? { label: pr.status, cls: 'text-gray-500 bg-gray-50' }
            const displayName = pr.inventory_item?.name ?? pr.item_name_free ?? 'repuesto'
            return (
              <div key={pr.id} className="flex items-center gap-2 text-sm">
                <span className={`text-xs font-medium px-1.5 py-0.5 rounded ${s.cls}`}>{s.label}</span>
                <span className="text-gray-700 flex-1 truncate">{displayName}</span>
                <span className="text-gray-400 text-xs shrink-0">× {pr.quantity}</span>
              </div>
            )
          })}
        </div>
      )}

      {/* Request form */}
      {open && (
        <form ref={formRef} onSubmit={handleSubmit} className="border-t border-gray-100 pt-3 space-y-3">
          <input type="hidden" name="work_order_id" value={workOrderId} />

          {/* Mode toggle */}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => { setMode('catalog'); setSelectedItem(null); setSearch('') }}
              className={`text-xs font-medium px-2.5 py-1 rounded-lg border transition-colors ${
                mode === 'catalog' ? 'bg-slate-800 text-white border-slate-800' : 'border-gray-200 text-gray-500 hover:bg-gray-50'
              }`}
            >
              Del catálogo
            </button>
            <button
              type="button"
              onClick={() => { setMode('free'); setSelectedItem(null); setSearch('') }}
              className={`text-xs font-medium px-2.5 py-1 rounded-lg border transition-colors ${
                mode === 'free' ? 'bg-slate-800 text-white border-slate-800' : 'border-gray-200 text-gray-500 hover:bg-gray-50'
              }`}
            >
              Texto libre
            </button>
          </div>

          {mode === 'catalog' ? (
            <div className="relative">
              <input
                type="text"
                placeholder="Buscar por nombre o código..."
                value={selectedItem ? selectedItem.name : search}
                onChange={e => { setSearch(e.target.value); setSelectedItem(null) }}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300"
              />
              {selectedItem && (
                <input type="hidden" name="item_id" value={selectedItem.id} />
              )}
              {filtered.length > 0 && !selectedItem && (
                <div className="absolute top-full left-0 right-0 mt-1 bg-white border border-gray-200 rounded-lg shadow-lg z-10 max-h-48 overflow-y-auto">
                  {filtered.map(item => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => { setSelectedItem(item); setSearch(item.name) }}
                      className="w-full text-left px-3 py-2 hover:bg-gray-50 text-sm transition-colors"
                    >
                      <span className="font-medium text-gray-900">{item.name}</span>
                      {item.internal_code && (
                        <span className="ml-2 text-xs text-gray-400 font-mono">{item.internal_code}</span>
                      )}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <input
              type="text"
              name="item_name_free"
              placeholder="Nombre del repuesto..."
              required
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          )}

          <div className="flex gap-2">
            <div className="w-20">
              <input
                type="number"
                name="quantity"
                defaultValue={1}
                min={1}
                step={0.01}
                required
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300"
              />
            </div>
            {assignments.length > 0 && (
              <select
                name="ot_assignment_id"
                className="flex-1 border border-gray-200 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-300"
              >
                <option value="">Sin asignación</option>
                {assignments.map(a => (
                  <option key={a.id} value={a.id}>{a.area_name ?? 'Área sin nombre'}</option>
                ))}
              </select>
            )}
          </div>

          <input
            type="text"
            name="notes"
            placeholder="Notas (opcional)"
            className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300"
          />

          <button
            type="submit"
            disabled={isPending || (mode === 'catalog' && !selectedItem)}
            className="w-full bg-slate-800 hover:bg-slate-700 text-white text-sm font-medium py-2 rounded-lg transition-colors disabled:opacity-50"
          >
            {isPending ? 'Enviando…' : 'Enviar solicitud'}
          </button>
        </form>
      )}

      {pendingRequests.length === 0 && !open && (
        <p className="text-xs text-gray-400">Sin solicitudes activas</p>
      )}
    </div>
  )
}
