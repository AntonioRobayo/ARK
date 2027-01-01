'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { assertPermission } from '@/lib/require-permission'
import { getActorTenant, getOwnedInventoryItem, isUuid } from '@/lib/tenant-guard'

async function getAdmin() {
  await assertPermission('inventory.receive')
  const actor = await getActorTenant()
  if (!actor) throw new Error('Sin taller asignado.')
  return { admin: createAdminClient(), tenantId: actor.tenantId }
}

export async function addCompatibility(formData: FormData) {
  const { admin, tenantId } = await getAdmin()
  const item = await getOwnedInventoryItem(admin, formData.get('item_id'), tenantId)
  if (!item) return
  const itemId   = item.id
  const brand    = (formData.get('brand') as string).trim()
  const model    = (formData.get('model') as string)?.trim() || null
  const yearFrom = formData.get('year_from') ? Number(formData.get('year_from')) : null
  const yearTo   = formData.get('year_to')   ? Number(formData.get('year_to'))   : null
  const notes    = (formData.get('notes') as string)?.trim() || null

  if (!brand) return

  await admin.from('inventory_item_compatibility').insert({
    item_id: itemId, brand, model, year_from: yearFrom, year_to: yearTo, notes,
  })

  revalidatePath(`/inventory/${itemId}`)
}

export async function removeCompatibility(compatId: string, itemId: string) {
  const { admin, tenantId } = await getAdmin()
  const item = await getOwnedInventoryItem(admin, itemId, tenantId)
  if (!item || !isUuid(compatId)) return
  await admin.from('inventory_item_compatibility').delete().eq('id', compatId).eq('item_id', item.id)
  revalidatePath(`/inventory/${itemId}`)
}

export async function updateItem(formData: FormData) {
  const { admin, tenantId } = await getAdmin()
  const item = await getOwnedInventoryItem(admin, formData.get('item_id'), tenantId)
  if (!item) return
  const itemId      = item.id
  const name        = (formData.get('name') as string).trim().toUpperCase()
  const sku         = (formData.get('sku') as string)?.trim() || null
  const brand       = (formData.get('brand') as string)?.trim() || null
  const internalCode = (formData.get('internal_code') as string)?.trim() || null
  const barcode     = (formData.get('barcode') as string)?.trim() || null
  const salePrice   = formData.get('sale_price') ? Number(formData.get('sale_price')) : null
  const costPrice   = formData.get('cost_price') ? Number(formData.get('cost_price')) : null
  const minStock    = formData.get('min_stock') ? Number(formData.get('min_stock')) : 0
  const description = (formData.get('description') as string)?.trim() || null

  await admin.from('inventory_item').update({
    name, sku, brand, internal_code: internalCode, barcode, sale_price: salePrice,
    cost_price: costPrice, min_stock: minStock, description,
  }).eq('id', itemId).eq('tenant_id', tenantId)

  revalidatePath(`/inventory/${itemId}`)
  revalidatePath('/inventory')
}
