'use server'

import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { redirect } from 'next/navigation'
import { revalidatePath } from 'next/cache'

const CAJA_ROLES = ['owner', 'admin', 'shop_manager', 'receptionist']

// Default payment methods seeded on first use
const DEFAULT_PAYMENT_METHODS = [
  { name: 'Efectivo',          type: 'cash',     is_active: true },
  { name: 'Tarjeta débito',    type: 'card',     is_active: true },
  { name: 'Tarjeta crédito',   type: 'card',     is_active: true },
  { name: 'Transferencia',     type: 'transfer', is_active: true },
  { name: 'Nequi',             type: 'qr',       is_active: true },
  { name: 'DaviPlata',         type: 'qr',       is_active: true },
]

async function getAuthedProfile() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/auth/login')

  const adminClient = createAdminClient()
  const { data: profile } = await adminClient
    .from('user_profile')
    .select('tenant_id, role, first_name, last_name, active_cash_session_id')
    .eq('id', user.id)
    .single()

  if (!profile?.tenant_id) redirect('/dashboard')
  return { user, profile, adminClient }
}

async function logCashEvent(adminClient: ReturnType<typeof createAdminClient>, {
  sessionId, tenantId, eventType, description, performedBy, metadata,
}: {
  sessionId: string
  tenantId: string
  eventType: string
  description: string
  performedBy: string
  metadata?: Record<string, unknown>
}) {
  await adminClient.from('cash_event_log').insert({
    session_id: sessionId,
    tenant_id: tenantId,
    event_type: eventType,
    description,
    performed_by: performedBy,
    metadata: metadata ?? null,
  })
}

// Returns true if a payment method type counts as physical cash in the drawer
function isCashType(type: string | null | undefined): boolean {
  return !type || type === 'cash'
}

export async function seedDefaultPaymentMethods() {
  const { user, profile, adminClient } = await getAuthedProfile()
  if (!CAJA_ROLES.includes(profile.role ?? '')) return

  const { count } = await adminClient
    .from('payment_method')
    .select('*', { count: 'exact', head: true })
    .eq('tenant_id', profile.tenant_id)

  if ((count ?? 0) > 0) return // already seeded

  await adminClient.from('payment_method').insert(
    DEFAULT_PAYMENT_METHODS.map(m => ({ ...m, tenant_id: profile.tenant_id }))
  )

  revalidatePath('/caja')
  revalidatePath('/settings/payment-methods')
}

export async function openCashSession(formData: FormData) {
  const { user, profile, adminClient } = await getAuthedProfile()
  if (!CAJA_ROLES.includes(profile.role ?? '')) return

  const registerId = formData.get('register_id') as string
  const openingAmount = Math.round(parseFloat((formData.get('opening_amount') as string) ?? '0') * 100)
  const openingNotes = (formData.get('opening_notes') as string)?.trim() || null

  if (!registerId) return

  const { data: register } = await adminClient
    .from('cash_register')
    .select('id, name, tenant_id')
    .eq('id', registerId)
    .eq('tenant_id', profile.tenant_id)
    .single()

  if (!register) return

  const { count } = await adminClient
    .from('cash_session')
    .select('*', { count: 'exact', head: true })
    .eq('register_id', registerId)
    .eq('status', 'open')

  if ((count ?? 0) > 0) return

  const { data: session, error } = await adminClient
    .from('cash_session')
    .insert({
      register_id: registerId,
      tenant_id: profile.tenant_id,
      status: 'open',
      opened_by: user.id,
      opening_amount: openingAmount,
      opening_notes: openingNotes,
    })
    .select('id')
    .single()

  if (error || !session) return

  await adminClient
    .from('user_profile')
    .update({ active_cash_session_id: session.id })
    .eq('id', user.id)

  const operatorName = [profile.first_name, profile.last_name].filter(Boolean).join(' ') || user.id

  await logCashEvent(adminClient, {
    sessionId: session.id,
    tenantId: profile.tenant_id,
    eventType: 'session_opened',
    description: `Caja "${register.name}" abierta`,
    performedBy: user.id,
    metadata: {
      register_name: register.name,
      opening_amount: openingAmount,
      opening_notes: openingNotes,
      operator: operatorName,
    },
  })

  revalidatePath('/caja')
}

