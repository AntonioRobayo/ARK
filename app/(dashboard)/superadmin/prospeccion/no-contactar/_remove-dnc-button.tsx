'use client'

import { useTransition } from 'react'
import { useRouter } from 'next/navigation'

export default function RemoveDncButton({ id }: { id: string }) {
  const [pending, startTransition] = useTransition()
  const router = useRouter()

  function handleRemove() {
    startTransition(async () => {
      await fetch('/api/super-admin/prospecting/dnc', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      })
      router.refresh()
    })
  }

  return (
    <button
      onClick={handleRemove}
      disabled={pending}
      className="text-xs px-2.5 py-1 rounded-lg bg-red-50 text-red-700 hover:bg-red-100 font-medium transition-colors disabled:opacity-50"
    >
      {pending ? '...' : 'Quitar'}
    </button>
  )
}
