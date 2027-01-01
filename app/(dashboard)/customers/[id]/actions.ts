'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'
import { getActorTenant, isUuid } from '@/lib/tenant-guard'

export async function updateCustomer(formData: FormData) {
  const actor = await getActorTenant()
  if (!actor) return

  const customerId = formData.get('customer_id') as string
  if (!isUuid(customerId)) return

  const adminClient = createAdminClient()

  const { error } = await adminClient
    .from('customer')
    .update({
      first_name: (formData.get('first_name') as string).trim(),
      last_name:  (formData.get('last_name') as string)?.trim() || null,
      id_type:    (formData.get('id_type') as string) || null,
      id_number:  (formData.get('id_number') as string)?.trim() || null,
      phone:      (formData.get('phone') as string)?.trim() || null,
      email:      (formData.get('email') as string)?.trim() || null,
      address:    (formData.get('address') as string)?.trim() || null,
      notes:      (formData.get('notes') as string)?.trim() || null,
    })
    .eq('id', customerId)
    .eq('tenant_id', actor.tenantId)

  if (error) {
    redirect(`/customers/${customerId}?error=` + encodeURIComponent(error.message))
  }

  revalidatePath(`/customers/${customerId}`)
  revalidatePath('/customers')
}