export async function closeCashSession(formData: FormData) {
  const { user, profile, adminClient } = await getAuthedProfile()
  if (!CAJA_ROLES.includes(profile.role ?? '')) return

  const sessionId = formData.get('session_id') as string
  const closingCounted = Math.round(parseFloat((formData.get('closing_counted') as string) ?? '0') * 100)
  const closingNotes = (formData.get('closing_notes') as string)?.trim() || null

  const { data: session } = await adminClient
    .from('cash_session')
    .select('id, register_id, tenant_id, status, opening_amount, cash_register:register_id(name)')
    .eq('id', sessionId)
    .eq('tenant_id', profile.tenant_id)
    .eq('status', 'open')
    .single()

  if (!session) return

  // Load movements with their payment method type
  const { data: movements } = await adminClient
    .from('cash_movement')
    .select('movement_type, amount, payment_method:payment_method_id(type, name)')
    .eq('session_id', sessionId)

  // Cash expected = opening + cash_incomes - all_withdrawals
  // (withdrawals are always physical cash; non-cash incomes don't go into the drawer)
  let cashIncomes = 0
  let totalWithdrawals = 0
  const nonCashByMethod: Record<string, number> = {}

  for (const m of movements ?? []) {
    const pmType = (Array.isArray(m.payment_method) ? m.payment_method[0] : m.payment_method as any)?.type
    const pmName = (Array.isArray(m.payment_method) ? m.payment_method[0] : m.payment_method as any)?.name

    if (m.movement_type === 'withdrawal') {
      totalWithdrawals += m.amount
    } else {
      if (isCashType(pmType)) {
        cashIncomes += m.amount
      } else {
        const key = pmName ?? pmType ?? 'Otros'
        nonCashByMethod[key] = (nonCashByMethod[key] ?? 0) + m.amount
      }
    }
  }

  const closingExpected = (session.opening_amount ?? 0) + cashIncomes - totalWithdrawals
  const closingDiff = closingCounted - closingExpected

  if (closingDiff !== 0 && !closingNotes) return

  await adminClient
    .from('cash_session')
    .update({
      status: 'closed',
      closed_by: user.id,
      closed_at: new Date().toISOString(),
      closing_expected: closingExpected,
      closing_counted: closingCounted,
      closing_diff: closingDiff,
      closing_notes: closingNotes,
      updated_at: new Date().toISOString(),
    })
    .eq('id', sessionId)
    .eq('tenant_id', profile.tenant_id)

  await adminClient
    .from('user_profile')
    .update({ active_cash_session_id: null })
    .eq('id', user.id)
    .eq('active_cash_session_id', sessionId)

  const registerName = Array.isArray(session.cash_register)
    ? (session.cash_register[0] as any)?.name
    : (session.cash_register as any)?.name
  const operatorName = [profile.first_name, profile.last_name].filter(Boolean).join(' ') || user.id

  await logCashEvent(adminClient, {
    sessionId,
    tenantId: profile.tenant_id,
    eventType: 'session_closed',
    description: `Caja "${registerName ?? sessionId}" cerrada`,
    performedBy: user.id,
    metadata: {
      register_name: registerName,
      closing_expected: closingExpected,
      closing_counted: closingCounted,
      closing_diff: closingDiff,
      closing_notes: closingNotes,
      cash_incomes: cashIncomes,
      withdrawals_total: totalWithdrawals,
      non_cash_by_method: nonCashByMethod,
      operator: operatorName,
    },
  })

  revalidatePath(`/caja/${sessionId}`)
  revalidatePath('/caja')
}

export async function addCashMovement(formData: FormData) {
  const { user, profile, adminClient } = await getAuthedProfile()
  if (!CAJA_ROLES.includes(profile.role ?? '')) return

  const sessionId = formData.get('session_id') as string
  const movementType = formData.get('movement_type') as 'income' | 'withdrawal'
  const amount = Math.round(parseFloat((formData.get('amount') as string) ?? '0') * 100)
  const concept = (formData.get('concept') as string)?.trim()
  const workOrderId = (formData.get('work_order_id') as string)?.trim() || null
  const paymentMethodId = (formData.get('payment_method_id') as string)?.trim() || null

  if (!sessionId || !movementType || amount <= 0 || !concept) return

  // Verify session is open and belongs to tenant
  const { data: session } = await adminClient
    .from('cash_session')
    .select('id, tenant_id, status, cash_register:register_id(name)')
    .eq('id', sessionId)
    .eq('tenant_id', profile.tenant_id)
    .eq('status', 'open')
    .single()

  if (!session) return

  // Verify payment method belongs to this tenant (if provided)
  let paymentMethodName: string | null = null
  let paymentMethodType: string | null = null
  if (paymentMethodId) {
    const { data: pm } = await adminClient
      .from('payment_method')
      .select('name, type')
      .eq('id', paymentMethodId)
      .eq('tenant_id', profile.tenant_id)
      .single()
    if (!pm) return
    paymentMethodName = pm.name
    paymentMethodType = pm.type
  }

  const { data: movement } = await adminClient
    .from('cash_movement')
    .insert({
      session_id: sessionId,
      tenant_id: profile.tenant_id,
      movement_type: movementType,
      amount,
      concept,
      work_order_id: workOrderId,
      payment_method_id: paymentMethodId,
      created_by: user.id,
    })
    .select('id')
    .single()

  if (!movement) return

  const registerName = Array.isArray(session.cash_register)
    ? (session.cash_register[0] as any)?.name
    : (session.cash_register as any)?.name
  const operatorName = [profile.first_name, profile.last_name].filter(Boolean).join(' ') || user.id
  const typeLabel = movementType === 'income' ? 'Ingreso' : 'Retiro'
  const affects_cash = movementType === 'withdrawal' || isCashType(paymentMethodType)

  await logCashEvent(adminClient, {
    sessionId,
    tenantId: profile.tenant_id,
    eventType: 'movement_added',
    description: `${typeLabel} (${paymentMethodName ?? 'Efectivo'}): ${concept}`,
    performedBy: user.id,
    metadata: {
      movement_id: movement.id,
      movement_type: movementType,
      amount,
      concept,
      work_order_id: workOrderId,
      payment_method_id: paymentMethodId,
      payment_method_name: paymentMethodName ?? 'Efectivo',
      payment_method_type: paymentMethodType ?? 'cash',
      affects_cash_balance: affects_cash,
      register_name: registerName,
      operator: operatorName,
    },
  })

  revalidatePath('/caja')
  revalidatePath(`/caja/${sessionId}`)
}
