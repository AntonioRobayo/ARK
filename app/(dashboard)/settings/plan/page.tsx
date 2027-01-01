import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { calculateMonthly, formatCOP } from '@/lib/billing'
import { UpgradeCTA } from './UpgradeCTA'

function daysUntil(dateStr: string | null): number | null {
  if (!dateStr) return null
  const diff = new Date(dateStr).getTime() - Date.now()
  return Math.ceil(diff / 86_400_000)
}

function StatusBadge({ isTrial, isActive, daysLeft }: { isTrial: boolean; isActive: boolean; daysLeft: number | null }) {
  if (isTrial) {
    if (daysLeft !== null && daysLeft <= 3) {
      return <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-red-100 text-red-700">Trial · {daysLeft}d restantes</span>
    }
    return <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-100 text-amber-700">Trial gratuito</span>
  }
  if (!isActive) return <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-gray-100 text-gray-500">Inactivo</span>
  if (daysLeft !== null && daysLeft <= 7) return <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-red-100 text-red-700">Vence en {daysLeft}d</span>
  if (daysLeft !== null && daysLeft <= 30) return <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-100 text-amber-700">Vence en {daysLeft}d</span>
  return <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-700">Activo</span>
}

function ExpiryBar({ daysLeft, totalDays }: { daysLeft: number; totalDays: number }) {
  const pct = Math.max(0, Math.min(100, (daysLeft / totalDays) * 100))
  const color = daysLeft <= 7 ? '#EF4444' : daysLeft <= 30 ? '#F59E0B' : '#10B981'
  return (
    <div className="w-full bg-gray-100 rounded-full h-1.5 mt-1">
      <div className="h-1.5 rounded-full transition-all" style={{ width: `${pct}%`, backgroundColor: color }} />
    </div>
  )
}

