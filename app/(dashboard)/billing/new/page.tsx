import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { notFound, redirect } from 'next/navigation'
import Link from 'next/link'
import { InvoiceItemsForm } from './InvoiceItemsForm'
import { getOrderBilling } from '@/lib/billable'
import { getTranslations } from 'next-intl/server'

export default async function NewInvoicePage({
  searchParams,
}: {
  searchParams: Promise<{ work_order_id?: string; error?: string }>
}) {
  const { work_order_id, error } = await searchParams
  if (!work_order_id) notFound()

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const adminClient = createAdminClient()

  const { data: profile } = await adminClient.from('user_profile').select('tenant_id').eq('id', user.id).single()
  if (!profile?.tenant_id) redirect('/superadmin')

  const [{ data: ot }, billing] = await Promise.all([
    adminClient.from('work_order')
      .select('id, number, customer:customer_id(first_name, last_name), vehicle:vehicle_id(plate, brand, model)')
      .eq('id', work_order_id).eq('tenant_id', profile.tenant_id).single(),
    getOrderBilling(adminClient, work_order_id, profile.tenant_id),
  ])

  if (!ot) notFound()

  const t = await getTranslations('billing')

  return (
    <div className="max-w-2xl">
      <div className="flex items-center gap-3 mb-6">
        <Link href={`/work-orders/${work_order_id}`} className="text-gray-400 hover:text-gray-600 text-sm">{t('new.back', { n: (ot as any).number })}</Link>
        <h1 className="text-2xl font-bold text-gray-900">{t('new.title')}</h1>
      </div>

      <div className="mb-4 p-3 bg-slate-50 border border-slate-200 rounded-lg text-sm">
        <span className="text-gray-500">OT-{(ot as any).number} · </span>
        <span className="font-semibold text-gray-900">
          {(ot.customer as any)?.first_name} {(ot.customer as any)?.last_name}
        </span>
        <span className="text-gray-500"> · {(ot.vehicle as any)?.plate} {(ot.vehicle as any)?.brand} {(ot.vehicle as any)?.model}</span>
      </div>

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
          {t(`new.errors.${['no_items', 'items_not_billable'].includes(error) ? error : 'failed'}`)}
        </div>
      )}

      {billing.pending.length === 0 ? (
        <div className="bg-amber-50 border border-amber-200 rounded-xl p-6 text-center">
          <p className="text-amber-800 font-medium">{t(billing.approvedTotal > 0 ? 'new.allInvoiced' : 'new.noQuotation')}</p>
          <p className="text-amber-600 text-sm mt-1">{t(billing.approvedTotal > 0 ? 'new.allInvoicedHint' : 'new.noQuotationHint')}</p>
          <Link href={`/work-orders/${work_order_id}/quotation`}
            className="mt-3 inline-block text-slate-700 border border-slate-300 rounded-lg px-4 py-2 text-sm hover:bg-slate-50 transition-colors">
            {t('new.goToQuotation')}
          </Link>
        </div>
      ) : (
        <InvoiceItemsForm workOrderId={work_order_id} items={billing.pending} />
      )}
    </div>
  )
}
