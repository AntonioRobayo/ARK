import Link from 'next/link'
import { formatCOP, itemMeta, type QuotationItem } from './quotationItems'

interface Finding {
  id: string
  description: string
  status: string
  customer_response: string | null
  notified_at: string | null
  customer_responded_at: string | null
  response_token: string | null
}

interface Quotation {
  id: string
  number: string
  status: string
  sent_at: string | null
  approved_at: string | null
  response_token: string | null
  quotation_item: QuotationItem[] | null
}

export interface AuditEntry {
  id: string
  event: string
  created_at: string
  details: any
}

interface Event {
  at: string
  title: string
  detail?: string
  mine?: boolean
  groups?: { label: string; approved: boolean; items: QuotationItem[] }[]
}

const formatDateTime = (value: string) =>
  new Date(value).toLocaleString('es-CO', {
    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'America/Bogota',
  })

function ItemGroup({ label, approved, items }: { label: string; approved: boolean; items: QuotationItem[] }) {
  const total = items.reduce((sum, i) => sum + Number(i.subtotal), 0)
  return (
    <div className={`mt-2 rounded-xl border p-3 ${approved ? 'border-emerald-200 bg-emerald-50/50' : 'border-gray-200 bg-gray-50'}`}>
      <div className="flex justify-between gap-3 text-xs font-semibold">
        <span className={approved ? 'text-emerald-700' : 'text-gray-500'}>
          {label} {items.length} {items.length === 1 ? 'ítem' : 'ítems'}
        </span>
        <span className={`tabular-nums shrink-0 ${approved ? 'text-gray-900' : 'text-gray-400 line-through'}`}>{formatCOP(total)}</span>
      </div>
      <ul className="mt-2 space-y-2">
        {items.map((i) => (
          <li key={i.id} className="flex items-start gap-2 text-xs">
            <span aria-hidden className={`shrink-0 ${approved ? 'text-emerald-600' : 'text-gray-400'}`}>{approved ? '✓' : '✕'}</span>
            <div className="flex-1 min-w-0">
              <p className="text-gray-800 break-words">{i.description}</p>
              <p className="text-gray-400 break-words">{itemMeta(i)}</p>
            </div>
            <span className="shrink-0 tabular-nums text-gray-600">{formatCOP(i.subtotal)}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** What is still waiting for the customer, with a link to the same screen the email opens. */
export function PendingResponses({ otId, findings, quotations }: {
  otId: string
  findings: Finding[]
  quotations: Quotation[]
}) {
  const requests: { href: string; title: string; detail: string }[] = []

  for (const q of quotations) {
    const items = q.quotation_item ?? []
    if (q.status === 'sent' && q.response_token && items.every((i) => !i.customer_response)) {
      requests.push({
        href: `/quotation/respond/${q.response_token}?ot=${otId}`,
        title: `Cotización ${q.number} por autorizar`,
        detail: `${items.length} ${items.length === 1 ? 'ítem' : 'ítems'}: apruébalos o recházalos uno por uno.`,
      })
    }
  }

  const waiting = findings.filter((f) => f.status === 'notified' && f.response_token)
  for (const token of new Set(waiting.map((f) => f.response_token as string))) {
    const count = waiting.filter((f) => f.response_token === token).length
    requests.push({
      href: `/findings/respond/${token}?ot=${otId}`,
      title: `${count} ${count === 1 ? 'hallazgo' : 'hallazgos'} por responder`,
      detail: 'Dinos cuáles quieres que te coticen.',
    })
  }

  if (requests.length === 0) return null

  return (
    <div className="rounded-2xl border-2 border-orange-300 bg-orange-50 p-5 mb-5">
      <p className="text-sm font-bold text-gray-900 mb-3">El taller espera tu respuesta</p>
      <div className="space-y-3">
        {requests.map((r) => (
          <div key={r.href}>
            <p className="text-sm font-semibold text-gray-800">{r.title}</p>
            <p className="text-xs text-gray-600 mb-2">{r.detail}</p>
            <Link href={r.href} className="block text-center py-3 rounded-xl text-sm font-semibold text-white" style={{ backgroundColor: '#FF7316' }}>
              Revisar y responder
            </Link>
          </div>
        ))}
      </div>
    </div>
  )
}

export function CommunicationsTimeline({ receptionNotifiedAt, findings, quotations, audit }: {
  receptionNotifiedAt: string | null
  findings: Finding[]
  quotations: Quotation[]
  audit: AuditEntry[]
}) {
  const events: Event[] = []

  // Each send is logged; orders from before the log only have the latest date
  const receptions = audit.filter((a) => a.event === 'work_order.reception_notified')
  for (const at of receptions.length ? receptions.map((a) => a.created_at) : receptionNotifiedAt ? [receptionNotifiedAt] : []) {
    events.push({ at, title: 'Te notificaron el ingreso del vehículo' })
  }

  for (const at of new Set(findings.map((f) => f.notified_at).filter(Boolean) as string[])) {
    const sent = findings.filter((f) => f.notified_at === at)
    events.push({
      at,
      title: 'Te enviaron hallazgos a tu correo',
      detail: sent.map((f) => f.description).join(' · '),
    })
  }

  for (const f of findings) {
    if (!f.customer_responded_at) continue
    events.push({
      at: f.customer_responded_at,
      title: f.customer_response === 'approve_quote' ? 'Pediste que te cotizaran' : 'Dejaste como nota, sin cotizar',
      detail: f.description,
      mine: true,
    })
  }

  for (const q of quotations) {
    const sends = audit.filter((a) => a.event === 'quotation.sent' && a.details?.quotation_id === q.id)
    for (const at of sends.length ? sends.map((a) => a.created_at) : q.sent_at ? [q.sent_at] : []) {
      events.push({ at, title: `Te enviaron la cotización ${q.number} para autorizar` })
    }

    const items = q.quotation_item ?? []
    const replies = audit.filter((a) => a.event === 'quotation.customer_responded' && a.details?.quotation_id === q.id)
    for (const reply of replies) {
      const decisions: Record<string, string> = reply.details?.decisions ?? {}
      const groups = [
        { label: 'Aprobaste', approved: true, items: items.filter((i) => decisions[i.id] === 'approved') },
        { label: 'Rechazaste', approved: false, items: items.filter((i) => decisions[i.id] === 'rejected') },
      ].filter((g) => g.items.length > 0)
      events.push({
        at: reply.created_at,
        title: `Respondiste la cotización ${q.number}`,
        groups,
        mine: true,
      })
    }
    if (replies.length === 0 && q.approved_at) {
      const approved = items.filter((i) => i.customer_response !== 'rejected')
      events.push({
        at: q.approved_at,
        title: `El taller registró como aprobada la cotización ${q.number}`,
        groups: approved.length ? [{ label: 'Incluye', approved: true, items: approved }] : [],
      })
    }
  }

  if (events.length === 0) return null
  events.sort((a, b) => Date.parse(b.at) - Date.parse(a.at))

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 mb-5">
      <p className="text-sm font-semibold text-gray-700 mb-4">Comunicaciones y aprobaciones</p>
      <ol className="space-y-4">
        {events.map((e, i) => (
          <li key={i} className="flex gap-3">
            <span aria-hidden className={`mt-1.5 w-2.5 h-2.5 rounded-full shrink-0 ${e.mine ? 'bg-emerald-500' : 'bg-orange-400'}`} />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-gray-800">{e.title}</p>
              {e.detail && <p className="text-xs text-gray-500 mt-0.5 break-words">{e.detail}</p>}
              <p className="text-xs text-gray-400 mt-0.5">{formatDateTime(e.at)}</p>
              {e.groups?.map((g) => <ItemGroup key={g.label} {...g} />)}
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}
