import Link from 'next/link'
import { updateItem, addCompatibility, removeCompatibility } from './actions'

const CURRENCY_SYMBOL: Record<string, string> = { COP: '$', USD: '$', EUR: '€', BRL: 'R$' }

function formatPrice(amount: number | null, currency = 'COP') {
  if (amount === null) return '—'
  return `${CURRENCY_SYMBOL[currency] ?? '$'}${amount.toLocaleString('es-CO')}`
}

function formatDate(ts: string) {
  return new Intl.DateTimeFormat('es-CO', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  }).format(new Date(ts))
}

const MOVEMENT_LABEL: Record<string, string> = {
  adjustment: 'Ajuste',
  purchase: 'Compra',
  sale: 'Venta',
  dispatch: 'Despacho OT',
  return: 'Devolución',
  initial: 'Stock inicial',
  reservation: 'Reserva',
}

type Props = {
  item: {
    id: string
    name: string
    sku: string | null
    brand: string | null
    internal_code: string | null
    barcode: string | null
    type: string | null
    unit_of_measure: string | null
    sale_price: number | null
    cost_price: number | null
    min_stock: number | null
    description: string | null
    is_active: boolean
    created_at: string
  }
  stock: { quantity_on_hand: number; quantity_reserved: number; bin_location: string | null } | null
  movements: Array<{ id: string; type: string; quantity: number; reason: string | null; created_at: string }>
  compatibility: Array<{ id: string; brand: string; model: string | null; year_from: number | null; year_to: number | null; notes: string | null }>
  readOnly?: boolean
}

