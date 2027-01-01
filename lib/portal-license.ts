import type { createAdminClient } from '@/lib/supabase/admin'

type Admin = ReturnType<typeof createAdminClient>

/** Days after the first choice of the free vehicle during which it can still be corrected. */
export const FREE_VEHICLE_CORRECTION_DAYS = 7

export interface PortalLicense {
  paidSlots: number
  status: string
  currentPeriodEnd: string | null
  /** Null until the user picks the free vehicle; the default (oldest linked) applies meanwhile. */
  chosenAt: Date | null
  /** True while the user has not chosen yet, or is still inside the correction window. */
  canChooseFree: boolean
  correctionEndsAt: Date | null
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

/** The one free vehicle: the chosen one, or the oldest linked while nothing has been chosen. */
export async function getFreeVehicleId(admin: Admin, userId: string, email: string): Promise<string | null> {
  const { data, error } = await admin.rpc('portal_free_vehicle', { p_user_id: userId, p_email: email })
  if (error) {
    console.error('portal_free_vehicle failed', error)
    return null
  }
  return (data as string | null) ?? null
}

export async function getPortalLicense(admin: Admin, userId: string): Promise<PortalLicense> {
  const { data } = await admin
    .from('portal_license')
    .select('free_vehicle_chosen_at, paid_slots, status, current_period_end')
    .eq('user_id', userId)
    .maybeSingle()

  const chosenAt = data?.free_vehicle_chosen_at ? new Date(data.free_vehicle_chosen_at) : null
  const correctionEndsAt = chosenAt ? new Date(chosenAt.getTime() + FREE_VEHICLE_CORRECTION_DAYS * 86_400_000) : null
  return {
    paidSlots: data?.paid_slots ?? 0,
    status: data?.status ?? 'none',
    currentPeriodEnd: data?.current_period_end ?? null,
    chosenAt,
    canChooseFree: !correctionEndsAt || correctionEndsAt.getTime() > Date.now(),
    correctionEndsAt,
  }
}
