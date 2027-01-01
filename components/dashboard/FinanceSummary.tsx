import Link from 'next/link'

export interface FinanceRow {
  branchId: string | null
  name: string
  collected: number
  invoiced: number
  receivable: number
}

interface Props {
  rangeLabel: string
  scopeLabel: string
  total: { collected: number; invoiced: number; receivable: number }
  pendingInvoiceCount: number
  breakdown: FinanceRow[] | null
}

const cop = (n: number) => `$${Math.round(n).toLocaleString('es-CO')}`

export function FinanceSummary({ rangeLabel, scopeLabel, total, pendingInvoiceCount, breakdown }: Props) {
  return (
    <div className="bg-white border border-gray-200 rounded-xl overflow-hidden">
      <div className="px-4 py-3 border-b border-gray-100 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="font-semibold text-gray-800">Resumen financiero</p>
        <p className="text-xs text-gray-400">{scopeLabel} · {rangeLabel}</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-px bg-gray-100">
        <div className="bg-white p-5 md:col-span-1">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Total cobrado</p>
          <p className="text-4xl font-bold text-emerald-600 mt-2 tabular-nums">{cop(total.collected)}</p>
          <p className="text-xs text-gray-400 mt-1">Pagos recibidos en el período</p>
        </div>
        <div className="bg-white p-5">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Facturado</p>
          <p className="text-2xl font-bold text-gray-900 mt-2 tabular-nums">{cop(total.invoiced)}</p>
          <p className="text-xs text-gray-400 mt-1">Facturas emitidas en el período</p>
        </div>
        <Link href="/billing" className="bg-white p-5 hover:bg-amber-50/40 transition-colors">
          <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">Por cobrar</p>
          <p className="text-2xl font-bold text-amber-600 mt-2 tabular-nums">{cop(total.receivable)}</p>
          <p className="text-xs text-gray-400 mt-1">
            {pendingInvoiceCount} factura{pendingInvoiceCount !== 1 ? 's' : ''} con saldo · a hoy
          </p>
        </Link>
      </div>

      {breakdown && breakdown.length > 0 && (
        <div className="overflow-x-auto border-t border-gray-100">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs font-semibold text-gray-400 uppercase tracking-wide">
                <th className="px-4 py-2.5">Sede</th>
                <th className="px-4 py-2.5 text-right">Cobrado</th>
                <th className="px-4 py-2.5 text-right">Facturado</th>
                <th className="px-4 py-2.5 text-right">Por cobrar</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {breakdown.map(r => (
                <tr key={r.branchId ?? 'none'}>
                  <td className="px-4 py-2.5 text-gray-800">{r.name}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-gray-800">{cop(r.collected)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-gray-600">{cop(r.invoiced)}</td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-amber-700">{cop(r.receivable)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-gray-50 font-semibold">
                <td className="px-4 py-2.5 text-gray-900">Total</td>
                <td className="px-4 py-2.5 text-right tabular-nums text-emerald-700">{cop(total.collected)}</td>
                <td className="px-4 py-2.5 text-right tabular-nums text-gray-900">{cop(total.invoiced)}</td>
                <td className="px-4 py-2.5 text-right tabular-nums text-amber-700">{cop(total.receivable)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </div>
  )
}
