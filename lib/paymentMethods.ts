import type { createAdminClient } from '@/lib/supabase/admin'

export const DEFAULT_PAYMENT_METHODS = [
  { name: 'Efectivo',          type: 'cash',     is_active: true },
  { name: 'Tarjeta débito',    type: 'card',     is_active: true },
  { name: 'Tarjeta crédito',   type: 'card',     is_active: true },
  { name: 'Transferencia',     type: 'transfer', is_active: true },
  { name: 'Nequi',             type: 'qr',       is_active: true },
  { name: 'DaviPlata',         type: 'qr',       is_active: true },
]

/** A payment cannot be saved without a method, so a workshop with none gets the basic ones. */
export async function ensureDefaultPaymentMethods(
  admin: ReturnType<typeof createAdminClient>,
  tenantId: string,
) {
  const { count } = await admin
    .from('payment_method')
    .select('*', { count: 'exact', head: true })
    .eq('tenant_id', tenantId)

  if (count !== 0) return

  await admin.from('payment_method').insert(
    DEFAULT_PAYMENT_METHODS.map(m => ({ ...m, tenant_id: tenantId }))
  )
}
