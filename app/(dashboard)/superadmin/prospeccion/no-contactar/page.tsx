import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import RemoveDncButton from './_remove-dnc-button'

export default async function NoContactarPage() {
  const supabase = await createClient()

  const { data: dnc } = await (supabase as any)
    .schema('crm')
    .from('do_not_contact')
    .select('id, phone, reason, created_at')
    .order('created_at', { ascending: false })

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Lista No Contactar</h2>
          <p className="text-sm text-gray-500">{(dnc ?? []).length} números bloqueados</p>
        </div>
      </div>

      {(dnc ?? []).length === 0 ? (
        <div className="text-center py-16 text-gray-400 text-sm">
          No hay números en la lista de no contactar
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50">
                <th className="text-left px-4 py-3 font-medium text-gray-600">Teléfono</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Motivo</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Agregado</th>
                <th className="text-right px-4 py-3 font-medium text-gray-600">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {(dnc ?? []).map((row: any) => (
                <tr key={row.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-mono text-gray-900">{row.phone}</td>
                  <td className="px-4 py-3 text-gray-500">{row.reason ?? '—'}</td>
                  <td className="px-4 py-3 text-gray-400 text-xs">
                    {new Date(row.created_at).toLocaleDateString('es-CO', { day: '2-digit', month: 'short', year: 'numeric' })}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <RemoveDncButton id={row.id} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
