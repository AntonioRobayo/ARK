import Link from 'next/link'
import { getOwnedVehicles } from '../history/owned'
import { FREE_VEHICLE_CORRECTION_DAYS, getFreeVehicleId, getPortalLicense } from '@/lib/portal-license'
import { chooseFreeVehicle } from './actions'

const formatDate = (date: Date) =>
  date.toLocaleDateString('es', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'America/Bogota' })

export default async function LicensePage() {
  const { user, admin, vehicles, unlocked } = await getOwnedVehicles()
  const [license, freeId] = await Promise.all([
    getPortalLicense(admin, user.id),
    getFreeVehicleId(admin, user.id, user.email!),
  ])

  const lockedCount = vehicles.filter((v) => !unlocked.has(v.id)).length
  const canChoose = vehicles.length > 1 && license.canChooseFree

  return (
    <div>
      <Link href="/portal" className="inline-block text-sm text-gray-500 hover:text-gray-700 mb-4">← Mis vehículos</Link>
      <h1 className="text-xl font-bold text-gray-900">Mi licencia</h1>
      <p className="text-sm text-gray-500 mt-1 mb-5">
        Un vehículo es gratis. En los demás, el historial, los vencimientos con avisos por correo y los registros propios requieren licencia.
        Las órdenes en el taller y la aprobación de cotizaciones funcionan siempre.
      </p>

      <div className="space-y-3 mb-4">
        {vehicles.map((v) => {
          const open = unlocked.has(v.id)
          const isFree = v.id === freeId
          return (
            <div key={v.id} className={`rounded-2xl border p-4 ${open ? 'border-gray-200 bg-white' : 'border-amber-200 bg-amber-50'}`}>
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-bold text-gray-900">
                    {v.plate?.toUpperCase() ?? '—'}
                    <span className="text-sm font-normal text-gray-500 ml-2">{v.brand} {v.model}</span>
                  </p>
                  <p className={`text-xs mt-0.5 font-medium ${open ? 'text-green-700' : 'text-amber-700'}`}>
                    {!open ? '🔒 Bloqueado' : isFree ? 'Gratis' : 'Licencia activa'}
                  </p>
                </div>
                {canChoose && !isFree && (
                  <form action={chooseFreeVehicle.bind(null, v.id)}>
                    <button type="submit" className="shrink-0 px-3 py-2 rounded-xl border-2 border-gray-300 bg-white text-xs font-semibold text-gray-700 hover:border-orange-300">
                      Usar como gratis
                    </button>
                  </form>
                )}
              </div>
            </div>
          )
        })}
      </div>

      {vehicles.length > 1 && (
        <p className="text-xs text-gray-500 mb-6">
          {!license.chosenAt
            ? `Por defecto es el primero que vinculaste. Puedes elegir otro: tendrás ${FREE_VEHICLE_CORRECTION_DAYS} días para corregir tu elección y luego quedará fijo.`
            : license.canChooseFree
              ? `Puedes corregir tu elección hasta el ${formatDate(license.correctionEndsAt!)}. Después tu vehículo gratuito quedará fijo.`
              : 'Tu vehículo gratuito quedó fijo. Solo cambia si lo traspasas a otro dueño; en otros casos, como pérdida total, escribe a soporte.'}
        </p>
      )}

      {lockedCount > 0 && (
        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <p className="font-bold text-gray-900">Desbloquear {lockedCount === 1 ? 'el vehículo adicional' : `los ${lockedCount} vehículos adicionales`}</p>
          <p className="text-sm text-gray-500 mt-1">El precio y el pago por suscripción estarán disponibles pronto.</p>
          <button
            type="button"
            disabled
            className="mt-3 w-full sm:w-auto px-5 py-2.5 rounded-xl text-sm font-semibold text-white opacity-50 cursor-not-allowed"
            style={{ backgroundColor: '#FF7316' }}
          >
            Próximamente
          </button>
        </div>
      )}
    </div>
  )
}
