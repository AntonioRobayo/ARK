'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'

type Template = { id: string; name: string; body: string; created_at: string }

export default function TemplateEditor({ templates }: { templates: Template[] }) {
  const [editing, setEditing] = useState<Template | null>(null)
  const [creating, setCreating] = useState(false)
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()

  async function handleSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    const form = e.currentTarget
    const { name, body } = Object.fromEntries(new FormData(form)) as { name: string; body: string }

    startTransition(async () => {
      const url = '/api/super-admin/prospecting/import'
      const isUpdate = editing !== null

      const res = await fetch(
        isUpdate
          ? `/api/super-admin/prospecting/import?templateId=${editing.id}`
          : '/api/super-admin/prospecting/import',
        {
          method: isUpdate ? 'PATCH' : 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ template: { name, body }, templateId: editing?.id }),
        }
      )

      if (!res.ok) {
        const j = await res.json().catch(() => ({}))
        setError(j.error ?? 'Error al guardar la plantilla')
        return
      }

      setEditing(null)
      setCreating(false)
      router.refresh()
    })
  }

  async function handleDelete(id: string) {
    startTransition(async () => {
      await fetch(`/api/super-admin/prospecting/import?templateId=${id}`, {
        method: 'DELETE',
      })
      router.refresh()
    })
  }

  const form = editing ?? (creating ? { id: '', name: '', body: '', created_at: '' } : null)

  return (
    <div className="grid md:grid-cols-2 gap-4">
      {/* List */}
      <div className="space-y-2">
        <div className="flex justify-end">
          <button
            onClick={() => { setCreating(true); setEditing(null) }}
            className="ark-btn-primary text-sm px-4 py-1.5 rounded-lg font-medium"
          >
            + Nueva plantilla
          </button>
        </div>

        {templates.length === 0 ? (
          <div className="text-center py-10 text-gray-400 text-sm bg-white rounded-xl border border-gray-200">
            No hay plantillas. Crea una para empezar.
          </div>
        ) : (
          <div className="space-y-2">
            {templates.map(t => (
              <div
                key={t.id}
                className={`bg-white rounded-xl border p-4 cursor-pointer transition-colors ${
                  editing?.id === t.id ? 'border-slate-400' : 'border-gray-200 hover:border-gray-300'
                }`}
                onClick={() => { setEditing(t); setCreating(false) }}
              >
                <div className="flex justify-between items-start">
                  <div>
                    <div className="font-medium text-sm text-gray-900">{t.name}</div>
                    <div className="text-xs text-gray-500 mt-1 line-clamp-2">{t.body}</div>
                  </div>
                  <button
                    onClick={e => { e.stopPropagation(); handleDelete(t.id) }}
                    className="text-xs text-red-400 hover:text-red-600 ml-2 shrink-0"
                    disabled={pending}
                  >
                    Eliminar
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Editor */}
      {form && (
        <div className="bg-white rounded-xl border border-gray-200 p-5">
          <h3 className="text-sm font-semibold text-gray-900 mb-4">
            {editing ? 'Editar plantilla' : 'Nueva plantilla'}
          </h3>

          {error && (
            <div className="mb-4 p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
              {error}
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-3">
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Nombre *</label>
              <input
                name="name"
                required
                defaultValue={form.name}
                className="w-full text-sm border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-slate-400"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-gray-700 mb-1">Mensaje *</label>
              <textarea
                name="body"
                required
                defaultValue={form.body}
                rows={6}
                className="w-full text-sm border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-slate-400 resize-none"
              />
            </div>
            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => { setEditing(null); setCreating(false) }}
                className="flex-1 text-sm px-4 py-2 rounded-lg border border-gray-300 text-gray-700 hover:bg-gray-50"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={pending}
                className="flex-1 ark-btn-primary text-sm px-4 py-2 rounded-lg font-medium disabled:opacity-50"
              >
                {pending ? 'Guardando...' : 'Guardar'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
