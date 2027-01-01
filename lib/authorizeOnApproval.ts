import type { createAdminClient } from '@/lib/supabase/admin'
import { revalidatePath } from 'next/cache'

const AWAITING_APPROVAL = ['in_diagnosis', 'quotation_sent', 'awaiting_authorization']

/**
 * An approved quotation authorizes the work order, so it shows up in Taller "Por iniciar".
 * Orders already further along (a supplement approved during the repair) are left as they are.
 * Approved parts are reserved here too, whoever approves.
 * `changedBy` is null when the customer approves from the email link.
 */
export async function authorizeOnApproval(
  admin: ReturnType<typeof createAdminClient>,
  workOrderId: string,
  changedBy: string | null = null,
) {
  // Before the status check: additional work approved during the repair also needs its parts
  const { error: reserveError } = await admin.rpc('reserve_approved_items', {
    p_work_order_id: workOrderId,
    p_user_id: changedBy,
  })
  // A failed reservation must not block the approval
  if (reserveError) console.error('reserve_approved_items', reserveError.message)

  const { data: order } = await admin
    .from('work_order')
    .select('status')
    .eq('id', workOrderId)
    .single()

  if (!order || !AWAITING_APPROVAL.includes(order.status)) return

  // Conditional update: a double submit only logs the change once
  const { data: updated } = await admin
    .from('work_order')
    .update({ status: 'authorized' })
    .eq('id', workOrderId)
    .eq('status', order.status)
    .select('id')

  if (!updated?.length) return

  await admin.from('work_order_status_log').insert({
    work_order_id: workOrderId,
    from_status:   order.status,
    to_status:     'authorized',
    changed_by:    changedBy,
    reason:        changedBy ? 'Cotización aprobada' : 'Cotización aprobada por el cliente',
  })

  revalidatePath(`/work-orders/${workOrderId}`)
  revalidatePath('/taller')
}
