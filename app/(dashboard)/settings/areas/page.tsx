import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import Link from 'next/link'
import { upsertArea, deleteArea } from './actions'

const PRESET_COLORS = ['#6B7280','#EF4444','#F97316','#EAB308','#22C55E','#06B6D4','#3B82F6','#8B5CF6']

export default async function AreasPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const admin = createAdminClient()
  const { data: profile } = await admin.from('user_profile').select('tenant_id').eq('id', user.id).single()
  if (!profile?.tenant_id) redirect('/settings')

  const { data: areas } = await admin
    .from('workshop_area')
    .select('id, name, color, sort_order, is_active, is_system')
    .eq('tenant_id', profile.tenant_id)
    .order('sort_order', { ascending: true })

  const activeAreas = (areas ?? []).filter(a => a.is_active)

  return (
    <div className="max-w-2xl">
      <div className="flex items-center gap-3 mb-6">
        <Link href="/settings" className="text-sm text-gray-400 hover:text-gray-700 transition-colors">
          Configuración
        </Link>
        <span className="text-gray-300">/</span>
        <h1 className="text-xl font-bold text-gray-900">Áreas del Taller</h1>
      </div>

      <p className="text-sm text-gray-500 mb-6">
        Define las áreas o especialidades del taller. Se usarán al asignar técnicos a órdenes de trabajo.
      </p>

      {/* Existing areas */}
      {activeAreas.length > 0 && (
        <div className="bg-white border border-gray-200 rounded-xl divide-y divide-gray-50 mb-6">
          {activeAreas.map(area => (
            <div key={area.id} className="flex items-center gap-3 px-4 py-3">
              <span className="w-4 h-4 rounded-full shrink-0" style={{ backgroundColor: area.color }} />
              <span className="flex-1 font-medium text-gray-900">{area.name}</span>
              {area.is_system ? (
                <span className="text-xs text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">Sistema</span>
              ) : (
                <form action={deleteArea} className="shrink-0">
                  <input type="hidden" name="id" value={area.id} />
                  <button
                    type="submit"
                    className="text-xs text-gray-400 hover:text-red-500 transition-colors px-2 py-1 rounded"
                  >
                    Eliminar
                  </button>
                </form>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Add area form */}
      <div className="bg-white border border-gray-200 rounded-xl p-5">
        <h2 className="font-semibold text-gray-900 mb-4">Nueva área</h2>
        <form action={upsertArea} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">Nombre</label>
            <input
              type="text"
              name="name"
              required
              placeholder="Ej: Mecánica, Electrónica, Carrocería..."
              className="w-full border border-gray-200 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-slate-300"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-2">Color</label>
            <div className="flex gap-2 flex-wrap">
              {PRESET_COLORS.map(c => (
                <label key={c} className="relative cursor-pointer">
                  <input type="radio" name="color" value={c} className="sr-only peer" defaultChecked={c === '#6B7280'} />
                  <span
                    className="block w-7 h-7 rounded-full ring-offset-2 peer-checked:ring-2 peer-checked:ring-slate-500 transition-all"
                    style={{ backgroundColor: c }}
                  />
                </label>
              ))}
            </div>
          </div>
          <button
            type="submit"
            className="bg-[#FF7316] hover:bg-[#EA580C] text-white text-sm font-medium px-5 py-2 rounded-lg transition-colors"
          >
            Agregar área
          </button>
        </form>
      </div>
    </div>
  )
}
