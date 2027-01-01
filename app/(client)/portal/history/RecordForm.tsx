'use client'

import { useActionState, useState, startTransition } from 'react'
import { saveServiceRecord, deleteServiceRecord } from './actions'
import type { OwnedVehicle } from './owned'

interface Item {
  key: number
  description: string
  brand: string
  reference: string
  quantity: string
  cost: string
}

export interface RecordValues {
  vehicle_id: string
  performed_at: string
  title: string
  shop_name: string
  mileage: string
  total_cost: string
  notes: string
  items: Omit<Item, 'key'>[]
}

const field = 'w-full min-w-0 px-3 py-2 border border-gray-300 rounded-xl text-sm bg-white focus:outline-none focus:ring-2 focus:ring-orange-300'
const emptyItem = { description: '', brand: '', reference: '', quantity: '', cost: '' }

export function RecordForm({
  recordId,
  vehicles,
  initial,
}: {
  recordId: string | null
  vehicles: OwnedVehicle[]
  initial: RecordValues
}) {
  const [state, action, pending] = useActionState(saveServiceRecord.bind(null, recordId), { error: null })
  const [items, setItems] = useState<Item[]>(() => initial.items.map((item, key) => ({ ...item, key })))

  const addItem = () =>
    setItems((prev) => [...prev, { ...emptyItem, key: prev.length ? prev[prev.length - 1].key + 1 : 0 }])
  const removeItem = (key: number) => setItems((prev) => prev.filter((item) => item.key !== key))

  return (
    <>
      <form
        // onSubmit keeps what was typed when the server returns a validation error
        onSubmit={(e) => {
          e.preventDefault()
          const data = new FormData(e.currentTarget)
          startTransition(() => action(data))
        }}
        className="space-y-5"
      >
        <div className="rounded-2xl border border-gray-200 bg-white p-5 grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label className="block sm:col-span-2">
            <span className="block text-sm text-gray-500 mb-1">Vehículo</span>
            <select name="vehicle_id" defaultValue={initial.vehicle_id} className={field}>
              {vehicles.map((v) => (
                <option key={v.id} value={v.id}>{v.plate?.toUpperCase()} · {v.brand} {v.model}</option>
              ))}
            </select>
          </label>
          <label className="block sm:col-span-2">
            <span className="block text-sm text-gray-500 mb-1">¿Qué se le hizo? *</span>
            <input name="title" required maxLength={200} defaultValue={initial.title} placeholder="ej. Cambio de aceite y refrigerante" className={field} />
          </label>
          <label className="block min-w-0">
            <span className="block text-sm text-gray-500 mb-1">Fecha *</span>
            <input name="performed_at" type="date" required defaultValue={initial.performed_at} className={field} />
          </label>
          <label className="block">
            <span className="block text-sm text-gray-500 mb-1">Taller o lugar</span>
            <input name="shop_name" maxLength={200} defaultValue={initial.shop_name} placeholder="ej. Servicentro La 80" className={field} />
          </label>
          <label className="block">
            <span className="block text-sm text-gray-500 mb-1">Kilometraje</span>
            <input name="mileage" type="number" min="1" step="1" inputMode="numeric" defaultValue={initial.mileage} className={field} />
          </label>
          <label className="block">
            <span className="block text-sm text-gray-500 mb-1">Costo total</span>
            <input name="total_cost" type="number" min="0" step="any" inputMode="decimal" defaultValue={initial.total_cost} className={field} />
          </label>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <h2 className="font-bold text-gray-900 text-base">Detalle por ítem</h2>
          <p className="text-xs text-gray-500 mt-1 mb-3">
            Opcional. Anota cada repuesto, líquido o servicio para encontrarlo después.
          </p>
          <div className="space-y-3">
            {items.map((item, i) => (
              <div key={item.key} className="rounded-xl border border-gray-200 bg-gray-50 p-3">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Ítem {i + 1}</span>
                  <button type="button" onClick={() => removeItem(item.key)} className="text-xs font-medium text-red-600">
                    Quitar
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input name="item_description" aria-label="Descripción" placeholder="Descripción (ej. Líquido refrigerante)" maxLength={200} defaultValue={item.description} className={`${field} col-span-2`} />
                  <input name="item_brand" aria-label="Marca" placeholder="Marca" maxLength={200} defaultValue={item.brand} className={field} />
                  <input name="item_reference" aria-label="Referencia" placeholder="Referencia" maxLength={200} defaultValue={item.reference} className={field} />
                  <input name="item_quantity" aria-label="Cantidad" placeholder="Cantidad" type="number" min="0" step="any" inputMode="decimal" defaultValue={item.quantity} className={field} />
                  <input name="item_cost" aria-label="Valor unitario" placeholder="Valor unitario" type="number" min="0" step="any" inputMode="decimal" defaultValue={item.cost} className={field} />
                </div>
              </div>
            ))}
          </div>
          <button type="button" onClick={addItem} className="mt-3 w-full py-2 rounded-xl border-2 border-dashed border-gray-300 text-sm font-semibold text-gray-600 hover:border-orange-300">
            + Agregar ítem
          </button>
        </div>

        <label className="block rounded-2xl border border-gray-200 bg-white p-5">
          <span className="block text-sm text-gray-500 mb-1">Notas</span>
          <textarea name="notes" rows={3} maxLength={2000} defaultValue={initial.notes} className={field} />
        </label>

        {state.error && <p className="text-sm text-red-600" role="alert">{state.error}</p>}

        <button type="submit" disabled={pending} className="w-full py-3 rounded-xl text-sm font-semibold text-white disabled:opacity-60" style={{ backgroundColor: '#FF7316' }}>
          {pending ? 'Guardando…' : 'Guardar registro'}
        </button>
      </form>

      {recordId && (
        <form
          action={deleteServiceRecord.bind(null, recordId)}
          onSubmit={(e) => { if (!confirm('¿Borrar este registro? No se puede deshacer.')) e.preventDefault() }}
          className="mt-4 text-center"
        >
          <button type="submit" className="text-sm font-medium text-red-600">Borrar registro</button>
        </form>
      )}
    </>
  )
}
