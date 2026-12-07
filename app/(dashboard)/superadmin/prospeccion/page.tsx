import { createClient } from '@/lib/supabase/server'
import { ColaDiaClient } from './_components/ColaDiaClient'

export default async function ColaDiaPage() {
  const supabase = await createClient()

  const { data: queue } = await (supabase as any)
    .schema('crm')
    .from('v_queue_today')
    .select('*')
    .order('next_contact', { ascending: true, nullsFirst: true })

  const { data: templates } = await (supabase as any)
    .schema('crm')
    .from('message_templates')
    .select('id, name, body')
    .order('name')

  return <ColaDiaClient queue={queue ?? []} templates={templates ?? []} />
}
