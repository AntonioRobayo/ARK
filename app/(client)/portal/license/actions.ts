'use server'

import { revalidatePath } from 'next/cache'
import { getOwnedVehicles } from '../history/owned'
import { FREE_VEHICLE_CHANGE_DAYS, getPortalLicense } from '@/lib/portal-license'

export async function chooseFreeVehicle(vehicleId: string) {
  const { user, admin, vehicles, unlocked } = await getOwnedVehicles()
  if (!vehicles.some((v) => v.id === vehicleId)) return
  if (unlocked.has(vehicleId)) return

  const license = await getPortalLicense(admin, user.id)
  if (license.nextFreeChangeAt && license.nextFreeChangeAt.getTime() > Date.now()) {
    throw new Error(`Solo puedes cambiar el vehículo gratuito cada ${FREE_VEHICLE_CHANGE_DAYS} días.`)
  }

  const { error } = await admin.from('portal_license').upsert({
    user_id: user.id,
    free_vehicle_id: vehicleId,
    free_vehicle_changed_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id' })
  if (error) throw new Error('No pudimos cambiar el vehículo gratuito. Intenta de nuevo.')

  revalidatePath('/portal', 'layout')
}
