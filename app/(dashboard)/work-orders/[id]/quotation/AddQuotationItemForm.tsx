'use client'

import { useRef, useState, useTransition } from 'react'
import { usePathname, useRouter } from 'next/navigation'
import { addQuotationItem } from './actions'
import { NumberInput } from '@/components/ui/NumberInput'

type InventoryItem = {
  id: string
  name: string
  type: string | null
  sale_price: number | null
  unit_of_measure: string | null
  available: number
  compatible: boolean | null // null = sin datos de compatibilidad registrados
  brand: string | null
  sku: string | null
}

type Props = {
  quotationId: string
  workOrderId: string
  currentTotal: number
  inventoryItems: InventoryItem[]
  vehicleLabel?: string
  findings: { id: string; description: string }[]
  defaultFindingId?: string
}

const ITEM_TYPE_MAP: Record<string, string> = {
  part: 'part',
  consumable: 'part',
  tool: 'other',
  service: 'service',
}

export default function AddQuotationItemForm({ quotationId, workOrderId, currentTotal, inventoryItems, vehicleLabel, findings, defaultFindingId }: Props) {
  const router = useRouter()
  const pathname = usePathname()
  const [findingId, setFindingId] = useState(defaultFindingId ?? '')
  const [query, setQuery] = useState('')
  const [selectedItem, setSelectedItem] = useState<InventoryItem | null>(null)
  const [showDropdown, setShowDropdown] = useState(false)
  const [description, setDescription] = useState('')
  const [brand, setBrand] = useState('')
  const [reference, setReference] = useState('')
  const [itemType, setItemType] = useState('service')
  const [unitPrice, setUnitPrice] = useState(0)
  const [quantity, setQuantity] = useState(1)
  const [taxRate, setTaxRate] = useState(0)
  const [inventoryItemId, setInventoryItemId] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  const formRef = useRef<HTMLFormElement>(null)

  const filtered = query.length >= 1
    ? inventoryItems
        .filter(i => i.name.toLowerCase().includes(query.toLowerCase()))
        .sort((a, b) => {
          // compatible=true primero, luego null (sin datos), luego false
          const rank = (i: InventoryItem) => i.compatible === true ? 0 : i.compatible === null ? 1 : 2
          return rank(a) - rank(b)
        })
        .slice(0, 8)
    : []

  function selectInventoryItem(item: InventoryItem) {
    setSelectedItem(item)
    setInventoryItemId(item.id)
    setDescription(item.name)
    setBrand(item.brand ?? '')
    setReference(item.sku ?? '')
    setUnitPrice(item.sale_price ?? 0)
    setItemType(ITEM_TYPE_MAP[item.type ?? ''] ?? 'part')
    setQuery(item.name)
    setShowDropdown(false)
  }

  function clearSelection() {
    setSelectedItem(null)
    setInventoryItemId(null)
    setQuery('')
    setDescription('')
    setBrand('')
    setReference('')
    setUnitPrice(0)
    setItemType('service')
  }

  function handleSubmit(formData: FormData) {
    startTransition(async () => {
      await addQuotationItem(formData)
      // Reset form
      setSelectedItem(null)
      setInventoryItemId(null)
      setQuery('')
      setDescription('')
      setBrand('')
      setReference('')
      setUnitPrice(0)
      setItemType('service')
      setQuantity(1)
      setTaxRate(0)
      setFindingId('')
      // Drop ?finding= so the next "Cotizar" click preselects again
      if (defaultFindingId) router.replace(pathname, { scroll: false })
    })
  }

  return (
    <div id="agregar-item" className="border-t border-gray-100 pt-4 scroll-mt-20">
      <h3 className="text-xs font-semibold text-gray-600 mb-3">Agregar ítem</h3>
      <form ref={formRef} action={handleSubmit} className="space-y-3">
        <input type="hidden" name="quotation_id" value={quotationId} />
        <input type="hidden" name="work_order_id" value={workOrderId} />
        <input type="hidden" name="current_total" value={currentTotal} />
        {inventoryItemId && <input type="hidden" name="inventory_item_id" value={inventoryItemId} />}

        {/* Inventory search */}
        <div className="relative">
          <label className="block text-xs text-gray-500 mb-1">
            Buscar en inventario (opcional)
            {vehicleLabel && <span className="ml-1 text-gray-400">· vehículo: {vehicleLabel}</span>}
          </label>
          <div className="flex gap-2">
            <input
              type="text"
              value={query}
              onChange={e => { setQuery(e.target.value); setShowDropdown(true) }}
              onFocus={() => query && setShowDropdown(true)}
              onBlur={() => setTimeout(() => setShowDropdown(false), 150)}
              placeholder="Buscar repuesto o insumo..."
              className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-orange-300"
            />
            {selectedItem && (
              <button type="button" onClick={clearSelection} className="text-xs px-2 py-1 border border-gray-200 rounded-lg text-gray-500 hover:text-red-500 whitespace-nowrap">
                ✕ Limpiar
              </button>
            )}
          </div>

          {showDropdown && filtered.length > 0 && (
            <ul className="absolute z-20 w-full mt-1 bg-white border border-gray-200 rounded-lg shadow-lg max-h-56 overflow-y-auto">
              {filtered.map(item => (
                <li key={item.id}>
                  <button
                    type="button"
                    onMouseDown={() => selectInventoryItem(item)}
                    className="w-full text-left px-3 py-2 hover:bg-orange-50 text-sm flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <p className="font-medium text-gray-900">{item.name}</p>
                        {item.compatible === true && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-green-100 text-green-700 whitespace-nowrap">
                            ✓ Compatible
                          </span>
                        )}
                        {item.compatible === false && (
                          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-gray-100 text-gray-400 whitespace-nowrap">
                            Otro vehículo
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-gray-400">{item.type ?? 'repuesto'}</p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-xs font-semibold text-gray-700">
                        {item.sale_price != null ? `$${item.sale_price.toLocaleString('es-CO')}` : '—'}
                      </p>
                      <p className={`text-xs ${item.available <= 0 ? 'text-red-500' : 'text-green-600'}`}>
                        {item.available <= 0 ? 'Sin stock' : `${item.available} disp.`}
                      </p>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}

          {selectedItem && (
            <div className="mt-1.5 flex items-center gap-2 text-xs">
              <span className="text-green-600 font-medium">✓ {selectedItem.name}</span>
              <span className={`${selectedItem.available <= 0 ? 'text-red-500' : 'text-gray-400'}`}>
                · {selectedItem.available <= 0 ? 'Sin stock — se creará reserva forzada' : `${selectedItem.available} en bodega`}
              </span>
            </div>
          )}
        </div>

        {findings.length > 0 && (
          <div>
            <label className="block text-xs text-gray-500 mb-1">Corresponde al hallazgo (opcional)</label>
            <select
              name="finding_id"
              value={findingId}
              onChange={e => setFindingId(e.target.value)}
              className="w-full min-w-0 px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-400"
            >
              <option value="">Ninguno</option>
              {findings.map(f => (
                <option key={f.id} value={f.id}>
                  {f.description.length > 70 ? `${f.description.slice(0, 70)}…` : f.description}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Item fields */}
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <input
              name="description"
              type="text"
              required
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="Descripción del servicio o repuesto"
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-400"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Marca (opcional)</label>
            <input
              name="brand"
              type="text"
              value={brand}
              onChange={e => setBrand(e.target.value)}
              maxLength={80}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-400"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Referencia (opcional)</label>
            <input
              name="reference"
              type="text"
              value={reference}
              onChange={e => setReference(e.target.value)}
              maxLength={80}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-400"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Tipo</label>
            <select
              name="item_type"
              value={itemType}
              onChange={e => setItemType(e.target.value)}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-400"
            >
              <option value="service">Servicio</option>
              <option value="part">Repuesto</option>
              <option value="labor">Mano de obra</option>
              <option value="other">Otro</option>
            </select>
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Cantidad</label>
            <NumberInput decimals={2}
              name="quantity"
              required
              value={quantity}
              onValueChange={v => setQuantity(Number(v))}
              min={0.01}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-400"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">Precio unitario (COP)</label>
            <NumberInput decimals={2}
              name="unit_price"
              emptyValue="0"
              value={unitPrice}
              onValueChange={v => setUnitPrice(Number(v))}
              min={0}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-400"
            />
          </div>
          <div>
            <label className="block text-xs text-gray-500 mb-1">IVA %</label>
            <select
              name="tax_rate"
              value={taxRate}
              onChange={e => setTaxRate(Number(e.target.value))}
              className="w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-400"
            >
              <option value="0">0%</option>
              <option value="5">5%</option>
              <option value="19">19%</option>
            </select>
          </div>
        </div>

        <button
          type="submit"
          disabled={isPending}
          className="w-full py-2 bg-slate-700 text-white text-sm font-medium rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-50"
        >
          {isPending ? 'Agregando...' : '+ Agregar ítem'}
        </button>
      </form>
    </div>
  )
}
