import { redirect } from 'next/navigation'
import { createPortalClient } from '@/lib/supabase/portal'
import { createAdminClient } from '@/lib/supabase/admin'
import { getUnlockedVehicleIds } from '@/lib/portal-license'

export interface OwnedVehicle {
  id: string
  plate: string | null
  brand: string
  model: string
}

/** Signed-in portal user and the vehicles linked to any of their customer records. */
export async function getOwnedVehicles() {
  const supabase = await createPortalClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user?.email) redirect('/portal/auth')

  const admin = createAdminClient()
  const [{ data: byUser }, { data: byEmail }] = await Promise.all([
    admin.from('customer').select('id').eq('app_user_id', user.id).is('deleted_at', null),
    admin.from('customer').select('id').eq('email', user.email).is('deleted_at', null),
  ])
  const customerIds = [...new Set([...(byUser ?? []), ...(byEmail ?? [])].map((c) => c.id as string))]

  let vehicles: OwnedVehicle[] = []
  if (customerIds.length > 0) {
    const { data: links } = await admin
      .from('vehicle_customer')
      .select('vehicle_id')
      .in('customer_id', customerIds)
    const ids = [...new Set((links ?? []).map((l) => l.vehicle_id as string))]
    if (ids.length > 0) {
      const { data } = await admin.from('vehicle').select('id, plate, brand, model').in('id', ids).order('plate')
      vehicles = (data ?? []) as OwnedVehicle[]
    }
  }

  const unlocked = await getUnlockedVehicleIds(admin, user.id, user.email)

  return { user, admin, vehicles, customerIds, unlocked }
}

/** Vehicles received through a transfer, with the date they were received. */
export async function getReceivedDates(admin: ReturnType<typeof createAdminClient>, userId: string) {
  const { data } = await admin
    .from('vehicle_transfer')
    .select('vehicle_id, responded_at')
    .eq('to_user_id', userId)
    .eq('status', 'accepted')
    .order('responded_at', { ascending: true })
  return new Map((data ?? []).map((t) => [t.vehicle_id as string, t.responded_at as string]))
}

/** True for a work order that belongs to a previous owner: no costs or personal notes. */
export const isPreviousOwnerOrder = (
  order: { created_at: string; customer_id: string },
  receivedAt: string | undefined,
  customerIds: string[]
) => !!receivedAt && Date.parse(order.created_at) < Date.parse(receivedAt) && !customerIds.includes(order.customer_id)
