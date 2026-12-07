import { createClient } from '@/lib/supabase/server'
import Link from 'next/link'
import NewProspectModal from './_new-prospect-modal'
import CsvImportButton from './_csv-import-button'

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

export default async function TodosPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; q?: string; page?: string; new?: string }>
}) {
  const { status, q, page: pageStr, new: isNew } = await searchParams
  const PAGE_SIZE = 50
  const page = Math.max(1, parseInt(pageStr ?? '1', 10))

  const supabase = await createClient()
  let query = (supabase as any)
    .schema('crm')
    .from('prospects')
    .select('id, business_name, contact_name, phone, city, state, segment, status, next_contact, created_at', { count: 'exact' })
    .order('created_at', { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1)

  if (status) query = query.eq('status', status)
  if (q) query = query.ilike('business_name', `%${q}%`)

  const { data: prospects, count } = await query
  const total = count ?? 0
  const totalPages = Math.ceil(total / PAGE_SIZE)

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Todos los prospectos</h2>
          <p className="text-sm text-gray-500">{total} registros</p>
        </div>
        <div className="flex gap-2 items-center">
          <form method="GET" className="flex gap-2">
            <select
              name="status"
              defaultValue={status ?? ''}
              className="text-sm border border-gray-300 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-slate-400"
            >
              <option value="">Todos los estados</option>
              {Object.entries(STATUS_LABEL).map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
            <input
              name="q"
              type="search"
              placeholder="Buscar negocio..."
              defaultValue={q ?? ''}
              className="text-sm border border-gray-300 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-slate-400"
            />
            <button
              type="submit"
              className="text-sm px-3 py-1.5 rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200"
            >
              Filtrar
            </button>
          </form>
          <CsvImportButton />
          <NewProspectModal open={isNew === '1'} />
        </div>
      </div>

      <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-gray-100 bg-gray-50">
              <th className="text-left px-4 py-3 font-medium text-gray-600">Negocio</th>
              <th className="text-left px-4 py-3 font-medium text-gray-600">Contacto</th>
              <th className="text-left px-4 py-3 font-medium text-gray-600">Ciudad</th>
              <th className="text-left px-4 py-3 font-medium text-gray-600">Estado</th>
              <th className="text-left px-4 py-3 font-medium text-gray-600">Próx. contacto</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-50">
            {(prospects ?? []).length === 0 ? (
              <tr>
                <td colSpan={5} className="text-center py-10 text-gray-400">
                  No hay prospectos registrados
                </td>
              </tr>
            ) : (
              (prospects ?? []).map((p: any) => (
                <tr key={p.id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-4 py-3">
                    <Link href={`/superadmin/prospeccion/${p.id}`} className="font-medium text-gray-900 hover:underline">
                      {p.business_name}
                    </Link>
                    {p.segment && (
                      <div className="text-xs text-gray-400 capitalize">{p.segment.replace(/_/g, ' ')}</div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-gray-700">{p.contact_name ?? '—'}</td>
                  <td className="px-4 py-3 text-gray-500">{p.city ?? '—'}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_COLOR[p.status] ?? 'bg-gray-100 text-gray-700'}`}>
                      {STATUS_LABEL[p.status] ?? p.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-gray-500 text-xs">
                    {p.next_contact ?? '—'}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {totalPages > 1 && (
        <div className="flex justify-center gap-2">
          {page > 1 && (
            <Link
              href={`?page=${page - 1}${status ? `&status=${status}` : ''}${q ? `&q=${q}` : ''}`}
              className="text-sm px-3 py-1.5 rounded-lg border border-gray-300 hover:bg-gray-50"
            >
              ← Anterior
            </Link>
          )}
          <span className="text-sm text-gray-500 self-center">
            Página {page} de {totalPages}
          </span>
          {page < totalPages && (
            <Link
              href={`?page=${page + 1}${status ? `&status=${status}` : ''}${q ? `&q=${q}` : ''}`}
              className="text-sm px-3 py-1.5 rounded-lg border border-gray-300 hover:bg-gray-50"
            >
              Siguiente →
            </Link>
          )}
        </div>
      )}
    </div>
  )
}
