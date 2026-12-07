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

const VALID_SEGMENTS = new Set(['autos', 'motos', 'bicicletas', 'otros'])

const SEGMENT_MAP: Record<string, string> = {
  'autos':       'autos',
  'auto':        'autos',
  'carro':       'autos',
  'carros':      'autos',
  'automovil':   'autos',
  'automóvil':   'autos',
  'motos':       'motos',
  'moto':        'motos',
  'motocicleta': 'motos',
  'bicicletas':  'bicicletas',
  'bicicleta':   'bicicletas',
  'bici':        'bicicletas',
  'otros':       'otros',
}

// ─── CSV parser (sin dependencias externas) ───────────────────────────────────
function detectDelimiter(firstLine: string): string {
  const semicolons = (firstLine.match(/;/g) ?? []).length
  const commas = (firstLine.match(/,/g) ?? []).length
  return semicolons >= commas ? ';' : ','
}

function splitCSVLine(line: string, delimiter: string): string[] {
  const fields: string[] = []
  let current = ''
  let inQuotes = false
  for (let i = 0; i < line.length; i++) {
    const ch = line[i]
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') { current += '"'; i++ }
      else inQuotes = !inQuotes
    } else if (ch === delimiter && !inQuotes) {
      fields.push(current.trim())
      current = ''
    } else {
      current += ch
    }
  }
  fields.push(current.trim())
  return fields
}

function parseCSV(text: string): Record<string, string>[] {
  const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter(l => l.trim())
  if (lines.length < 2) return []
  const delimiter = detectDelimiter(lines[0])
  const headers = splitCSVLine(lines[0], delimiter).map(h =>
    h.toLowerCase()
      .normalize('NFD').replace(/[̀-ͯ]/g, '') // quitar tildes
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_|_$/g, '')
  )
  return lines.slice(1).map(line => {
    const values = splitCSVLine(line, delimiter)
    return Object.fromEntries(headers.map((h, i) => [h, values[i] ?? '']))
  }).filter(row => Object.values(row).some(v => v.trim()))
}

function normalizeSegment(raw: string | undefined): string | null {
  if (!raw) return null
  const key = raw.toLowerCase().trim()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
  return SEGMENT_MAP[key] ?? (VALID_SEGMENTS.has(key) ? key : null)
}

function normalizePhone(raw: string | undefined): string {
  if (!raw) return ''
  return raw.replace(/\s+/g, '').trim()
}

function pick(row: Record<string, string>, ...keys: string[]): string {
  for (const k of keys) { if (row[k]?.trim()) return row[k].trim() }
  return ''
}

// ─── POST: importar CSV (FormData) O JSON (bulk/template) ────────────────────
export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const user = await requireSuperAdmin(supabase)
  if (!user) return NextResponse.json({ error: 'Forbidden' }, { status: 403 })

  const contentType = req.headers.get('content-type') ?? ''

  // ── Importación CSV desde FormData ──────────────────────────────────────────
  if (contentType.includes('multipart/form-data')) {
    const form = await req.formData()
    const file = form.get('file') as File | null
    if (!file) return NextResponse.json({ error: 'No file provided' }, { status: 400 })

    const batchLabel = (form.get('batch') as string | null) ?? new Date().toISOString().slice(0, 10)
    const text = await file.text()
    const rows = parseCSV(text)

    if (rows.length === 0) {
      return NextResponse.json({ error: 'El archivo está vacío o no tiene datos válidos' }, { status: 400 })
    }

    const stats = { total: rows.length, inserted: 0, updated: 0, skipped_dup: 0, dnc: 0, errors: 0, firstError: '' }
    const BATCH = 50

    for (let i = 0; i < rows.length; i += BATCH) {
      const chunk = rows.slice(i, i + BATCH)
      const results = await Promise.allSettled(
        chunk.map(row => {
          const rawPhone = pick(row, 'telefono', 'telefono_e164', 'phone', 'phone_e164')
          const phone = normalizePhone(rawPhone)
          return (supabase as any).rpc('import_prospect', {
            p_business_name: pick(row, 'nombre', 'name', 'negocio', 'business_name', 'nombre_negocio'),
            p_contact_name:  pick(row, 'contacto', 'contact_name', 'nombre_contacto') || null,
            p_phone:         phone || null,
            p_city:          pick(row, 'municipio_localidad', 'municipio', 'ciudad', 'city') || null,
            p_state:         pick(row, 'zona', 'departamento', 'state', 'region') || null,
            p_segment:       normalizeSegment(pick(row, 'tipo', 'segmento', 'segment')),
            p_address:       pick(row, 'direccion', 'address') || null,
            p_notes:         pick(row, 'notas', 'notes') || null,
            p_source:        pick(row, 'origen', 'fuente', 'source') || 'csv',
            p_import_batch:  batchLabel,
          }, { schema: 'crm' })
        })
      )

      for (const r of results) {
        if (r.status === 'rejected') {
          stats.errors++
          if (!stats.firstError) stats.firstError = String(r.reason)
        } else {
          const { data, error } = r.value as any
          if (error) {
            stats.errors++
            if (!stats.firstError) stats.firstError = error.message
          } else {
            const action = data as string
            if (action === 'inserted') stats.inserted++
            else if (action === 'updated') stats.updated++
            else if (action === 'skipped_dup') stats.skipped_dup++
            else if (action === 'dnc') stats.dnc++
          }
        }
      }
    }

    return NextResponse.json(stats)
  }

  // ── JSON: template create o bulk insert ─────────────────────────────────────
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

  // Bulk JSON import: array of prospect objects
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

// ─── PATCH: actualizar template ───────────────────────────────────────────────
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

// ─── DELETE: eliminar template ────────────────────────────────────────────────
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
