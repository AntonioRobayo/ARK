import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  getServiceAccountToken, getOrCreateFolder,
  uploadFileToDrive, deleteDriveFile,
} from '@/lib/google-drive'
import { validateManualUpload, MANUAL_MAX_BYTES } from '@/lib/file-validation'
import { rateLimitOrAllow } from '@/lib/rate-limit'

export const MANUAL_SECTIONS: Record<string, string> = {
  procedimientos: 'Procedimientos',
  formatos: 'Formatos',
  capacitacion: 'Capacitación',
  seguridad: 'Seguridad',
  garantias: 'Garantías',
  contratos: 'Contratos',
}

const MANUAL_ROLES = ['owner', 'admin', 'shop_manager']
const MAX_BODY_BYTES = MANUAL_MAX_BYTES + 1024 * 1024

export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  const { data: profile } = await supabase
    .from('user_profile')
    .select('tenant_id, role')
    .eq('id', user.id)
    .single()

  if (!profile?.tenant_id) return NextResponse.json({ error: 'No tenant' }, { status: 400 })
  if (!MANUAL_ROLES.includes(profile.role ?? '')) {
    return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
  }
  const tenantId = profile.tenant_id

  const contentLength = Number(req.headers.get('content-length'))
  if (!Number.isFinite(contentLength) || contentLength <= 0) {
    return NextResponse.json({ error: 'Content-Length required' }, { status: 411 })
  }
  if (contentLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'El archivo supera el límite de 20 MB.' }, { status: 413 })
  }

  if (!await rateLimitOrAllow(`drive-manual:${user.id}`, 20, 10 * 60 * 1000)) {
    return NextResponse.json({ error: 'Demasiadas subidas. Espera unos minutos.' }, { status: 429 })
  }

  const admin = createAdminClient()
  const { data: tenant } = await admin
    .from('tenants')
    .select('name, gdrive_enabled, gdrive_root_folder_id')
    .eq('id', tenantId)
    .single()

  if (!tenant?.gdrive_enabled || !tenant?.gdrive_root_folder_id) {
    return NextResponse.json({ error: 'Google Drive not configured' }, { status: 412 })
  }

  const formData = await req.formData()
  const file = formData.get('file') as File | null
  const section = (formData.get('section') as string) || 'procedimientos'

  if (!file) return NextResponse.json({ error: 'No file' }, { status: 400 })
  if (!Object.hasOwn(MANUAL_SECTIONS, section)) {
    return NextResponse.json({ error: 'Invalid section' }, { status: 400 })
  }

  const fileError = await validateManualUpload(file)
  if (fileError) return NextResponse.json({ error: fileError }, { status: 400 })

  const sectionLabel = MANUAL_SECTIONS[section]

  let accessToken: string
  try {
    accessToken = await getServiceAccountToken()
  } catch {
    return NextResponse.json({ error: 'drive_token_error' }, { status: 503 })
  }

  let driveFile: Awaited<ReturnType<typeof uploadFileToDrive>>
  try {
    const manualesFolder = await getOrCreateFolder(accessToken, tenant.gdrive_root_folder_id, 'Manuales')
    const sectionFolder = await getOrCreateFolder(accessToken, manualesFolder, sectionLabel)
    driveFile = await uploadFileToDrive(accessToken, sectionFolder, await file.arrayBuffer(), file.name, file.type)
  } catch (err) {
    console.error('[drive/upload-manual] Drive error', err)
    return NextResponse.json({ error: 'drive_upload_failed' }, { status: 502 })
  }

  const { data: attachment, error: insertErr } = await supabase
    .from('work_order_drive_attachment')
    .insert({
      tenant_id: tenantId,
      work_order_id: null,
      vehicle_id: null,
      section: `manual_${section}`,
      drive_file_id: driveFile.id,
      drive_thumb_url: driveFile.thumbnailLink ?? null,
      original_name: file.name,
      mime_type: file.type,
      size_kb: Math.round(file.size / 1024),
      uploaded_by: user.id,
    })
    .select()
    .single()

  if (insertErr || !attachment) {
    await deleteDriveFile(accessToken, driveFile.id)
    return NextResponse.json({ error: 'db_insert_failed' }, { status: 500 })
  }

  return NextResponse.json({
    id: attachment.id,
    drive_file_id: driveFile.id,
    web_view_link: driveFile.webViewLink,
    name: file.name,
    section,
  })
}
