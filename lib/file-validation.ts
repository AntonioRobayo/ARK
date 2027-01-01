/**
 * Server-side file validation using magic bytes (actual file content).
 *
 * Three validators:
 *  - validateAdImageUpload  → solo imágenes (ads del superadmin)
 *  - validateDriveUpload    → imágenes + videos (adjuntos de OT)
 *  - validateManualUpload   → imágenes + PDF (documentos del taller)
 */

// ── Magic-byte detection ──────────────────────────────────────────────────────

function readStr(buf: Uint8Array, offset: number, len: number): string {
  return Array.from(buf.slice(offset, offset + len))
    .map(b => String.fromCharCode(b))
    .join('')
}

export function detectMimeType(buf: Uint8Array): string | null {
  if (buf.length < 12) return null

  // JPEG: FF D8 FF
  if (buf[0] === 0xFF && buf[1] === 0xD8 && buf[2] === 0xFF) return 'image/jpeg'

  // PNG: 89 50 4E 47
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) return 'image/png'

  // GIF: GIF87a / GIF89a
  if (buf[0] === 0x47 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x38) return 'image/gif'

  // WebP: RIFF....WEBP
  if (
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
    buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
  ) return 'image/webp'

  // PDF: %PDF
  if (buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46) return 'application/pdf'

  // WebM / MKV: 1A 45 DF A3
  if (buf[0] === 0x1A && buf[1] === 0x45 && buf[2] === 0xDF && buf[3] === 0xA3) return 'video/webm'

  // AVI: RIFF....AVI
  if (
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
    buf[8] === 0x41 && buf[9] === 0x56 && buf[10] === 0x49 && buf[11] === 0x20
  ) return 'video/avi'

  // ISOBMFF containers: bytes[4..7] == 'ftyp'
  // Covers MP4, MOV, HEIC, 3GP, M4V — distinguish by brand bytes[8..11]
  if (readStr(buf, 4, 4) === 'ftyp') {
    const brand = readStr(buf, 8, 4).toLowerCase()
    // HEIC / HEIF brands
    if (['heic', 'heix', 'heim', 'heis', 'mif1', 'msf1', 'hevc'].includes(brand)) return 'image/heic'
    // Everything else is a video container (mp4, mov, m4v, 3gp…)
    return 'video/mp4'
  }

  return null
}

// ── Allowlists ────────────────────────────────────────────────────────────────

const IMAGE_TYPES  = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/heic'])
const VIDEO_TYPES  = new Set(['video/mp4', 'video/webm', 'video/avi'])
const DOC_TYPES    = new Set(['application/pdf'])

// ── Size limits ───────────────────────────────────────────────────────────────

export const AD_IMAGE_MAX_BYTES    = 2  * 1024 * 1024   //   2 MB
export const DRIVE_MAX_BYTES       = 100 * 1024 * 1024  // 100 MB (videos)
export const MANUAL_MAX_BYTES      = 20  * 1024 * 1024  //  20 MB

// ── Validators ────────────────────────────────────────────────────────────────

/** Solo imágenes estáticas — para upload de imágenes de anuncios (superadmin). */
export async function validateAdImageUpload(file: File): Promise<string | null> {
  if (file.size > AD_IMAGE_MAX_BYTES) return 'El archivo supera el límite de 2 MB.'
  const buf = new Uint8Array(await file.arrayBuffer())
  const detected = detectMimeType(buf)
  if (!detected || !IMAGE_TYPES.has(detected)) {
    return 'Tipo de archivo no permitido. Solo se aceptan imágenes (JPEG, PNG, GIF, WebP, HEIC).'
  }
  return null
}

/** Imágenes y videos — para adjuntos de órdenes de trabajo. */
export async function validateDriveUpload(file: File): Promise<string | null> {
  if (file.size > DRIVE_MAX_BYTES) return 'El archivo supera el límite de 100 MB.'
  const buf = new Uint8Array(await file.slice(0, 32).arrayBuffer())
  const detected = detectMimeType(buf)
  if (!detected || (!IMAGE_TYPES.has(detected) && !VIDEO_TYPES.has(detected))) {
    return 'Tipo de archivo no permitido. Solo se aceptan imágenes y videos.'
  }
  return null
}

/** Imágenes y PDFs — para documentos del manual del taller. */
export async function validateManualUpload(file: File): Promise<string | null> {
  if (file.size > MANUAL_MAX_BYTES) return 'El archivo supera el límite de 20 MB.'
  const buf = new Uint8Array(await file.slice(0, 32).arrayBuffer())
  const detected = detectMimeType(buf)
  if (!detected || (!IMAGE_TYPES.has(detected) && !DOC_TYPES.has(detected))) {
    return 'Tipo de archivo no permitido. Solo se aceptan imágenes y documentos PDF.'
  }
  return null
}
