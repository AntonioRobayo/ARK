import { createClient } from '@/lib/supabase/server'

type Funnel = {
  contactados: number
  respondio: number
  interesados: number
  demos: number
  clientes: number
}

type StatusCount = { status: string; count: number }

export default async function EstadisticasPage() {
  const supabase = await createClient()

  const { data: funnel } = await (supabase as any)
    .schema('crm')
    .from('v_funnel')
    .select('*')
    .single() as { data: Funnel | null }

  const { data: rawCounts } = await (supabase as any)
    .schema('crm')
    .from('prospects')
    .select('status')

  const countsByStatus: Record<string, number> = {}
  for (const r of rawCounts ?? []) {
    countsByStatus[r.status] = (countsByStatus[r.status] ?? 0) + 1
  }
  const total = Object.values(countsByStatus).reduce((a, b) => a + b, 0)

  const f = funnel ?? { contactados: 0, respondio: 0, interesados: 0, demos: 0, clientes: 0 }

  const funnelSteps = [
    { label: 'Contactados', value: f.contactados, color: 'bg-blue-500' },
    { label: 'Respondieron', value: f.respondio, color: 'bg-purple-500' },
    { label: 'Interesados', value: f.interesados, color: 'bg-indigo-500' },
    { label: 'Demos agendadas', value: f.demos, color: 'bg-pink-500' },
    { label: 'Clientes', value: f.clientes, color: 'bg-green-500' },
  ]
  const maxFunnel = Math.max(...funnelSteps.map(s => s.value), 1)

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

  return (
    <div className="space-y-6">
      <h2 className="text-lg font-semibold text-gray-900">Estadísticas de prospección</h2>

      {/* KPI tiles */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        {funnelSteps.map(step => (
          <div key={step.label} className="bg-white rounded-xl border border-gray-200 p-4">
            <div className="text-2xl font-bold text-gray-900">{step.value}</div>
            <div className="text-xs text-gray-500 mt-0.5">{step.label}</div>
          </div>
        ))}
      </div>

      {/* Embudo visual */}
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <h3 className="text-sm font-semibold text-gray-700 mb-4">Embudo de conversión</h3>
        <div className="space-y-3">
          {funnelSteps.map(step => (
            <div key={step.label} className="flex items-center gap-3">
              <div className="w-36 text-xs text-gray-600 text-right shrink-0">{step.label}</div>
              <div className="flex-1 bg-gray-100 rounded-full h-5 overflow-hidden">
                <div
                  className={`h-full ${step.color} rounded-full transition-all`}
                  style={{ width: `${Math.round((step.value / maxFunnel) * 100)}%` }}
                />
              </div>
              <div className="w-10 text-xs font-semibold text-gray-700 shrink-0">{step.value}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Distribución por estado */}
      <div className="bg-white rounded-xl border border-gray-200 p-6">
        <h3 className="text-sm font-semibold text-gray-700 mb-4">Distribución por estado — {total} total</h3>
        <div className="space-y-2">
          {Object.entries(countsByStatus)
            .sort(([, a], [, b]) => b - a)
            .map(([status, count]) => (
              <div key={status} className="flex items-center gap-3">
                <div className="w-44 text-xs text-gray-600 text-right shrink-0">
                  {STATUS_LABEL[status] ?? status}
                </div>
                <div className="flex-1 bg-gray-100 rounded-full h-4 overflow-hidden">
                  <div
                    className="h-full bg-slate-500 rounded-full"
                    style={{ width: total > 0 ? `${Math.round((count / total) * 100)}%` : '0%' }}
                  />
                </div>
                <div className="w-10 text-xs font-semibold text-gray-700 shrink-0">{count}</div>
                <div className="w-10 text-xs text-gray-400 shrink-0">
                  {total > 0 ? `${Math.round((count / total) * 100)}%` : '0%'}
                </div>
              </div>
            ))}
        </div>
      </div>
    </div>
  )
}
