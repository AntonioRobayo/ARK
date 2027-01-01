'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import { ensureCatalogValue } from '@/lib/catalog'

export async function createVehicle(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const adminClient = createAdminClient()
  const { data: profile } = await adminClient
    .from('user_profile')
    .select('tenant_id')
    .eq('id', user.id)
    .single()

  if (!profile?.tenant_id) {
    redirect('/vehicles/new?error=' + encodeURIComponent('Sin tenant configurado'))
  }

  const customerId = (formData.get('customer_id') as string) ||
                     (formData.get('customer_id_manual') as string) || null

  // El cliente debe ser de este taller (si no, se vincularia un vehiculo a un cliente ajeno)
  if (customerId) {
    const { data: ownCustomer } = await adminClient.from('customer').select('id').eq('id', customerId).eq('tenant_id', profile.tenant_id).maybeSingle()
    if (!ownCustomer) redirect('/vehicles/new?error=' + encodeURIComponent('Cliente no encontrado'))
  }

  const plate        = (formData.get('plate') as string)?.trim().toUpperCase() || null
  const year         = formData.get('year') ? Number(formData.get('year')) : null
  const cc           = formData.get('engine_cc') ? Number(formData.get('engine_cc')) : null
  const km           = formData.get('current_mileage') ? Number(formData.get('current_mileage')) : null
  const brand        = (formData.get('brand') as string)?.trim() || ''
  const vehicleType  = (formData.get('vehicle_type') as string) || 'motorcycle'
  const fuelType     = (formData.get('fuel_type') as string)?.trim() || null
  const vin          = (formData.get('vin') as string)?.trim().toUpperCase() || null

  const model = (formData.get('model') as string).trim()
  const color = (formData.get('color') as string)?.trim() || null
  const notes = (formData.get('notes') as string)?.trim() || null
  const soatExpiryDate       = (formData.get('soat_expiry_date') as string)?.trim() || null
  const tecnomecanicaExpiryDate = (formData.get('tecnomecanica_expiry_date') as string)?.trim() || null

  let vehicleId: string

  if (plate) {
    const { data: existing } = await adminClient
      .from('vehicle')
      .select('id')
      .ilike('plate', plate)
      .maybeSingle()

    if (existing) {
      vehicleId = existing.id
      if (customerId) {
        // Update customer_id so this taller sees the vehicle in its customer page,
        // AND upsert vehicle_customer for cross-tenant portal history
        await Promise.all([
          adminClient.from('vehicle').update({ customer_id: customerId }).eq('id', vehicleId),
          adminClient.from('vehicle_customer').upsert({ vehicle_id: vehicleId, customer_id: customerId }, { onConflict: 'vehicle_id,customer_id', ignoreDuplicates: true }),
        ])
      }
    } else {
      const { data: vehicle, error } = await adminClient
        .from('vehicle')
        .insert({ customer_id: customerId || null, plate, brand, model, year, color, engine_cc: cc, vehicle_type: vehicleType, current_mileage: km, fuel_type: fuelType, vin, notes, soat_expiry_date: soatExpiryDate, tecnomecanica_expiry_date: tecnomecanicaExpiryDate })
        .select('id')
        .single()
      if (error || !vehicle) redirect('/vehicles/new?error=' + encodeURIComponent(error?.message ?? 'Error al registrar vehículo'))
      vehicleId = vehicle.id
      if (customerId) {
        await adminClient.from('vehicle_customer').upsert(
          { vehicle_id: vehicleId, customer_id: customerId },
          { onConflict: 'vehicle_id,customer_id', ignoreDuplicates: true }
        )
      }
    }
  } else {
    const { data: vehicle, error } = await adminClient
      .from('vehicle')
      .insert({ customer_id: customerId || null, plate, brand, model, year, color, engine_cc: cc, vehicle_type: vehicleType, current_mileage: km, fuel_type: fuelType, vin, notes, soat_expiry_date: soatExpiryDate, tecnomecanica_expiry_date: tecnomecanicaExpiryDate })
      .select('id')
      .single()
    if (error || !vehicle) redirect('/vehicles/new?error=' + encodeURIComponent(error?.message ?? 'Error al registrar vehículo'))
    vehicleId = vehicle.id
    if (customerId) {
      await adminClient.from('vehicle_customer').upsert(
        { vehicle_id: vehicleId, customer_id: customerId },
        { onConflict: 'vehicle_id,customer_id', ignoreDuplicates: true }
      )
    }
  }

  // Catalog upserts are non-critical (autocomplete only) — don't block redirect
  void Promise.allSettled([
    ensureCatalogValue('vehicle_brand', brand, brand),
    ensureCatalogValue('vehicle_type', vehicleType, vehicleType),
    fuelType ? ensureCatalogValue('fuel_type', fuelType, fuelType) : Promise.resolve(),
  ])

  const redirectTo = formData.get('redirect_to') as string
  if (redirectTo) redirect(redirectTo)
  if (customerId) redirect(`/customers/${customerId}`)
  redirect(`/vehicles/${vehicleId}`)
}
