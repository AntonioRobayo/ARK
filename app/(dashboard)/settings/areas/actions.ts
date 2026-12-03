'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'

async function getTenantId() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')
  const admin = createAdminClient()
  const { data: profile } = await admin.from('user_profile').select('tenant_id').eq('id', user.id).single()
  if (!profile?.tenant_id) redirect('/settings')
  return { tenantId: profile.tenant_id, userId: user.id, admin }
}

export async function upsertArea(formData: FormData) {
  const { tenantId, admin } = await getTenantId()

  const id    = formData.get('id') as string | null
  const name  = (formData.get('name') as string).trim()
  const color = (formData.get('color') as string) || '#6B7280'

  if (!name) return

  if (id) {
    await admin.from('workshop_area').update({ name, color }).eq('id', id).eq('tenant_id', tenantId)
  } else {
    const { count } = await admin.from('workshop_area').select('*', { count: 'exact', head: true }).eq('tenant_id', tenantId)
    await admin.from('workshop_area').insert({ tenant_id: tenantId, name, color, sort_order: (count ?? 0) })
  }

  revalidatePath('/settings/areas')
}

export async function deleteArea(formData: FormData) {
  const { tenantId, admin } = await getTenantId()
  const id = formData.get('id') as string
  // Soft-delete: mark inactive (preserves history)
  await admin.from('workshop_area').update({ is_active: false }).eq('id', id).eq('tenant_id', tenantId)
  revalidatePath('/settings/areas')
}