export default async function PlanPage() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const { data: myProfile } = await supabase
    .from('user_profile')
    .select('tenant_id, role')
    .eq('id', user.id)
    .single()

  if (!myProfile?.tenant_id) redirect('/settings')

  const admin = createAdminClient()

  const [{ data: tenant }, { count: userCount }, { count: branchCount2 }] = await Promise.all([
    admin.from('tenants')
      .select('name, plan, plan_expires_at, is_active, contracted_branches')
      .eq('id', myProfile.tenant_id)
      .single(),
    admin.from('user_profile')
      .select('*', { count: 'exact', head: true })
      .eq('tenant_id', myProfile.tenant_id)
      .eq('is_active', true),
    admin.from('branch')
      .select('*', { count: 'exact', head: true })
      .eq('tenant_id', myProfile.tenant_id)
      .is('deleted_at', null),
  ])

  if (!tenant) redirect('/settings')

  const isTrial = tenant.plan === 'trial' || !tenant.is_active

  let licensePlan: {
    name: string
    description: string | null
    price_per_user: number | null
    min_monthly: number | null
    max_users: number | null
    min_users: number | null
    price_per_extra_branch: number | null
  } | null = null

  if (tenant.plan && tenant.plan !== 'trial') {
    const { data } = await admin
      .from('license_plan')
      .select('name, description, price_per_user, min_monthly, max_users, min_users, price_per_extra_branch')
      .eq('slug', tenant.plan)
      .single()
    licensePlan = data
  }

  const activeUsers   = userCount ?? 0
  const branchCount   = branchCount2 ?? 1
  const maxUsers      = licensePlan?.max_users ?? 3
  const contractedBranches = tenant.contracted_branches ?? 1
  const daysLeft      = daysUntil(tenant.plan_expires_at)
  const expiresLabel  = tenant.plan_expires_at
    ? new Date(tenant.plan_expires_at).toLocaleDateString('es-CO', { day: '2-digit', month: 'long', year: 'numeric' })
    : '—'

  const billing = licensePlan ? calculateMonthly(
    {
      price_per_user:         licensePlan.price_per_user,
      min_monthly:            licensePlan.min_monthly,
      price_per_extra_branch: licensePlan.price_per_extra_branch,
    },
    activeUsers,
    branchCount,
  ) : null

  const isOwner = myProfile.role === 'owner'

  return (
    <div className="max-w-2xl">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <Link href="/settings" className="text-gray-400 hover:text-gray-600 transition-colors">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M19 12H5M12 19l-7-7 7-7"/>
          </svg>
        </Link>
        <div>
          <h1 className="text-xl font-semibold text-gray-900">Mi Licencia</h1>
          <p className="text-sm text-gray-400">Estado y detalles de tu plan ARK</p>
        </div>
      </div>

      {/* Plan card */}
      <div className="bg-white border border-gray-200 rounded-2xl overflow-hidden mb-4">
        <div className="px-6 pt-6 pb-5">
          <div className="flex items-start justify-between mb-1">
            <h2 className="text-lg font-bold text-gray-900">
              {licensePlan?.name ?? (isTrial ? 'Trial gratuito' : 'Plan ARK')}
            </h2>
            <StatusBadge isTrial={isTrial} isActive={tenant.is_active} daysLeft={daysLeft} />
          </div>
          {licensePlan?.description && (
            <p className="text-sm text-gray-400 mb-4">{licensePlan.description}</p>
          )}
          {isTrial && (
            <p className="text-sm text-gray-500 mb-4">
              Explora ARK sin costo. Al terminar el período de prueba podrás activar un plan de pago.
            </p>
          )}

          {/* Expiry row */}
          {tenant.plan_expires_at && (
            <div className="mt-4 mb-1">
              <div className="flex items-center justify-between text-sm mb-1">
                <span className="text-gray-500">Vencimiento</span>
                <span className="font-medium text-gray-800">{expiresLabel}</span>
              </div>
              {daysLeft !== null && daysLeft >= 0 && (
                <ExpiryBar daysLeft={daysLeft} totalDays={isTrial ? 14 : 30} />
              )}
              {daysLeft !== null && daysLeft < 0 && (
                <p className="text-xs text-red-600 mt-1">Venció hace {Math.abs(daysLeft)} día{Math.abs(daysLeft) !== 1 ? 's' : ''}</p>
              )}
            </div>
          )}
        </div>

        {/* Usage grid */}
        <div className="border-t border-gray-100 grid grid-cols-2 divide-x divide-gray-100">
          <div className="px-6 py-4">
            <p className="text-xs text-gray-400 mb-1">Usuarios activos</p>
            <p className="text-xl font-bold text-gray-900">
              {activeUsers}
              <span className="text-sm font-normal text-gray-400 ml-1">/ {maxUsers === 999 ? '∞' : maxUsers}</span>
            </p>
            {activeUsers >= maxUsers && maxUsers !== 999 && (
              <p className="text-xs text-amber-600 mt-0.5">Límite alcanzado</p>
            )}
          </div>
          <div className="px-6 py-4">
            <p className="text-xs text-gray-400 mb-1">Sucursales</p>
            <p className="text-xl font-bold text-gray-900">
              {branchCount}
              <span className="text-sm font-normal text-gray-400 ml-1">/ {contractedBranches}</span>
            </p>
            {branchCount >= contractedBranches && (
              <p className="text-xs text-amber-600 mt-0.5">Límite alcanzado</p>
            )}
          </div>
        </div>

        {/* Monthly cost */}
        {billing && (
          <div className="border-t border-gray-100 px-6 py-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs text-gray-400 mb-0.5">Costo mensual estimado</p>
                {billing.minApplied && (
                  <p className="text-xs text-gray-400">(mínimo aplicado por plan)</p>
                )}
              </div>
              <p className="text-2xl font-bold text-gray-900">{formatCOP(billing.total)}</p>
            </div>
            {billing.branchTotal > 0 && (
              <div className="mt-2 text-xs text-gray-400 space-y-0.5">
                <div className="flex justify-between">
                  <span>Licencia ({activeUsers} usuario{activeUsers !== 1 ? 's' : ''})</span>
                  <span>{formatCOP(billing.licenseTotal)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Sucursales adicionales ({billing.extraBranches})</span>
                  <span>{formatCOP(billing.branchTotal)}</span>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* CTA block — only for owner */}
      {isOwner && <UpgradeCTA workshopName={tenant.name} />}

      {!isOwner && (
        <p className="text-sm text-gray-400 text-center mt-2">
          Solo el propietario puede gestionar el plan. Contacta al administrador del taller.
        </p>
      )}
    </div>
  )
}
