import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data: profile } = await supabase
    .from('user_profile')
    .select('is_platform_admin')
    .eq('id', user.id)
    .single()
  if (!profile?.is_platform_admin) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }

  const { prospectId, outcome, note, nextDate } = await req.json()
  if (!prospectId || !outcome) {
    return NextResponse.json({ error: 'prospectId and outcome required' }, { status: 400 })
  }

  const { error } = await (supabase as any).rpc('rpc_log_outcome', {
    p_prospect_id: prospectId,
    p_outcome:     outcome,
    p_note:        note ?? null,
    p_next_date:   nextDate ?? null,
  }, { schema: 'crm' })

  if (error) {
    console.error('[crm/outcome]', error)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ ok: true })
}
