'use client'

interface Props {
  invoiceId: string
  label: string
  confirmMessage: string
  action: (formData: FormData) => Promise<void>
}

export function VoidInvoiceButton({ invoiceId, label, confirmMessage, action }: Props) {
  return (
    <form action={action}>
      <input type="hidden" name="invoice_id" value={invoiceId} />
      <button
        type="submit"
        className="w-full border border-red-200 text-red-500 hover:bg-red-50 font-medium py-2 rounded-lg text-sm transition-colors"
        onClick={e => { if (!confirm(confirmMessage)) e.preventDefault() }}
      >
        {label}
      </button>
    </form>
  )
}
