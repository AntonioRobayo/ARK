export interface QuotationItem {
  id: string
  description: string
  brand: string | null
  reference: string | null
  item_type: string | null
  quantity: number
  unit_price: number
  subtotal: number
  customer_response: string | null
}

const cop = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 })

export const formatCOP = (value: number) => cop.format(Number(value))

/** Second line of an item: kind, brand, reference and quantity. Line totals already include taxes and discounts. */
export function itemMeta(item: QuotationItem, showPrice = true) {
  const quantity = Number(item.quantity)
  return [
    item.item_type === 'service' ? 'Mano de obra' : item.item_type === 'part' ? 'Repuesto' : null,
    item.brand && `Marca: ${item.brand}`,
    item.reference && `Ref: ${item.reference}`,
    quantity !== 1 && (showPrice ? `${quantity} × ${formatCOP(item.unit_price)}` : `Cant. ${quantity}`),
  ].filter(Boolean).join(' · ')
}
