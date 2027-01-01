'use server'

import { createPortalClient } from '@/lib/supabase/portal'
import { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'

export async function updateVehicleDocDates(vehicleId: string, formData: FormData) {
  const supabase = await createPortalClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user?.email) redirect('/portal/auth')

  const readDate = (name: string) => {
    const value = String(formData.get(name) ?? '')
    return /^20\d{2}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) ? value : null
  }
  const soat = readDate('soat_expiry_date')
  const tecno = readDate('tecnomecanica_expiry_date')
  if (!soat && !tecno) return

  const adminClient = createAdminClient()

  const { data: customers } = await adminClient
    .from('customer')
    .select('id')
    .eq('email', user.email)
    .is('deleted_at', null)

  const customerIds = (customers ?? []).map((c: any) => c.id)
  if (customerIds.length === 0) return

  const { data: vcLink } = await adminClient
    .from('vehicle_customer')
    .select('vehicle_id')
    .eq('vehicle_id', vehicleId)
    .in('customer_id', customerIds)
    .limit(1)
    .maybeSingle()

  if (!vcLink) return

  const { error } = await adminClient
    .from('vehicle')
    .update({
      ...(soat && { soat_expiry_date: soat }),
      ...(tecno && { tecnomecanica_expiry_date: tecno }),
    })
    .eq('id', vehicleId)

  if (error) throw new Error('No pudimos guardar las fechas. Intenta de nuevo.')

  revalidatePath('/portal')
  revalidatePath(`/portal/vehicles/${vehicleId}`)
}

export async function recordCustomerMileage(vehicleId: string, formData: FormData) {
  const supabase = await createPortalClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user?.email) redirect('/portal/auth')

  const mileage = formData.get('mileage')
  if (!mileage) return

  const mileageNum = Number(mileage)
  if (!Number.isInteger(mileageNum) || mileageNum <= 0) return

  const adminClient = createAdminClient()

  // Verify this user owns the vehicle (cross-tenant check)
  const { data: customers } = await adminClient
    .from('customer')
    .select('id')
    .eq('email', user.email)
    .is('deleted_at', null)

  const customerIds = (customers ?? []).map((c: any) => c.id)
  if (customerIds.length === 0) return

  const { data: vcLink } = await adminClient
    .from('vehicle_customer')
    .select('vehicle_id')
    .eq('vehicle_id', vehicleId)
    .in('customer_id', customerIds)
    .limit(1)
    .maybeSingle()

  if (!vcLink) return

  // Must be greater than the vehicle's current mileage
  const { data: vehicle } = await adminClient
    .from('vehicle')
    .select('current_mileage')
    .eq('id', vehicleId)
    .single()

  if (vehicle?.current_mileage != null && mileageNum <= vehicle.current_mileage) return

  await Promise.all([
    adminClient.from('vehicle_mileage_log').insert({
      vehicle_id:  vehicleId,
      mileage:     mileageNum,
      source:      'customer',
      tenant_id:   null,
      recorded_by: null,
    }),
    // Update vehicle.current_mileage if higher
    adminClient.from('vehicle')
      .update({ current_mileage: mileageNum })
      .eq('id', vehicleId)
      .or(`current_mileage.is.null,current_mileage.lt.${mileageNum}`),
  ])

  revalidatePath(`/portal/vehicles/${vehicleId}`)
}
