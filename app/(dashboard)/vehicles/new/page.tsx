import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import Link from 'next/link'
import { createVehicle } from './actions'
import { getTranslations } from 'next-intl/server'
import { getCatalog } from '@/lib/catalog'
import { CatalogCombobox } from '@/components/CatalogCombobox'
import { VehicleBrandModelFields } from '@/components/VehicleBrandModelFields'
import { redirect } from 'next/navigation'
import { NumberInput } from '@/components/ui/NumberInput'

export default async function NewVehiclePage({
  searchParams,
}: {
  searchParams: Promise<{ customer_id?: string; q?: string; error?: string; redirect?: string }>
}) {
  const { customer_id, q, error, redirect: redirectTo } = await searchParams

  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const adminClient = createAdminClient()
  const { data: myProfile } = await adminClient
    .from('user_profile')
    .select('tenant_id')
    .eq('id', user.id)
    .single()
  if (!myProfile?.tenant_id) redirect('/superadmin')

  const t = await getTranslations('vehicles')

  // ── Step 1: select customer ───────────────────────────────────────────────
  if (!customer_id) {
    let customers: { id: string; first_name: string; last_name: string; phone: string | null; document_number: string | null }[] | null = null

    if (q && q.length >= 2) {
      const { data } = await adminClient
        .from('customer')
        .select('id, first_name, last_name, phone, document_number')
        .eq('tenant_id', myProfile.tenant_id)
        .is('deleted_at', null)
        .or(`first_name.ilike.%${q}%,last_name.ilike.%${q}%,phone.ilike.%${q}%,document_number.ilike.%${q}%`)
        .order('first_name')
        .limit(20)
      customers = data
    }

    return (
      <div className="max-w-xl">
        <div className="flex items-center gap-3 mb-6">
          <Link href="/vehicles" className="text-gray-400 hover:text-gray-600 text-sm">← Volver</Link>
          <h1 className="text-2xl font-bold text-gray-900">{t('new.title')}</h1>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-6 mb-4">
          <h2 className="text-base font-semibold text-gray-900 mb-1">¿A qué cliente pertenece este vehículo?</h2>
          <p className="text-sm text-gray-500 mb-5">Busca el cliente por nombre, teléfono o documento.</p>

          <form method="get" className="flex gap-2 mb-5">
            <input
              name="q"
              type="search"
              defaultValue={q}
              autoFocus
              placeholder="Nombre, teléfono o cédula…"
              className="flex-1 px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-400"
            />
            <button
              type="submit"
              className="px-4 py-2.5 bg-[#FF7316] text-white text-sm rounded-lg hover:bg-[#EA580C] transition-colors font-medium"
            >
              Buscar
            </button>
          </form>

          {customers !== null && customers.length === 0 && (
            <p className="text-sm text-gray-400 text-center py-4">No se encontraron clientes con &ldquo;{q}&rdquo;.</p>
          )}

          {customers && customers.length > 0 && (
            <ul className="divide-y divide-gray-100">
              {customers.map(c => (
                <li key={c.id}>
                  <Link
                    href={`/vehicles/new?customer_id=${c.id}${redirectTo ? `&redirect=${encodeURIComponent(redirectTo)}` : ''}`}
                    className="flex items-center justify-between px-3 py-3 hover:bg-orange-50 rounded-lg transition-colors group"
                  >
                    <div>
                      <p className="font-medium text-gray-900 group-hover:text-[#FF7316] transition-colors">
                        {c.first_name} {c.last_name}
                      </p>
                      <p className="text-xs text-gray-400">
                        {[c.document_number, c.phone].filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    <span className="text-gray-300 group-hover:text-[#FF7316] transition-colors text-lg">→</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>

        <p className="text-sm text-center text-gray-400">
          ¿El cliente no existe aún?{' '}
          <Link
            href="/customers/new"
            className="text-[#FF7316] hover:underline font-medium"
          >
            Crear cliente primero
          </Link>
          {' '}— luego regresa aquí para registrar el vehículo.
        </p>
      </div>
    )
  }

  // ── Step 2: vehicle form (customer already selected) ─────────────────────
  let customer = null
  const { data } = await adminClient
    .from('customer')
    .select('id, first_name, last_name')
    .eq('id', customer_id)
    .eq('tenant_id', myProfile.tenant_id)
    .is('deleted_at', null)
    .single()
  customer = data

  if (!customer) redirect('/vehicles/new')

  const [vehicleTypes, fuelTypes, vehicleBrands, vehicleModels] = await Promise.all([
    getCatalog('vehicle_type'),
    getCatalog('fuel_type'),
    getCatalog('vehicle_brand'),
    getCatalog('vehicle_model'),
  ])

  return (
    <div className="max-w-2xl">
      <div className="flex items-center gap-3 mb-6">
        <Link href="/vehicles/new" className="text-gray-400 hover:text-gray-600 text-sm">← Volver</Link>
        <h1 className="text-2xl font-bold text-gray-900">{t('new.title')}</h1>
      </div>

      {error && (
        <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
          {decodeURIComponent(error)}
        </div>
      )}

      <div className="mb-5 p-3 bg-orange-50 border border-orange-200 rounded-lg text-sm flex items-center justify-between">
        <span className="font-semibold text-gray-900">
          Cliente: {customer.first_name} {customer.last_name}
        </span>
        <Link href="/vehicles/new" className="text-xs text-gray-400 hover:text-gray-600 hover:underline">
          Cambiar
        </Link>
      </div>

      <form action={createVehicle} className="space-y-5 bg-white border border-gray-200 rounded-xl p-6">
        <input type="hidden" name="customer_id" value={customer_id} />
        <input type="hidden" name="redirect_to" value={redirectTo ?? ''} />

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">{t('new.plate')}</label>
            <input name="plate" type="text"
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm uppercase focus:outline-none focus:ring-2 focus:ring-slate-400"
              placeholder="ABC123" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">{t('new.type')}</label>
            <CatalogCombobox
              name="vehicle_type"
              options={vehicleTypes}
              defaultValue="motorcycle"
            />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4">
          <VehicleBrandModelFields
            brandOptions={vehicleBrands}
            modelOptions={vehicleModels}
            required
          />
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">{t('new.year')}</label>
            <input name="year" type="number" min="1990" max={new Date().getFullYear() + 1}
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-400"
              placeholder="2022" />
          </div>
        </div>

        <div className="grid grid-cols-3 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">{t('new.color')}</label>
            <input name="color" type="text"
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-400"
              placeholder="Rojo" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">{t('new.engineCC')}</label>
            <NumberInput name="engine_cc" min={50}
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-400"
              placeholder="190" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">{t('new.mileage')}</label>
            <NumberInput name="current_mileage" min={0}
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-400"
              placeholder="12500" />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">{t('new.fuelType')}</label>
            <CatalogCombobox
              name="fuel_type"
              options={[{ value: '', label: t('new.fuelTypeUnknown') }, ...fuelTypes]}
              defaultValue=""
              placeholder={t('new.fuelTypeUnknown')}
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">{t('new.vin')}</label>
            <input name="vin" type="text"
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-slate-400"
              placeholder="Número de chasis, serie o VIN" />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">{t('new.soatExpiry')}</label>
            <input name="soat_expiry_date" type="date"
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-400" />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1.5">{t('new.tecnomecanicaExpiry')}</label>
            <input name="tecnomecanica_expiry_date" type="date"
              className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-400" />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-gray-700 mb-1.5">{t('new.notes')}</label>
          <textarea name="notes" rows={2}
            className="w-full px-3 py-2.5 border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-slate-400 resize-none"
            placeholder={t('new.notesPlaceholder')} />
        </div>

        <button type="submit" className="w-full bg-[#FF7316] hover:bg-[#EA580C] text-white font-medium py-3 rounded-lg text-sm transition-colors">
          {t('new.submit')}
        </button>
      </form>
    </div>
  )
}
