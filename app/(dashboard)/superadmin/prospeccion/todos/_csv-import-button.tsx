'use client'

import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'

type ImportStats = {
  total: number
  inserted: number
  updated: number
  skipped_dup: number
  dnc: number
  errors: number
  firstError?: string
}

export default function CsvImportButton() {
  const inputRef = useRef<HTMLInputElement>(null)
  const [pending, startTransition] = useTransition()
  const [result, setResult] = useState<ImportStats | null>(null)
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()

  async function handleFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setResult(null)
    setError(null)

    startTransition(async () => {
      const form = new FormData()
      form.append('file', file)
      form.append('batch', new Date().toISOString().slice(0, 10))

      const res = await fetch('/api/super-admin/prospecting/import', {
        method: 'POST',
        body: form,
      })

      const json = await res.json().catch(() => ({}))

      if (!res.ok) {
        setError(json.error ?? 'Error al importar')
      } else {
        setResult(json as ImportStats)
        router.refresh()
      }

      // Reset input so el mismo archivo se puede volver a subir
      if (inputRef.current) inputRef.current.value = ''
    })
  }

  return (
    <div className="flex flex-col gap-1">
      <input
        ref={inputRef}
        type="file"
        accept=".csv"
        className="hidden"
        onChange={handleFile}
      />
      <button
        onClick={() => inputRef.current?.click()}
        disabled={pending}
        className="text-sm px-4 py-1.5 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50 font-medium transition-colors disabled:opacity-50 whitespace-nowrap"
      >
        {pending ? 'Importando…' : 'Importar CSV'}
      </button>

      {error && (
        <p className="text-xs text-red-600">{error}</p>
      )}

      {result && (
        <p className="text-xs text-gray-600">
          Total: {result.total} · Nuevos: {result.inserted} · Actualizados: {result.updated} · Duplicados: {result.skipped_dup} · DNC: {result.dnc} · Errores: {result.errors}
          {result.firstError ? ` | Primer error: ${result.firstError}` : ''}
        </p>
      )}
    </div>
  )
}
