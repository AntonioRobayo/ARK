'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'

export async function createInvoice(formData: FormData) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const adminClient = createAdminClient()
  const { data: profile } = await adminClient
    .from('user_profile').select('tenant_id').eq('id', user.id).single()
  if (!profile?.tenant_id) return

  const workOrderId = formData.get('work_order_id') as string
  const itemIds = formData.getAll('item_ids') as string[]
  const notes = (formData.get('notes') as string)?.trim() || null
  const dueAt = (formData.get('due_at') as string) || null

  const { data: invoiceId, error } = await adminClient.rpc('create_invoice_from_items', {
    p_tenant_id: profile.tenant_id,
    p_user_id: user.id,
    p_work_order_id: workOrderId,
    p_item_ids: itemIds,
    p_due_at: dueAt,
    p_notes: notes,
  })

  if (error || !invoiceId) {
    const code = ['no_items', 'items_not_billable'].find(c => error?.message.includes(c)) ?? 'failed'
    redirect(`/billing/new?work_order_id=${workOrderId}&error=${code}`)
  }

  revalidatePath(`/work-orders/${workOrderId}`)
  redirect(`/billing/${invoiceId}`)
}
