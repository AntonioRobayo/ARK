import type { createAdminClient } from '@/lib/supabase/admin'

// Areas that are part of the process but are not repair work
const NOT_REPAIR = /recep|diagno|calidad|entrega/i

/** Starting work in a repair area moves an approved order to "En reparación". */
export async function startRepairOnWork(
  admin: ReturnType<typeof createAdminClient>,
  workOrderId: string,
  areaId: string,
  userId: string,
) {
  const { data: area } = await admin.from('workshop_area').select('name').eq('id', areaId).single()
  if (!area || NOT_REPAIR.test(area.name)) return

  // Only from "authorized"; the condition also makes a double click log once
  const { data: updated } = await admin
    .from('work_order')
    .update({ status: 'in_execution' })
    .eq('id', workOrderId)
    .eq('status', 'authorized')
    .select('id')

  if (!updated?.length) return

  await admin.from('work_order_status_log').insert({
    work_order_id: workOrderId,
    from_status:   'authorized',
    to_status:     'in_execution',
    changed_by:    userId,
    reason:        'Inicio de trabajo en área',
  })
}
