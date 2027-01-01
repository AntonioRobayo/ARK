import Link from 'next/link'
import { redirect } from 'next/navigation'
import { getOwnedVehicles } from '../owned'
import { RecordForm } from '../RecordForm'

export default async function NewRecordPage({
  searchParams,
}: {
  searchParams: Promise<{ vehicle?: string }>
}) {
  const { vehicle } = await searchParams
  const { vehicles: owned, unlocked } = await getOwnedVehicles()
  const vehicles = owned.filter((v) => unlocked.has(v.id))
  if (vehicles.length === 0) redirect(owned.length > 0 ? '/portal/license' : '/portal')

  const selected = vehicles.find((v) => v.id === vehicle)?.id ?? vehicles[0].id

  return (
    <div>
      <Link href="/portal/history" className="inline-block text-sm text-gray-500 hover:text-gray-700 mb-4">← Historial</Link>
      <h1 className="text-xl font-bold text-gray-900">Registrar mantenimiento</h1>
      <p className="text-sm text-gray-500 mt-1 mb-5">Solo tú verás este registro.</p>
      <RecordForm
        recordId={null}
        vehicles={vehicles}
        initial={{
          vehicle_id: selected,
          performed_at: new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' }),
          title: '', shop_name: '', mileage: '', total_cost: '', notes: '',
          items: [],
        }}
      />
    </div>
  )
}
