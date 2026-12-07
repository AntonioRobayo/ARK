'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'

type Template = { id: string; name: string; body: string }

const OUTCOMES = [
  { value: 'contactado',             label: 'Contactado' },
  { value: 'pendiente_seguimiento',  label: 'Pendiente seguimiento' },
  { value: 'seguimiento_enviado',    label: 'Seguimiento enviado' },
  { value: 'respondio',              label: 'Respondió' },
  { value: 'interesado',             label: 'Interesado' },
  { value: 'demo_agendada',          label: 'Demo agendada' },
  { value: 'en_prueba',              label: 'En prueba' },
  { value: 'cliente',                label: 'Cliente' },
  { value: 'no_interesado',          label: 'No interesado' },
  { value: 'cerrado_sin_respuesta',  label: 'Cerrado sin respuesta' },
  { value: 'no_contactar',           label: 'No contactar' },
]

function buildWhatsAppUrl(phone: string, body: string) {
  const clean = phone.replace(/\D/g, '')
  return `https://wa.me/${clean}?text=${encodeURIComponent(body)}`
}

function interpolate(body: string, contactName: string, city: string | null) {
  return body
    .replace(/{nombre}/g, contactName)
    .replace(/{municipio}/g, city ?? '')
}

export default function ProspectoActions({
  prospectId,
  currentStatus,
  phone,
  contactName,
  city,
  templates,
}: {
  prospectId: string
  currentStatus: string
  phone: string | null
  contactName: string
  city: string | null
  templates: Template[]
}) {
  const [pending, startTransition] = useTransition()
  const [outcome, setOutcome] = useState(
    OUTCOMES.find(o => o.value !== currentStatus)?.value ?? OUTCOMES[0].value
  )
  const [note, setNote] = useState('')
  const [nextDate, setNextDate] = useState('')
  const [selectedTemplate, setSelectedTemplate] = useState(templates[0]?.id ?? '')
  const [error, setError] = useState<string | null>(null)
  const router = useRouter()

  const template = templates.find(t => t.id === selectedTemplate)
  const waBody = template && phone
    ? interpolate(template.body, contactName, city)
    : null
  const waUrl = waBody && phone ? buildWhatsAppUrl(phone, waBody) : null

  function handleAttempt() {
    setError(null)
    startTransition(async () => {
      const res = await fetch('/api/super-admin/prospecting/attempt', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prospectId, note: note || undefined }),
      })
      if (!res.ok) {
        const j = await res.json().catch(() => ({}))
        setError(j.error ?? 'Error al registrar el intento')
        return
      }
      setNote('')
      router.refresh()
    })
  }

  function handleOutcome() {
    setError(null)
    startTransition(async () => {
      const res = await fetch('/api/super-admin/prospecting/outcome', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prospectId,
          outcome,
          note: note || undefined,
          nextDate: nextDate || undefined,
        }),
      })
      if (!res.ok) {
        const j = await res.json().catch(() => ({}))
        setError(j.error ?? 'Error al registrar el resultado')
        return
      }
      setNote('')
      setNextDate('')
      router.refresh()
    })
  }

  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5 space-y-4">
      <h3 className="text-sm font-semibold text-gray-700">Registrar actividad</h3>

      {error && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
          {error}
        </div>
      )}

      {/* WhatsApp */}
      {templates.length > 0 && phone && (
        <div className="flex gap-2 items-center flex-wrap">
          <select
            value={selectedTemplate}
            onChange={e => setSelectedTemplate(e.target.value)}
            className="text-sm border border-gray-300 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-slate-400 flex-1"
          >
            {templates.map(t => (
              <option key={t.id} value={t.id}>{t.name}</option>
            ))}
          </select>
          {waUrl && (
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-sm px-4 py-1.5 rounded-lg bg-green-50 text-green-700 hover:bg-green-100 font-medium transition-colors whitespace-nowrap"
            >
              Abrir WhatsApp ↗
            </a>
          )}
        </div>
      )}

      {/* Note */}
      <div>
        <label className="block text-xs font-medium text-gray-700 mb-1">Nota (opcional)</label>
        <textarea
          value={note}
          onChange={e => setNote(e.target.value)}
          rows={2}
          placeholder="Detalles del contacto..."
          className="w-full text-sm border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-slate-400 resize-none"
        />
      </div>

      {/* Attempt button */}
      <button
        onClick={handleAttempt}
        disabled={pending}
        className="text-sm px-4 py-1.5 rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200 font-medium transition-colors disabled:opacity-50"
      >
        {pending ? '...' : 'Registrar intento de contacto'}
      </button>

      <hr className="border-gray-100" />

      {/* Outcome */}
      <div className="flex gap-3 items-end flex-wrap">
        <div className="flex-1 min-w-48">
          <label className="block text-xs font-medium text-gray-700 mb-1">Resultado</label>
          <select
            value={outcome}
            onChange={e => setOutcome(e.target.value)}
            className="w-full text-sm border border-gray-300 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-slate-400"
          >
            {OUTCOMES.filter(o => o.value !== currentStatus).map(o => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-xs font-medium text-gray-700 mb-1">Próx. contacto</label>
          <input
            type="date"
            value={nextDate}
            onChange={e => setNextDate(e.target.value)}
            className="text-sm border border-gray-300 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-slate-400"
          />
        </div>
        <button
          onClick={handleOutcome}
          disabled={pending}
          className="ark-btn-primary text-sm px-4 py-1.5 rounded-lg font-medium disabled:opacity-50"
        >
          {pending ? '...' : 'Guardar resultado'}
        </button>
      </div>
    </div>
  )
}
