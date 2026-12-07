import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'

async function requireSuperAdmin(supabase: Awaited<ReturnType<typeof createClient>>) {
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return null
  const { data: profile } = await supabase
    .from('user_profile')
    .select('is_platform_admin')
    .eq('id', user.id)
    .single()
  return profile?.is_platform_admin ? user : null
}

export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const user = await requireSuperAdmin(supabase)
  if (!user) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const { phone, reason, prospectId } = await req.json()
  if (!phone) return NextResponse.json({ error: 'phone required' }, { status: 400 })

  const { error } = await (supabase as any)
    .schema('crm')
    .from('do_not_contact')
    .insert({ phone, reason: reason ?? null, added_by: user.id })

  if (error) {
    console.error('[crm/dnc POST]', error)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  // If a prospect was linked, update its status
  if (prospectId) {
    await (supabase as any)
      .schema('crm')
      .from('prospects')
      .update({ status: 'no_contactar' })
      .eq('id', prospectId)
  }

  return NextResponse.json({ ok: true })
}

export async function DELETE(req: NextRequest) {
  const supabase = await createClient()
  const user = await requireSuperAdmin(supabase)
  if (!user) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const { id } = await req.json()
  if (!id) return NextResponse.json({ error: 'id required' }, { status: 400 })

  const { error } = await (supabase as any)
    .schema('crm')
    .from('do_not_contact')
    .delete()
    .eq('id', id)

  if (error) {
    console.error('[crm/dnc DELETE]', error)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ ok: true })
}
