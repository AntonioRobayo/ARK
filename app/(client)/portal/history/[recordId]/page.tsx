import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getOwnedVehicles } from '../owned'
import { RecordForm } from '../RecordForm'

const str = (value: unknown) => (value == null ? '' : String(value))

export default async function EditRecordPage({ params }: { params: Promise<{ recordId: string }> }) {
  const { recordId } = await params
  const { user, admin, vehicles: owned, unlocked } = await getOwnedVehicles()
  const vehicles = owned.filter((v) => unlocked.has(v.id))

  const { data: record } = await admin
    .from('vehicle_service_record')
    .select('*, vehicle_service_record_item(position, description, brand, reference, quantity, unit_cost)')
    .eq('id', recordId)
    .eq('owner_user_id', user.id)
    .or(`created_by_user_id.is.null,created_by_user_id.eq.${user.id}`)
    .maybeSingle()

  if (!record || !vehicles.some((v) => v.id === record.vehicle_id)) notFound()

  const items = [...(record.vehicle_service_record_item ?? [])].sort((a: any, b: any) => a.position - b.position)

  return (
    <div>
      <Link href="/portal/history" className="inline-block text-sm text-gray-500 hover:text-gray-700 mb-4">← Historial</Link>
      <h1 className="text-xl font-bold text-gray-900 mb-5">Editar registro</h1>
      <RecordForm
        recordId={recordId}
        vehicles={vehicles}
        initial={{
          vehicle_id: record.vehicle_id,
          performed_at: record.performed_at,
          title: record.title,
          shop_name: str(record.shop_name),
          mileage: str(record.mileage),
          total_cost: str(record.total_cost),
          notes: str(record.notes),
          items: items.map((i: any) => ({
            description: i.description,
            brand: str(i.brand),
            reference: str(i.reference),
            quantity: str(i.quantity),
            cost: str(i.unit_cost),
          })),
        }}
      />
    </div>
  )
}
