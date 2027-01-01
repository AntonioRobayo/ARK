'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { getOwnedVehicles } from './owned'

export type RecordFormState = { error: string | null }

const text = (value: FormDataEntryValue | null, max = 200) => String(value ?? '').trim().slice(0, max)

const positive = (value: FormDataEntryValue | null) => {
  const n = Number(String(value ?? '').trim())
  return Number.isFinite(n) && n > 0 ? n : null
}

export async function saveServiceRecord(
  recordId: string | null,
  _prev: RecordFormState,
  formData: FormData
): Promise<RecordFormState> {
  const { user, admin, vehicles, unlocked } = await getOwnedVehicles()

  const vehicleId = text(formData.get('vehicle_id'))
  if (!vehicles.some((v) => v.id === vehicleId)) return { error: 'Selecciona uno de tus vehículos.' }
  if (!unlocked.has(vehicleId)) return { error: 'Este vehículo tiene el historial bloqueado. Desbloquéalo para registrar mantenimientos.' }

  const performedAt = text(formData.get('performed_at'))
  const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10)
  if (!/^(19|20)\d{2}-\d{2}-\d{2}$/.test(performedAt) || Number.isNaN(Date.parse(performedAt)) || performedAt > tomorrow) {
    return { error: 'Revisa la fecha: no puede ser futura.' }
  }

  const title = text(formData.get('title'))
  if (!title) return { error: 'Escribe qué se le hizo al vehículo.' }

  const brands = formData.getAll('item_brand')
  const references = formData.getAll('item_reference')
  const quantities = formData.getAll('item_quantity')
  const costs = formData.getAll('item_cost')
  const items = formData
    .getAll('item_description')
    .map((description, i) => ({
      description: text(description),
      brand: text(brands[i] ?? null) || null,
      reference: text(references[i] ?? null) || null,
      quantity: positive(quantities[i] ?? null),
      unit_cost: positive(costs[i] ?? null),
    }))
    .filter((item) => item.description || item.brand || item.reference)
    .map((item, position) => ({ ...item, position }))

  if (items.some((item) => !item.description)) return { error: 'Cada ítem necesita una descripción.' }

  const mileage = positive(formData.get('mileage'))
  const record = {
    vehicle_id: vehicleId,
    performed_at: performedAt,
    title,
    shop_name: text(formData.get('shop_name')) || null,
    mileage: mileage ? Math.round(mileage) : null,
    total_cost: positive(formData.get('total_cost')),
    notes: text(formData.get('notes'), 2000) || null,
  }
  const failed = { error: 'No pudimos guardar el registro. Intenta de nuevo.' }

  let id = recordId
  let oldItemIds: string[] = []

  if (id) {
    const { data: updated, error } = await admin
      .from('vehicle_service_record')
      .update({ ...record, updated_at: new Date().toISOString() })
      .eq('id', id)
      .eq('owner_user_id', user.id)
      .or(`created_by_user_id.is.null,created_by_user_id.eq.${user.id}`)
      .select('id')
      .maybeSingle()
    if (error || !updated) return failed
    const { data: old } = await admin.from('vehicle_service_record_item').select('id').eq('record_id', id)
    oldItemIds = (old ?? []).map((i) => i.id as string)
  } else {
    const { data: created, error } = await admin
      .from('vehicle_service_record')
      .insert({ ...record, owner_user_id: user.id, created_by_user_id: user.id })
      .select('id')
      .single()
    if (error || !created) return failed
    id = created.id as string
  }

  // New items go in before the old ones are removed, so a failed insert loses nothing
  if (items.length > 0) {
    const { error } = await admin
      .from('vehicle_service_record_item')
      .insert(items.map((item) => ({ ...item, record_id: id })))
    if (error) {
      if (!recordId) await admin.from('vehicle_service_record').delete().eq('id', id)
      return failed
    }
  }
  if (oldItemIds.length > 0) {
    await admin.from('vehicle_service_record_item').delete().in('id', oldItemIds)
  }

  await admin.from('vehicle_mileage_log').delete().eq('service_record_id', id)
  if (record.mileage) {
    await admin.from('vehicle_mileage_log').insert({
      vehicle_id: vehicleId,
      mileage: record.mileage,
      source: 'customer',
      recorded_at: `${performedAt}T12:00:00Z`,
      service_record_id: id,
    })
  }

  revalidatePath('/portal', 'layout')
  redirect(`/portal/history?vehicle=${vehicleId}`)
}

export async function deleteServiceRecord(recordId: string) {
  const { user, admin } = await getOwnedVehicles()

  const { error } = await admin
    .from('vehicle_service_record')
    .delete()
    .eq('id', recordId)
    .eq('owner_user_id', user.id)
    .or(`created_by_user_id.is.null,created_by_user_id.eq.${user.id}`)
  if (error) throw new Error('No pudimos borrar el registro.')

  revalidatePath('/portal', 'layout')
  redirect('/portal/history')
}
