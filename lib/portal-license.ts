import type { createAdminClient } from '@/lib/supabase/admin'

type Admin = ReturnType<typeof createAdminClient>

/** Minimum days between changes of the free vehicle, so it cannot be rotated to dodge the fee. */
export const FREE_VEHICLE_CHANGE_DAYS = 30

export interface PortalLicense {
  freeVehicleId: string | null
  paidSlots: number
  status: string
  currentPeriodEnd: string | null
  nextFreeChangeAt: Date | null
}

/** Vehicles whose history, alerts and records are enabled. The rule lives in SQL so the daily mail job shares it. */
export async function getUnlockedVehicleIds(admin: Admin, userId: string, email: string): Promise<Set<string>> {
  const { data, error } = await admin.rpc('portal_unlocked_vehicles', { p_user_id: userId, p_email: email })
  if (error) {
    // A broken license lookup must not lock every user out of the vehicle they already had for free
    console.error('portal_unlocked_vehicles failed', error)
    return new (class extends Set<string> { has() { return true } })()
  }
  return new Set(((data ?? []) as { vehicle_id: string }[]).map((row) => row.vehicle_id))
}

export async function getPortalLicense(admin: Admin, userId: string): Promise<PortalLicense> {
  const { data } = await admin
    .from('portal_license')
    .select('free_vehicle_id, free_vehicle_changed_at, paid_slots, status, current_period_end')
    .eq('user_id', userId)
    .maybeSingle()

  const changedAt = data?.free_vehicle_changed_at ? new Date(data.free_vehicle_changed_at) : null
  return {
    freeVehicleId: data?.free_vehicle_id ?? null,
    paidSlots: data?.paid_slots ?? 0,
    status: data?.status ?? 'none',
    currentPeriodEnd: data?.current_period_end ?? null,
    nextFreeChangeAt: changedAt ? new Date(changedAt.getTime() + FREE_VEHICLE_CHANGE_DAYS * 86_400_000) : null,
  }
}
