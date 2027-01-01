'use server'

import { revalidatePath } from 'next/cache'
import { getOwnedVehicles } from '../history/owned'
import { getFreeVehicleId, getPortalLicense } from '@/lib/portal-license'

export async function chooseFreeVehicle(vehicleId: string) {
  const { user, admin, vehicles } = await getOwnedVehicles()
  if (!vehicles.some((v) => v.id === vehicleId)) return
  if ((await getFreeVehicleId(admin, user.id, user.email!)) === vehicleId) return

  const license = await getPortalLicense(admin, user.id)
  if (!license.canChooseFree) {
    throw new Error('Tu vehículo gratuito ya quedó fijo. Solo cambia si lo traspasas a otro dueño; para otros casos escribe a soporte.')
  }

  // The first choice opens the correction window; corrections inside it must not renew it
  const { error } = await admin.from('portal_license').upsert({
    user_id: user.id,
    free_vehicle_id: vehicleId,
    ...(!license.chosenAt && { free_vehicle_chosen_at: new Date().toISOString() }),
    updated_at: new Date().toISOString(),
  }, { onConflict: 'user_id' })
  if (error) throw new Error('No pudimos guardar tu elección. Intenta de nuevo.')

  revalidatePath('/portal', 'layout')
}
