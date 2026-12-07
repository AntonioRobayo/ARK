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

const VALID_SEGMENTS = new Set([
  'restaurante', 'gastrobar_bar', 'hotel', 'campestre_eventos',
])

// POST: bulk import prospects OR create/update a template
export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const user = await requireSuperAdmin(supabase)
  if (!user) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const body = await req.json()

  // Template creation: { template: { name, body } }
  if (body?.template) {
    const { name, body: tmplBody } = body.template
    if (!name || !tmplBody) {
      return NextResponse.json({ error: 'name and body required' }, { status: 400 })
    }
    const { error } = await (supabase as any)
      .schema('crm')
      .from('message_templates')
      .insert({ name, body: tmplBody, created_by: user.id })

    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  }

  // Bulk import: array of prospect objects
  if (!Array.isArray(body)) {
    return NextResponse.json({ error: 'Expected an array of prospects' }, { status: 400 })
  }

  const records = body.map((r: any) => ({
    business_name: r.business_name ?? r.nombre_negocio ?? r['Nombre del negocio'] ?? '',
    contact_name:  r.contact_name  ?? r.contacto        ?? r['Contacto']           ?? null,
    phone:         r.phone         ?? r.telefono         ?? r['Teléfono']           ?? null,
    city:          r.city          ?? r.ciudad           ?? r['Ciudad']             ?? null,
    state:         r.state         ?? r.departamento     ?? r['Departamento']       ?? null,
    segment:       VALID_SEGMENTS.has(r.segment) ? r.segment : null,
    notes:         r.notes ?? r.notas ?? null,
    source:        r.source ?? 'manual',
  })).filter(r => r.business_name)

  if (records.length === 0) {
    return NextResponse.json({ error: 'No valid records found' }, { status: 400 })
  }

  const { error } = await (supabase as any)
    .schema('crm')
    .from('prospects')
    .insert(records)

  if (error) {
    console.error('[crm/import POST]', error)
    return NextResponse.json({ error: error.message }, { status: 500 })
  }

  return NextResponse.json({ ok: true, imported: records.length })
}

// PATCH: update a template
export async function PATCH(req: NextRequest) {
  const supabase = await createClient()
  const user = await requireSuperAdmin(supabase)
  if (!user) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const templateId = req.nextUrl.searchParams.get('templateId')
  if (!templateId) return NextResponse.json({ error: 'templateId required' }, { status: 400 })

  const { template } = await req.json()
  if (!template?.name || !template?.body) {
    return NextResponse.json({ error: 'name and body required' }, { status: 400 })
  }

  const { error } = await (supabase as any)
    .schema('crm')
    .from('message_templates')
    .update({ name: template.name, body: template.body })
    .eq('id', templateId)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}

// DELETE: delete a template
export async function DELETE(req: NextRequest) {
  const supabase = await createClient()
  const user = await requireSuperAdmin(supabase)
  if (!user) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const templateId = req.nextUrl.searchParams.get('templateId')
  if (!templateId) return NextResponse.json({ error: 'templateId required' }, { status: 400 })

  const { error } = await (supabase as any)
    .schema('crm')
    .from('message_templates')
    .delete()
    .eq('id', templateId)

  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
