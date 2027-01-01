import { notFound, redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import InventoryDetailClient from './InventoryDetailClient'

export default async function InventoryItemPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')
  const admin = createAdminClient()

  const { data: profile } = await admin
    .from('user_profile')
    .select('tenant_id')
    .eq('id', user.id)
    .single()

  const tenantId = profile!.tenant_id

  const [
    { data: item },
    { data: stock },
    { data: movements },
    { data: compatibility },
  ] = await Promise.all([
    admin.from('inventory_item')
      .select('id, name, sku, brand, internal_code, barcode, type, unit_of_measure, sale_price, cost_price, min_stock, description, is_active, created_at')
      .eq('id', id)
      .eq('tenant_id', tenantId)
      .is('deleted_at', null)
      .single(),
    admin.from('inventory_stock')
      .select('quantity_on_hand, quantity_reserved, bin_location')
      .eq('item_id', id)
      .maybeSingle(),
    admin.from('inventory_movement')
      .select('id, type, quantity, reason, created_at')
      .eq('item_id', id)
      .order('created_at', { ascending: false })
      .limit(20),
    admin.from('inventory_item_compatibility')
      .select('id, brand, model, year_from, year_to, notes')
      .eq('item_id', id)
      .order('brand'),
  ])

  if (!item) notFound()

  return (
    <InventoryDetailClient
      item={item}
      stock={stock}
      movements={movements ?? []}
      compatibility={compatibility ?? []}
    />
  )
}
