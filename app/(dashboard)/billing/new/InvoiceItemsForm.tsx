'use client'

import { useState } from 'react'
import { useFormStatus } from 'react-dom'
import { useTranslations } from 'next-intl'
import type { BillableItem } from '@/lib/billable'
import { createInvoice } from './actions'

const money = (v: number) => (v ?? 0).toLocaleString('es-CO', { maximumFractionDigits: 2 })

function SubmitButton({ total, disabled }: { total: number; disabled: boolean }) {
  const { pending } = useFormStatus()
  const t = useTranslations('billing.new')
  return (
    <button type="submit" disabled={disabled || pending}
      className="w-full bg-[#FF7316] hover:bg-[#EA580C] disabled:opacity-50 disabled:cursor-not-allowed text-white font-medium py-3 rounded-lg text-sm transition-colors">
      {pending ? t('submitting') : t('submit', { amount: money(total) })}
    </button>
  )
}

export function InvoiceItemsForm({ workOrderId, items }: { workOrderId: string; items: BillableItem[] }) {
  const t = useTranslations('billing.new')
  const [selected, setSelected] = useState(() => new Set(items.map(i => i.id)))

  const toggle = (id: string) => setSelected(prev => {
    const next = new Set(prev)
    if (!next.delete(id)) next.add(id)
    return next
  })

  const total = Math.round(items.filter(i => selected.has(i.id)).reduce((s, i) => s + i.subtotal, 0) * 100) / 100

  return (
    <form action={createInvoice} className="space-y-5">
      <input type="hidden" name="work_order_id" value={workOrderId} />

      <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-gray-100 bg-gray-50">
          <p className="text-xs font-medium text-gray-500 uppercase">{t('itemsTitle')}</p>
          <p className="text-xs text-gray-400 mt-0.5">{t('itemsHint')}</p>
        </div>
        <ul>
          {items.map(item => (
            <li key={item.id} className="border-b border-gray-50">
              <label className="flex items-start gap-3 px-4 py-3 cursor-pointer select-none">
                <input type="checkbox" name="item_ids" value={item.id}
                  checked={selected.has(item.id)} onChange={() => toggle(item.id)}
                  className="mt-0.5 w-4 h-4 shrink-0" />
                <span className="flex-1 min-w-0">
                  <span className="block text-sm text-gray-700 break-words">{item.description}</span>
                  <span className="block text-xs text-gray-400">
                    {item.quantity} × ${money(item.unit_price)}
                    {item.discount_pct ? ` · -${item.discount_pct}%` : ''}
                    {item.tax_rate_snapshot ? ` · ${t('tax')} ${item.tax_rate_snapshot}%` : ''}
                    {` · ${item.quotationNumber}`}
                  </span>
                </span>
                <span className="text-sm font-medium text-gray-800 shrink-0">${money(item.subtotal)}</span>
              </label>
            </li>
          ))}
        </ul>
        <div className="px-4 py-3 bg-gray-50 flex justify-end text-sm">
          <span className="font-bold text-gray-900">{t('total', { amount: money(total) })}</span>
        </div>
      </div>

      <div className="bg-white border border-gray-200 rounded-xl p-4 space-y-4">
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">{t('dueDate')}</label>
          <input name="due_at" type="date"
            className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-400" />
        </div>
        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">{t('notes')}</label>
          <textarea name="notes" rows={2}
            className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-400 resize-none"
            placeholder={t('notesPlaceholder')} />
        </div>
      </div>

      <SubmitButton total={total} disabled={selected.size === 0} />
    </form>
  )
}
