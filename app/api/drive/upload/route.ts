import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import {
  getServiceAccountToken, getOtSectionFolder,
  uploadFileToDrive, deleteDriveFile, driveThumbnailUrl,
} from '@/lib/google-drive'
import { validateDriveUpload, DRIVE_MAX_BYTES } from '@/lib/file-validation'
import { rateLimitOrAllow } from '@/lib/rate-limit'

const MAX_BODY_BYTES = DRIVE_MAX_BYTES + 1024 * 1024
const SECTION_RE = /^[a-z0-9_]{1,40}$/
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  // Reject oversized bodies before the multipart payload is parsed into memory
  const contentLength = Number(req.headers.get('content-length'))
  if (!Number.isFinite(contentLength) || contentLength <= 0) {
    return NextResponse.json({ error: 'Content-Length required' }, { status: 411 })
  }
  if (contentLength > MAX_BODY_BYTES) {
    return NextResponse.json({ error: 'El archivo supera el límite de 100 MB.' }, { status: 413 })
  }

  if (!await rateLimitOrAllow(`drive-upload:${user.id}`, 60, 10 * 60 * 1000)) {
    return NextResponse.json({ error: 'Demasiadas subidas. Espera unos minutos.' }, { status: 429 })
  }

  const { data: profile } = await supabase
    .from('user_profile')
    .select('tenant_id')
    .eq('id', user.id)
    .single()

  if (!profile?.tenant_id) return NextResponse.json({ error: 'No tenant' }, { status: 400 })
  const tenantId = profile.tenant_id

  const formData = await req.formData()
  const file = formData.get('file') as File | null
  const workOrderId = formData.get('work_order_id') as string | null
  const vehicleId = formData.get('vehicle_id') as string | null
  const section = (formData.get('section') as string) || 'trabajo'

  if (!file) return NextResponse.json({ error: 'No file' }, { status: 400 })
  if (!workOrderId || !UUID_RE.test(workOrderId)) {
    return NextResponse.json({ error: 'work_order_id required' }, { status: 400 })
  }
  if (!SECTION_RE.test(section)) return NextResponse.json({ error: 'Invalid section' }, { status: 400 })

  const fileError = await validateDriveUpload(file)
  if (fileError) return NextResponse.json({ error: fileError }, { status: 400 })

  const admin = createAdminClient()

  // Everything below is validated before anything is written to Drive
  const [{ data: tenant }, { data: workOrder }] = await Promise.all([
    admin.from('tenants').select('name, gdrive_enabled, gdrive_root_folder_id, gdrive_quota_warning').eq('id', tenantId).single(),
    admin.from('work_order')
      .select('number, vehicle_id, vehicle:vehicle_id(plate, brand, model)')
      .eq('id', workOrderId)
      .eq('tenant_id', tenantId)
      .single(),
  ])

  if (!workOrder) return NextResponse.json({ error: 'Work order not found' }, { status: 404 })
  if (!workOrder.vehicle_id || (vehicleId && vehicleId !== workOrder.vehicle_id)) {
    return NextResponse.json({ error: 'Vehicle does not match work order' }, { status: 400 })
  }

  if (!tenant?.gdrive_enabled || !tenant?.gdrive_root_folder_id) {
    return NextResponse.json({ error: 'Google Drive not configured' }, { status: 412 })
  }

  let accessToken: string
  try {
    accessToken = await getServiceAccountToken()
  } catch {
    return NextResponse.json({ error: 'drive_token_error' }, { status: 503 })
  }

  const shouldWarn = false

  const vehicle = (Array.isArray(workOrder.vehicle) ? workOrder.vehicle[0] : workOrder.vehicle) as { plate: string; brand: string; model: string } | null
  const vehicleIdResolved = workOrder.vehicle_id as string

  let driveFile: Awaited<ReturnType<typeof uploadFileToDrive>>
  try {
    const targetFolderId = await getOtSectionFolder({
      accessToken,
      tenantId,
      tenantName: tenant.name,
      vehicleId: vehicleIdResolved,
      vehiclePlate: vehicle?.plate ?? vehicleIdResolved.slice(0, 8).toUpperCase(),
      vehicleName: vehicle ? `${vehicle.brand} ${vehicle.model}` : '',
      otId: workOrderId,
      otNumber: workOrder.number ?? 0,
      section,
    })

    const arrayBuffer = await file.arrayBuffer()
    const ext = (file.name.split('.').pop() ?? 'jpg').replace(/[^a-zA-Z0-9]/g, '').slice(0, 8) || 'jpg'
    driveFile = await uploadFileToDrive(accessToken, targetFolderId, arrayBuffer, `${Date.now()}.${ext}`, file.type)
  } catch (err) {
    console.error('[drive/upload] Drive error', err)
    return NextResponse.json({ error: 'drive_upload_failed' }, { status: 502 })
  }

  const thumbUrl = driveThumbnailUrl(driveFile.id)

  // Save metadata to Supabase
  const { data: attachment, error: insertErr } = await supabase
    .from('work_order_drive_attachment')
    .insert({
      tenant_id: tenantId,
      work_order_id: workOrderId,
      vehicle_id: vehicleIdResolved,
      section,
      drive_file_id: driveFile.id,
      drive_thumb_url: thumbUrl,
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
    thumb_url: thumbUrl,
    web_view_link: driveFile.webViewLink,
    size_kb: Math.round(file.size / 1024),
    quota_warning: shouldWarn,
  })
}
