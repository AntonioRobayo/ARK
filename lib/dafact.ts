const DAFACT_BASE = process.env.DAFACT_API_URL ?? 'https://api.dafact.devassetsconsulting.com/api/v1'

export type DafactDocumentType = 'NIT' | 'CEDULA' | 'CE' | 'PASAPORTE' | 'NIT_EXTRANJERO'

export interface DafactClientData {
  name: string
  documentType: DafactDocumentType
  documentNumber: string
  email: string
}

export interface DafactItem {
  name: string
  quantity: number
  unitPrice: number
  taxRate: number
  externalProductId?: string
}

export interface DafactPayload {
  externalId: string
  paymentMethod: 'CONTADO' | 'CREDITO'
  dueDate?: string
  clientData: DafactClientData
  items: DafactItem[]
  notes?: string
}

export interface DafactResponse {
  id: string
  externalId?: string
  consecutive: string
  status: string
  cufe: string
  pdfUrl?: string
  xmlUrl?: string
  subtotal: number
  taxTotal: number
  total: number
}

export function mapDocumentType(idType: string | null | undefined): DafactDocumentType {
  switch ((idType ?? '').toUpperCase()) {
    case 'NIT': return 'NIT'
    case 'CC':
    case 'CEDULA': return 'CEDULA'
    case 'CE': return 'CE'
    case 'PASAPORTE': return 'PASAPORTE'
    case 'NIT_EXTRANJERO': return 'NIT_EXTRANJERO'
    default: return 'CEDULA'
  }
}

export async function emitDafactInvoice(
  apiKey: string,
  payload: DafactPayload,
  maxRetries = 3,
): Promise<DafactResponse> {
  let lastError: unknown
  for (let i = 0; i < maxRetries; i++) {
    let resp: Response
    try {
      resp = await fetch(`${DAFACT_BASE}/invoices`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      })
    } catch (networkErr) {
      lastError = networkErr
      if (i < maxRetries - 1) {
        await new Promise(r => setTimeout(r, Math.pow(2, i) * 1000))
        continue
      }
      break
    }

    if (resp.status === 503) {
      lastError = new Error('DIAN_UNAVAILABLE')
      if (i < maxRetries - 1) {
        await new Promise(r => setTimeout(r, Math.pow(2, i) * 1000))
        continue
      }
      break
    }

    if (!resp.ok) {
      const body = await resp.json().catch(() => ({}))
      const err = Object.assign(
        new Error(body.message ?? `DAFact error ${resp.status}`),
        { status: resp.status, dafact: body },
      )
      throw err
    }

    return resp.json() as Promise<DafactResponse>
  }
  throw lastError ?? new Error('DAFact DIAN_UNAVAILABLE after retries')
}
