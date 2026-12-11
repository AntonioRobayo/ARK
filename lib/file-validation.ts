/**
 * Server-side file validation using magic bytes (actual file content),
 * not client-supplied MIME type.
 */

type MagicEntry = { mime: string; bytes: number[]; offset?: number }

const MAGIC: MagicEntry[] = [
  { mime: 'image/jpeg',  bytes: [0xFF, 0xD8, 0xFF] },
  { mime: 'image/png',   bytes: [0x89, 0x50, 0x4E, 0x47] },
  { mime: 'image/gif',   bytes: [0x47, 0x49, 0x46, 0x38] },
  { mime: 'image/webp',  bytes: [0x52, 0x49, 0x46, 0x46], offset: 0 },
  { mime: 'application/pdf', bytes: [0x25, 0x50, 0x44, 0x46] },
]

function matchesMagic(buf: Uint8Array, entry: MagicEntry): boolean {
  const off = entry.offset ?? 0
  for (let i = 0; i < entry.bytes.length; i++) {
    if (buf[off + i] !== entry.bytes[i]) return false
  }
  return true
}

/** Returns the detected MIME type, or null if unrecognised. */
export function detectMimeType(buf: Uint8Array): string | null {
  // WebP: 'RIFF' at 0 + 'WEBP' at 8
  if (
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
    buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
  ) return 'image/webp'

  for (const entry of MAGIC) {
    if (entry.mime === 'image/webp') continue
    if (matchesMagic(buf, entry)) return entry.mime
  }
  return null
}

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp'])
const ALLOWED_DRIVE_TYPES = new Set([
  'image/jpeg', 'image/png', 'image/gif', 'image/webp',
  'application/pdf',
])

/**
 * Validates an uploaded file against the allowlist.
 * Returns an error string, or null if valid.
 */
export async function validateImageUpload(file: File): Promise<string | null> {
  const buf = new Uint8Array(await file.arrayBuffer())
  const detected = detectMimeType(buf)
  if (!detected || !ALLOWED_IMAGE_TYPES.has(detected)) {
    return 'Tipo de archivo no permitido. Solo se aceptan imágenes (JPEG, PNG, GIF, WebP).'
  }
  return null
}

export const DRIVE_MAX_BYTES = 10 * 1024 * 1024 // 10 MB

export async function validateDriveUpload(file: File): Promise<string | null> {
  if (file.size > DRIVE_MAX_BYTES) {
    return 'El archivo supera el límite de 10 MB.'
  }
  const buf = new Uint8Array(await file.arrayBuffer())
  const detected = detectMimeType(buf)
  if (!detected || !ALLOWED_DRIVE_TYPES.has(detected)) {
    return 'Tipo de archivo no permitido. Solo se aceptan imágenes y documentos PDF.'
  }
  return null
}
