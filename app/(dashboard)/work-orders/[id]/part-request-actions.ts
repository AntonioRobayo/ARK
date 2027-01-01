'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { checkPermission } from '@/lib/permissions'

export async function requestPart(formData: FormData) {
  const canRequest = await checkPermission('inventory.view')
  if (!canRequest) return

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const admin = createAdminClient()
  const { data: profile } = await admin.from('user_profile').select('tenant_id').eq('id', user.id).single()
  if (!profile?.tenant_id) return

  const tenantId     = profile.tenant_id
  const workOrderId  = formData.get('work_order_id') as string
  const itemId       = (formData.get('item_id') as string) || null
  const itemNameFree = (formData.get('item_name_free') as string)?.trim() || null
  const brand        = (formData.get('brand') as string)?.trim() || null
  const reference    = (formData.get('reference') as string)?.trim() || null
  const quantity     = Number(formData.get('quantity') || 1)
  const assignmentId = (formData.get('ot_assignment_id') as string) || null
  const notes        = (formData.get('notes') as string)?.trim() || null

  if (!workOrderId || (!itemId && !itemNameFree)) return
  if (quantity <= 0) return

  // Verify work order belongs to this tenant
  const { data: wo } = await admin
    .from('work_order')
    .select('id, number, tenant_id')
    .eq('id', workOrderId)
    .eq('tenant_id', tenantId)
    .single()
  if (!wo) return

  const { data: request } = await admin
    .from('ot_part_request')
    .insert({
      tenant_id:        tenantId,
      work_order_id:    workOrderId,
      item_id:          itemId,
      item_name_free:   itemNameFree,
      brand,
      reference,
      quantity,
      status:           'pending',
      requested_by:     user.id,
      ot_assignment_id: assignmentId,
      notes,
    })
    .select('id')
    .single()

  if (!request) return

  // Get item name for event log
  let itemName = itemNameFree ?? 'repuesto'
  if (itemId) {
    const { data: inv } = await admin.from('inventory_item').select('name').eq('id', itemId).single()
    if (inv) itemName = inv.name
  }

  await admin.from('work_order_event_log').insert({
    tenant_id:     tenantId,
    work_order_id: workOrderId,
    event_type:    'part_requested',
    description:   `Repuesto solicitado: ${itemName} × ${quantity}`,
    performed_by:  user.id,
    metadata: {
      part_request_id:  request.id,
      item_id:          itemId,
      item_name:        itemName,
      quantity,
      ot_assignment_id: assignmentId,
    },
  })

  revalidatePath(`/work-orders/${workOrderId}`)
  revalidatePath('/bodega')
}
