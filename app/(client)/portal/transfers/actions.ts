'use server'

import { revalidatePath } from 'next/cache'
import { sendEmail, arkEmailLayout } from '@/lib/email'
import { getSiteUrl } from '@/lib/siteUrl'
import { rateLimit } from '@/lib/rate-limit'
import { getOwnedVehicles } from '../history/owned'

export type TransferState = { error: string | null }

// Statuses in which the vehicle is physically at a workshop
const IN_SHOP = [
  'received', 'in_diagnosis', 'quotation_sent', 'awaiting_authorization', 'authorized',
  'in_execution', 'blocked_parts', 'blocked_technician', 'blocked_customer',
  'quality_control', 'ready_for_delivery',
]

const IN_SHOP_ERROR = 'El vehículo tiene una orden abierta en un taller. Haz el traspaso cuando lo hayas retirado.'

export async function startTransfer(
  vehicleId: string,
  _prev: TransferState,
  formData: FormData
): Promise<TransferState> {
  const { user, admin, vehicles } = await getOwnedVehicles()
  const vehicle = vehicles.find((v) => v.id === vehicleId)
  if (!vehicle) return { error: 'Este vehículo no está en tu cuenta.' }

  const email = String(formData.get('email') ?? '').trim().toLowerCase()
  if (!/^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(email)) return { error: 'Escribe un correo válido.' }
  if (email === user.email!.toLowerCase()) return { error: 'Escribe el correo del nuevo dueño, no el tuyo.' }
  if (!(await rateLimit(`transfer:${user.id}`, 10, 60 * 60 * 1000))) {
    return { error: 'Demasiados intentos. Espera una hora.' }
  }

  const { data: buyer } = await admin
    .from('customer')
    .select('app_user_id')
    .ilike('email', email.replace(/[\\%_]/g, '\\$&'))
    .not('app_user_id', 'is', null)
    .is('deleted_at', null)
    .limit(1)
    .maybeSingle()
  if (!buyer) {
    return { error: 'Ese correo todavía no tiene cuenta en el portal. El nuevo dueño debe crearla primero; para eso un taller debe haber registrado su correo.' }
  }

  const { count } = await admin
    .from('work_order')
    .select('id', { count: 'exact', head: true })
    .eq('vehicle_id', vehicleId)
    .in('status', IN_SHOP)
  if (count) return { error: IN_SHOP_ERROR }

  const { error } = await admin.from('vehicle_transfer').insert({
    vehicle_id: vehicleId,
    from_user_id: user.id,
    from_email: user.email,
    to_user_id: buyer.app_user_id,
    to_email: email,
  })
  if (error) {
    return { error: error.code === '23505' ? 'Ya hay un traspaso pendiente para este vehículo.' : 'No pudimos iniciar el traspaso.' }
  }

  const plate = vehicle.plate?.toUpperCase() ?? ''
  try {
    await sendEmail({
      to: email,
      subject: `Traspaso del vehículo ${plate} pendiente de tu aprobación`,
      html: arkEmailLayout(
        'Te quieren traspasar un vehículo',
        `<p style="font-size:15px;color:#4B5563;line-height:1.7;">${user.email} quiere traspasarte el historial del vehículo <strong>${plate}</strong>. Entra al portal para aceptarlo o rechazarlo.</p>
         <p><a href="${getSiteUrl()}/portal" style="color:#FF7316;font-weight:600;">Ir al portal →</a></p>`,
        '🚗'
      ),
    })
  } catch (e) {
    // The buyer still sees the request when they open the portal
    console.error('Transfer email failed', e)
  }

  revalidatePath(`/portal/vehicles/${vehicleId}`)
  return { error: null }
}

export async function cancelTransfer(transferId: string) {
  const { user, admin } = await getOwnedVehicles()
  await admin
    .from('vehicle_transfer')
    .update({ status: 'cancelled', responded_at: new Date().toISOString() })
    .eq('id', transferId)
    .eq('from_user_id', user.id)
    .eq('status', 'pending')
  revalidatePath('/portal', 'layout')
}

export async function respondTransfer(
  transferId: string,
  _prev: TransferState,
  formData: FormData
): Promise<TransferState> {
  const { user, admin } = await getOwnedVehicles()

  if (formData.get('decision') !== 'accept') {
    await admin
      .from('vehicle_transfer')
      .update({ status: 'rejected', responded_at: new Date().toISOString() })
      .eq('id', transferId)
      .eq('to_user_id', user.id)
      .eq('status', 'pending')
    revalidatePath('/portal', 'layout')
    return { error: null }
  }

  const { data, error } = await admin.rpc('accept_vehicle_transfer', {
    p_transfer_id: transferId,
    p_user_id: user.id,
  })
  if (error) return { error: 'No pudimos completar el traspaso. Intenta de nuevo.' }
  if (data === 'in_shop') return { error: IN_SHOP_ERROR }
  if (data !== 'ok') return { error: 'Este traspaso ya no está disponible.' }

  revalidatePath('/portal', 'layout')
  return { error: null }
}
