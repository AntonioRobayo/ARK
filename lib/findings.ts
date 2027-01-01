/**
 * Lifecycle of a finding. The database derives it (see the finding_lifecycle migration) from
 * notification, the customer's answer, linked quotation items and resolved_at; code never sets it by hand.
 * `customer_response` stays as the record of what the customer answered.
 */
export const FINDING_STATUS: Record<string, { label: string; color: string }> = {
  pending:       { label: 'Sin notificar',                   color: 'text-gray-400' },
  notified:      { label: 'Notificado — esperando respuesta', color: 'text-blue-500' },
  to_quote:      { label: 'Por cotizar',                     color: 'text-amber-600 font-medium' },
  noted:         { label: 'Registrado como nota',            color: 'text-purple-600' },
  quoted:        { label: 'En cotización',                   color: 'text-sky-600' },
  quote_sent:    { label: 'Cotización enviada',              color: 'text-blue-600' },
  approved:      { label: 'Aprobado',                        color: 'text-emerald-600 font-medium' },
  rejected:      { label: 'Rechazado',                       color: 'text-red-600' },
  resolved:      { label: 'Resuelto',                        color: 'text-gray-600 font-medium' },
}

/** Statuses the shop can close by hand */
export const RESOLVABLE = ['to_quote', 'noted', 'approved', 'rejected']
