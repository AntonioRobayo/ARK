import Link from 'next/link'

export interface QuotableFinding {
  id: string
  description: string
  severity: string | null
  status: string
  customer_response: string | null
  notified_at: string | null
}

interface LinkedItem {
  finding_id: string | null
  customer_response: string | null
  authorization_status: string | null
}

interface QuotationWithItems {
  number: string
  status: string
  quotation_item: LinkedItem[] | null
}

const SEVERITY_COLOR: Record<string, string> = {
  critical: 'bg-red-500',
  moderate: 'bg-orange-400',
}

const QUOTE_STATUS: Record<string, string> = {
  draft: 'borrador',
  sent: 'enviada',
  approved: 'aprobada',
  rejected: 'rechazada',
  expired: 'expirada',
}

function response(f: QuotableFinding) {
  if (f.customer_response === 'approve_quote') return { label: 'Cliente pidió cotizar', color: 'bg-emerald-50 text-emerald-700' }
  if (f.customer_response && f.customer_response !== 'pending') return { label: 'Cliente: dejar como nota', color: 'bg-gray-100 text-gray-500' }
  if (f.notified_at) return { label: 'Esperando respuesta', color: 'bg-blue-50 text-blue-700' }
  return { label: 'Sin notificar al cliente', color: 'bg-gray-100 text-gray-500' }
}

/** Every finding of the order: what the customer answered and whether it is already quoted. */
export default function FindingsCard({ findings, quotations, quoteHref }: {
  findings: QuotableFinding[]
  quotations: QuotationWithItems[]
  /** Link that preselects a finding in the item form; null when the quotation cannot take items */
  quoteHref: ((findingId: string) => string) | null
}) {
  if (findings.length === 0) return null

  const rows = findings.map(f => {
    const quotes = quotations.flatMap(q => {
      const items = (q.quotation_item ?? []).filter(i => i.finding_id === f.id)
      if (items.length === 0) return []
      const dead = q.status === 'rejected' || q.status === 'expired'
        || items.every(i => i.customer_response === 'rejected' || i.authorization_status === 'rejected')
      const state = q.status === 'rejected' || q.status === 'expired' ? QUOTE_STATUS[q.status]
        : dead ? 'rechazado por el cliente'
        : QUOTE_STATUS[q.status] ?? q.status
      return [{ label: `En ${q.number.split('-').slice(-2).join('-')} · ${state}`, dead }]
    })
    const covered = quotes.some(q => !q.dead)
    const pending = !covered && f.customer_response === 'approve_quote' && f.status !== 'resolved'
    return { f, quotes, covered, pending }
  }).sort((a, b) => Number(b.pending) - Number(a.pending) || Number(a.covered) - Number(b.covered))

  const pendingCount = rows.filter(r => r.pending).length

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
        <h2 className="text-sm font-semibold text-gray-700">Hallazgos de esta orden</h2>
        {pendingCount > 0 && (
          <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
            {pendingCount} por cotizar
          </span>
        )}
      </div>
      <div className="divide-y divide-gray-100">
        {rows.map(({ f, quotes, covered, pending }) => {
          const answer = response(f)
          return (
            <div key={f.id} className="py-3 flex items-start gap-3">
              <span className={`mt-1.5 w-2.5 h-2.5 rounded-full shrink-0 ${SEVERITY_COLOR[f.severity ?? ''] ?? 'bg-gray-300'}`} />
              <div className="flex-1 min-w-0">
                <p className="text-sm text-gray-900 break-words">{f.description}</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5 text-xs font-medium">
                  <span className={`px-1.5 py-0.5 rounded ${answer.color}`}>{answer.label}</span>
                  {quotes.map(q => (
                    <span key={q.label} className={`px-1.5 py-0.5 rounded ${q.dead ? 'bg-red-50 text-red-700' : 'bg-green-100 text-green-800'}`}>
                      {q.label}
                    </span>
                  ))}
                  {f.status === 'resolved' && <span className="px-1.5 py-0.5 rounded bg-gray-200 text-gray-700">Resuelto</span>}
                  {!covered && f.status !== 'resolved' && (
                    <span className={`px-1.5 py-0.5 rounded ${pending ? 'bg-amber-100 text-amber-800' : 'bg-gray-100 text-gray-500'}`}>
                      {pending ? 'Falta cotizar' : 'Sin cotizar'}
                    </span>
                  )}
                </div>
              </div>
              {quoteHref && (
                <Link
                  href={quoteHref(f.id)}
                  className="shrink-0 text-xs px-3 py-1.5 border border-[#FF7316] text-[#FF7316] font-medium rounded-lg hover:bg-orange-50 transition-colors"
                >
                  {covered ? 'Agregar' : 'Cotizar'}
                </Link>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
