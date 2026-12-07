import { createClient } from '@/lib/supabase/server'
import { notFound } from 'next/navigation'
import Link from 'next/link'
import ProspectoActions from './ProspectoActions'

const STATUS_LABEL: Record<string, string> = {
  nuevo: 'Nuevo',
  contactado: 'Contactado',
  pendiente_seguimiento: 'Pendiente seguimiento',
  seguimiento_enviado: 'Seguimiento enviado',
  respondio: 'Respondió',
  interesado: 'Interesado',
  demo_agendada: 'Demo agendada',
  en_prueba: 'En prueba',
  cliente: 'Cliente',
  no_interesado: 'No interesado',
  cerrado_sin_respuesta: 'Cerrado sin respuesta',
  no_contactar: 'No contactar',
}

const STATUS_COLOR: Record<string, string> = {
  nuevo: 'bg-gray-100 text-gray-700',
  contactado: 'bg-blue-100 text-blue-700',
  pendiente_seguimiento: 'bg-amber-100 text-amber-700',
  seguimiento_enviado: 'bg-sky-100 text-sky-700',
  respondio: 'bg-purple-100 text-purple-700',
  interesado: 'bg-indigo-100 text-indigo-700',
  demo_agendada: 'bg-pink-100 text-pink-700',
  en_prueba: 'bg-orange-100 text-orange-700',
  cliente: 'bg-green-100 text-green-700',
  no_interesado: 'bg-red-100 text-red-700',
  cerrado_sin_respuesta: 'bg-gray-100 text-gray-500',
  no_contactar: 'bg-red-200 text-red-800',
}

export default async function ProspectoDetailPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const supabase = await createClient()

  const { data: prospect } = await (supabase as any)
    .schema('crm')
    .from('prospects')
    .select('*')
    .eq('id', id)
    .single()

  if (!prospect) notFound()

  const { data: events } = await (supabase as any)
    .schema('crm')
    .from('prospect_events')
    .select('id, event, note, from_status, to_status, created_at')
    .eq('prospect_id', id)
    .order('created_at', { ascending: false })

  const { data: templates } = await (supabase as any)
    .schema('crm')
    .from('message_templates')
    .select('id, name, body')
    .order('name')

  return (
    <div className="max-w-3xl space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <Link href="/superadmin/prospeccion" className="text-sm text-gray-400 hover:text-gray-600">
              ← Volver
            </Link>
          </div>
          <h2 className="text-xl font-semibold text-gray-900">{prospect.business_name}</h2>
          <div className="flex items-center gap-2 mt-1">
            <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_COLOR[prospect.status] ?? 'bg-gray-100 text-gray-700'}`}>
              {STATUS_LABEL[prospect.status] ?? prospect.status}
            </span>
            {prospect.segment && (
              <span className="text-xs text-gray-400 capitalize">{prospect.segment.replace(/_/g, ' ')}</span>
            )}
          </div>
        </div>
      </div>

      {/* Info card */}
      <div className="bg-white rounded-xl border border-gray-200 p-5 grid grid-cols-2 md:grid-cols-3 gap-4">
        <Field label="Contacto" value={prospect.contact_name} />
        <Field label="Teléfono" value={prospect.phone} />
        <Field label="Ciudad" value={[prospect.city, prospect.state].filter(Boolean).join(', ')} />
        <Field label="Siguiente contacto" value={prospect.next_contact} />
        <Field label="Fuente" value={prospect.source} />
        <Field label="Creado" value={new Date(prospect.created_at).toLocaleDateString('es-CO')} />
        {prospect.notes && (
          <div className="col-span-2 md:col-span-3">
            <div className="text-xs text-gray-500 mb-0.5">Notas</div>
            <div className="text-sm text-gray-700 whitespace-pre-wrap">{prospect.notes}</div>
          </div>
        )}
      </div>

      {/* Actions panel */}
      <ProspectoActions
        prospectId={id}
        currentStatus={prospect.status}
        phone={prospect.phone}
        contactName={prospect.contact_name ?? prospect.business_name}
        city={prospect.city}
        templates={templates ?? []}
      />

      {/* Event history */}
      <div className="bg-white rounded-xl border border-gray-200 p-5">
        <h3 className="text-sm font-semibold text-gray-700 mb-4">Historial</h3>
        {(events ?? []).length === 0 ? (
          <div className="text-sm text-gray-400">Sin actividad registrada</div>
        ) : (
          <ol className="relative border-l border-gray-200 space-y-4 ml-3">
            {(events ?? []).map((ev: any) => (
              <li key={ev.id} className="ml-4">
                <div className="absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full border border-white bg-gray-300" />
                <div className="text-xs text-gray-400 mb-0.5">
                  {new Date(ev.created_at).toLocaleString('es-CO')}
                </div>
                <div className="text-sm text-gray-800">
                  {ev.event === 'status_change' ? (
                    <>
                      Cambio de estado:{' '}
                      <span className="font-medium">{STATUS_LABEL[ev.from_status] ?? ev.from_status}</span>
                      {' → '}
                      <span className="font-medium">{STATUS_LABEL[ev.to_status] ?? ev.to_status}</span>
                    </>
                  ) : ev.event === 'attempt' ? (
                    'Intento de contacto'
                  ) : ev.event === 'outcome' ? (
                    <>Resultado registrado: <span className="font-medium">{STATUS_LABEL[ev.to_status] ?? ev.to_status}</span></>
                  ) : (
                    ev.event
                  )}
                </div>
                {ev.note && (
                  <div className="text-xs text-gray-500 mt-0.5 italic">{ev.note}</div>
                )}
              </li>
            ))}
          </ol>
        )}
      </div>
    </div>
  )
}

function Field({ label, value }: { label: string; value?: string | null }) {
  return (
    <div>
      <div className="text-xs text-gray-500 mb-0.5">{label}</div>
      <div className="text-sm text-gray-800">{value || '—'}</div>
    </div>
  )
}
