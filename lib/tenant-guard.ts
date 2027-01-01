import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect, notFound } from 'next/navigation'

/**
 * Guardas de aislamiento por taller para Server Actions que usan el admin client
 * (que se salta RLS). El taller SIEMPRE sale del perfil del usuario con sesión,
 * nunca de un campo del formulario, y cada recurso se busca filtrando por ese taller.
 */

type AdminClient = ReturnType<typeof createAdminClient>

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_RE.test(value)
}

/** Usuario con sesión y su taller. Redirige al login si no hay sesión; null si no tiene taller. */
export async function getActorTenant(): Promise<{ userId: string; tenantId: string } | null> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const { data: profile } = await createAdminClient()
    .from('user_profile')
    .select('tenant_id')
    .eq('id', user.id)
    .single()

  if (!profile?.tenant_id) return null
  return { userId: user.id, tenantId: profile.tenant_id }
}

/** Orden de trabajo, solo si pertenece al taller. */
export async function getOwnedWorkOrder(admin: AdminClient, workOrderId: unknown, tenantId: string) {
  if (!isUuid(workOrderId)) return null
  const { data } = await admin
    .from('work_order')
    .select('id, number')
    .eq('id', workOrderId)
    .eq('tenant_id', tenantId)
    .maybeSingle()
  return data
}

/** Cotización, solo si pertenece al taller. */
export async function getOwnedQuotation(admin: AdminClient, quotationId: unknown, tenantId: string) {
  if (!isUuid(quotationId)) return null
  const { data } = await admin
    .from('quotation')
    .select('id, number, status, work_order_id')
    .eq('id', quotationId)
    .eq('tenant_id', tenantId)
    .maybeSingle()
  return data
}

/** Para páginas: taller del usuario con sesión; "no encontrado" si no tiene taller. */
export async function getPageTenantId(): Promise<string> {
  const actor = await getActorTenant()
  if (!actor) notFound()
  return actor.tenantId
}

/** Ítem de inventario, solo si pertenece al taller. */
export async function getOwnedInventoryItem(admin: AdminClient, itemId: unknown, tenantId: string) {
  if (!isUuid(itemId)) return null
  const { data } = await admin
    .from('inventory_item')
    .select('id')
    .eq('id', itemId)
    .eq('tenant_id', tenantId)
    .maybeSingle()
  return data
}

/**
 * El vehículo no tiene taller propio: pertenece al taller de sus clientes
 * (vehicle.customer_id y/o vehicle_customer). True si alguno es del taller.
 */
export async function vehicleInTenant(admin: AdminClient, vehicleId: unknown, tenantId: string): Promise<boolean> {
  if (!isUuid(vehicleId)) return false
  const [{ data: vehicle }, { data: links }] = await Promise.all([
    admin.from('vehicle').select('customer:customer_id(tenant_id)').eq('id', vehicleId).maybeSingle(),
    admin.from('vehicle_customer').select('customer:customer_id(tenant_id)').eq('vehicle_id', vehicleId),
  ])
  const tenantOf = (c: unknown): string | undefined =>
    (Array.isArray(c) ? c[0] : (c as { tenant_id?: string } | null))?.tenant_id
  const owners = [tenantOf(vehicle?.customer), ...(links ?? []).map(l => tenantOf(l.customer))]
  return owners.some(t => t === tenantId)
}