export default function InventoryDetailClient({ item, stock, movements, compatibility, readOnly = false }: Props) {
  const onHand = stock?.quantity_on_hand ?? 0
  const reserved = stock?.quantity_reserved ?? 0
  const available = onHand - reserved
  const minStock = item.min_stock ?? 0
  const isLow = onHand <= minStock && minStock > 0

  return (
    <div className="max-w-2xl space-y-6">
      {/* Header */}
      <div className="flex items-center gap-4">
        <Link href="/inventory" className="text-gray-400 hover:text-gray-600 text-sm">← Inventario</Link>
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-gray-900">{item.name}</h1>
          {(item.brand || item.sku) && (
            <p className="text-sm text-gray-400 mt-0.5">
              {[item.brand, item.sku && `SKU: ${item.sku}`].filter(Boolean).join(' · ')}
            </p>
          )}
        </div>
        <span className={`text-xs font-medium px-2 py-1 rounded-full ${item.is_active ? 'bg-green-50 text-green-700' : 'bg-gray-100 text-gray-500'}`}>
          {item.is_active ? 'Activo' : 'Inactivo'}
        </span>
      </div>

      {/* Stock summary */}
      <div className={`border rounded-xl p-5 ${isLow ? 'bg-orange-50 border-orange-200' : 'bg-white border-gray-200'}`}>
        <h2 className="text-sm font-semibold text-gray-700 mb-3">Stock actual</h2>
        <div className="grid grid-cols-3 gap-4 text-center">
          <div>
            <p className={`text-3xl font-bold ${isLow ? 'text-orange-600' : 'text-gray-900'}`}>{onHand}</p>
            <p className="text-xs text-gray-500 mt-1">En bodega</p>
          </div>
          <div>
            <p className="text-3xl font-bold text-slate-600">{reserved}</p>
            <p className="text-xs text-gray-500 mt-1">Reservado</p>
          </div>
          <div>
            <p className={`text-3xl font-bold ${available <= 0 ? 'text-red-600' : 'text-green-600'}`}>{available}</p>
            <p className="text-xs text-gray-500 mt-1">Disponible</p>
          </div>
        </div>
        {isLow && (
          <p className="text-xs text-orange-600 mt-3 font-medium">
            ⚠ Stock bajo el mínimo ({minStock} unidades)
          </p>
        )}
        {stock?.bin_location && (
          <p className="text-xs text-gray-500 mt-2">📍 Ubicación: {stock.bin_location}</p>
        )}
      </div>

      {/* Solo consulta */}
      {readOnly && (
        <div className="bg-white border border-gray-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide mb-4">Detalle</h2>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
            {[
              ['Precio de venta', formatPrice(item.sale_price)],
              ['Unidad', item.unit_of_measure ?? 'und'],
              ['Código interno', item.internal_code],
              ['SKU', item.sku],
              ['Código de barras', item.barcode],
              ['Stock mínimo', item.min_stock != null ? String(item.min_stock) : null],
            ].map(([label, value]) => (
              <div key={label as string}>
                <dt className="text-xs text-gray-400">{label}</dt>
                <dd className="text-gray-800 font-medium">{value || '—'}</dd>
              </div>
            ))}
          </dl>
          {item.description && <p className="text-sm text-gray-600 mt-4">{item.description}</p>}
        </div>
      )}

      {/* Edit form */}
      {!readOnly && (
      <form action={updateItem} className="space-y-5">
        <input type="hidden" name="item_id" value={item.id} />

        <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide">General</h2>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Nombre *</label>
            <input
              name="name"
              required
              defaultValue={item.name}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Marca</label>
            <input
              name="brand"
              defaultValue={item.brand ?? ''}
              maxLength={80}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">SKU</label>
              <input
                name="sku"
                defaultValue={item.sku ?? ''}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Código interno</label>
              <input
                name="internal_code"
                defaultValue={item.internal_code ?? ''}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Código de barras</label>
              <input
                name="barcode"
                defaultValue={item.barcode ?? ''}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Unidad</label>
              <input
                name="unit"
                defaultValue={item.unit_of_measure ?? 'und'}
                readOnly
                className="w-full border border-gray-100 rounded-lg px-3 py-2 text-sm bg-gray-50 text-gray-500"
              />
            </div>
          </div>

          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Descripción</label>
            <textarea
              name="description"
              rows={2}
              defaultValue={item.description ?? ''}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300 resize-none"
            />
          </div>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide">Precios</h2>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Precio de venta</label>
              <input
                type="number"
                name="sale_price"
                min="0"
                step="0.01"
                defaultValue={item.sale_price ?? 0}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300"
              />
            </div>
            <div>
              <label className="block text-sm font-medium text-gray-700 mb-1">Costo</label>
              <input
                type="number"
                name="cost_price"
                min="0"
                step="0.01"
                defaultValue={item.cost_price ?? 0}
                className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300"
              />
            </div>
          </div>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-5 space-y-4">
          <h2 className="text-sm font-semibold text-gray-500 uppercase tracking-wide">Stock</h2>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Stock mínimo (alerta)</label>
            <input
              type="number"
              name="min_stock"
              min="0"
              step="1"
              defaultValue={item.min_stock ?? 0}
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          </div>
        </div>

        <button
          type="submit"
          className="w-full bg-[#FF7316] hover:bg-[#EA580C] text-white font-medium py-2.5 rounded-lg transition-colors text-sm"
        >
          Guardar cambios
        </button>
      </form>
      )}

      {/* Compatibility */}
      <div className="bg-white border border-gray-200 rounded-xl p-5">
        <h2 className="text-sm font-semibold text-gray-700 mb-4">Compatibilidad de vehículos</h2>
        {compatibility.length > 0 ? (
          <ul className="space-y-2 mb-4">
            {compatibility.map(c => (
              <li key={c.id} className="flex items-center justify-between text-sm">
                <span className="text-gray-700">
                  {c.brand}{c.model ? ` ${c.model}` : ''}
                  {(c.year_from || c.year_to) && (
                    <span className="text-gray-400"> ({c.year_from ?? '?'}–{c.year_to ?? 'hoy'})</span>
                  )}
                  {c.notes && <span className="text-gray-400 ml-2">— {c.notes}</span>}
                </span>
                {!readOnly && (
                  <form action={removeCompatibility.bind(null, c.id, item.id)}>
                    <button type="submit" className="text-xs text-red-400 hover:text-red-600">Eliminar</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-gray-400 mb-4">Sin compatibilidades registradas.</p>
        )}

        {!readOnly && (
        <form action={addCompatibility} className="space-y-2">
          <input type="hidden" name="item_id" value={item.id} />
          <div className="grid grid-cols-2 gap-2">
            <input name="brand" required placeholder="Marca *" className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-slate-300" />
            <input name="model" placeholder="Modelo" className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-slate-300" />
            <input name="year_from" type="number" placeholder="Año desde" className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-slate-300" />
            <input name="year_to" type="number" placeholder="Año hasta" className="border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-slate-300" />
          </div>
          <input name="notes" placeholder="Notas (opcional)" className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-1 focus:ring-slate-300" />
          <button type="submit" className="text-sm text-slate-600 hover:text-slate-800 border border-gray-200 px-3 py-1.5 rounded-lg">
            + Agregar compatibilidad
          </button>
        </form>
        )}
      </div>

      {/* Movement history */}
      {movements.length > 0 && (
        <div className="bg-white border border-gray-200 rounded-xl p-5">
          <h2 className="text-sm font-semibold text-gray-700 mb-4">Últimos movimientos</h2>
          <div className="space-y-2">
            {movements.map(m => (
              <div key={m.id} className="flex items-center justify-between text-sm">
                <div>
                  <span className={`font-medium ${m.quantity > 0 ? 'text-green-600' : 'text-red-600'}`}>
                    {m.quantity > 0 ? '+' : ''}{m.quantity}
                  </span>
                  <span className="text-gray-600 ml-2">{MOVEMENT_LABEL[m.type] ?? m.type}</span>
                  {m.reason && <span className="text-gray-400 ml-2">— {m.reason}</span>}
                </div>
                <span className="text-xs text-gray-400">{formatDate(m.created_at)}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <p className="text-xs text-gray-400 text-center pb-4">Creado: {formatDate(item.created_at)}</p>
    </div>
  )
}
