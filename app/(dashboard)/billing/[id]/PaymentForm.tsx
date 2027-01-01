'use client'

import { useActionState } from 'react'
import { useTranslations } from 'next-intl'
import { MoneyInput } from '@/components/ui/MoneyInput'
import { recordPayment, type PaymentState } from './actions'

interface Option { id: string; name: string }

const FIELD = 'w-full px-3 py-2 border border-gray-300 rounded-lg text-sm bg-white focus:outline-none focus:ring-2 focus:ring-slate-400'

export function PaymentForm({ invoiceId, balance, paymentMethods, cashRegisters, hasOpenSession }: {
  invoiceId: string
  balance: number
  paymentMethods: Option[]
  cashRegisters: Option[]
  hasOpenSession: boolean
}) {
  const t = useTranslations('billing.detail')
  const [state, action, pending] = useActionState<PaymentState, FormData>(recordPayment, {})

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="invoice_id" value={invoiceId} />
      <div>
        <label className="block text-xs text-gray-400 mb-1">{t('paymentAmount')}</label>
        <MoneyInput key={balance} name="amount" defaultValue={balance} min={0.01} className={FIELD} />
      </div>
      <div>
        <label className="block text-xs text-gray-400 mb-1">{t('paymentMethod')}</label>
        <select name="payment_method_id" required className={FIELD}>
          {paymentMethods.map(pm => <option key={pm.id} value={pm.id}>{pm.name}</option>)}
        </select>
        {paymentMethods.length === 0 && (
          <p className="text-xs text-amber-600 mt-1">
            <a href="/settings/payment-methods" className="underline">{t('configureMethods')}</a>
          </p>
        )}
      </div>
      {cashRegisters.length > 0 && (
        <div>
          <label className="block text-xs text-gray-400 mb-1">{t('cashRegister')}</label>
          <select name="cash_register_id" className={FIELD}>
            <option value="">{t('mySession')}</option>
            {cashRegisters.map(cr => <option key={cr.id} value={cr.id}>{cr.name}</option>)}
          </select>
          {!hasOpenSession && <p className="text-xs text-amber-600 mt-1">{t('noOpenSession')}</p>}
        </div>
      )}
      <div>
        <label className="block text-xs text-gray-400 mb-1">{t('reference')}</label>
        <input name="reference" type="text" className={FIELD} placeholder={t('referencePlaceholder')} />
      </div>
      {state.error && (
        <p className="text-xs text-red-600 bg-red-50 border border-red-100 rounded px-2 py-1.5">{t(`errors.${state.error}`)}</p>
      )}
      {state.warning && (
        <p className="text-xs text-amber-700 bg-amber-50 border border-amber-100 rounded px-2 py-1.5">{t(state.warning)}</p>
      )}
      <button type="submit" disabled={pending || paymentMethods.length === 0}
        className="w-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white font-medium py-2 rounded-lg text-sm transition-colors">
        {pending ? t('saving') : t('submitPayment')}
      </button>
    </form>
  )
}
