'use client'

import { useState } from 'react'
import Link from 'next/link'

type Prospect = {
  id: string
  business_name: string
  contact_name: string | null
  phone: string | null
  city: string | null
  state: string | null
  segment: string | null
  status: string
  next_contact: string | null
  assigned_name: string | null
  notes: string | null
}

type Template = {
  id: string
  name: string
  body: string
}

const STATUS_LABEL: Record<string, string> = {
  nuevo: 'Nuevo',
  contactado: 'Contactado',
  pendiente_seguimiento: 'Pendiente seguimiento',
  seguimiento_enviado: 'Seguimiento enviado',
  respondio: 'Respondió',
  interesado: 'Interesado',
  demo_agendada: 'Demo agendada',
  en_prueba: 'En prueba',
  cliente: 'Cliente',
  no_interesado: 'No interesado',
  cerrado_sin_respuesta: 'Cerrado sin respuesta',
  no_contactar: 'No contactar',
}

const STATUS_COLOR: Record<string, string> = {
  nuevo: 'bg-gray-100 text-gray-700',
  contactado: 'bg-blue-100 text-blue-700',
  pendiente_seguimiento: 'bg-amber-100 text-amber-700',
  seguimiento_enviado: 'bg-sky-100 text-sky-700',
  respondio: 'bg-purple-100 text-purple-700',
  interesado: 'bg-indigo-100 text-indigo-700',
  demo_agendada: 'bg-pink-100 text-pink-700',
  en_prueba: 'bg-orange-100 text-orange-700',
  cliente: 'bg-green-100 text-green-700',
  no_interesado: 'bg-red-100 text-red-700',
  cerrado_sin_respuesta: 'bg-gray-100 text-gray-500',
  no_contactar: 'bg-red-200 text-red-800',
}

function buildWhatsAppUrl(phone: string, body: string) {
  const clean = phone.replace(/\D/g, '')
  return `https://wa.me/${clean}?text=${encodeURIComponent(body)}`
}

function interpolateTemplate(body: string, prospect: Prospect) {
  return body
    .replace(/{nombre}/g, prospect.contact_name ?? prospect.business_name)
    .replace(/{municipio}/g, prospect.city ?? '')
}

export function ColaDiaClient({
  queue,
  templates,
}: {
  queue: Prospect[]
  templates: Template[]
}) {
  const [search, setSearch] = useState('')
  const [selectedTemplate, setSelectedTemplate] = useState<string>(templates[0]?.id ?? '')

  const filtered = queue.filter(p =>
    p.business_name.toLowerCase().includes(search.toLowerCase()) ||
    (p.contact_name ?? '').toLowerCase().includes(search.toLowerCase()) ||
    (p.city ?? '').toLowerCase().includes(search.toLowerCase())
  )

  const template = templates.find(t => t.id === selectedTemplate)

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Cola del día</h2>
          <p className="text-sm text-gray-500">{filtered.length} prospectos pendientes de contacto</p>
        </div>
        <div className="flex gap-2 items-center">
          {templates.length > 0 && (
            <select
              value={selectedTemplate}
              onChange={e => setSelectedTemplate(e.target.value)}
              className="text-sm border border-gray-300 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-slate-400"
            >
              {templates.map(t => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          )}
          <input
            type="search"
            placeholder="Buscar..."
            value={search}
            onChange={e => setSearch(e.target.value)}
            className="text-sm border border-gray-300 rounded-lg px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-slate-400"
          />
          <Link
            href="/superadmin/prospeccion/todos?new=1"
            className="ark-btn-primary text-sm px-4 py-1.5 rounded-lg font-medium"
          >
            + Nuevo
          </Link>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-16 text-gray-400 text-sm">
          No hay prospectos en cola para hoy
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50">
                <th className="text-left px-4 py-3 font-medium text-gray-600">Negocio</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Contacto</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Ciudad</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Estado</th>
                <th className="text-left px-4 py-3 font-medium text-gray-600">Próx. contacto</th>
                <th className="text-right px-4 py-3 font-medium text-gray-600">Acciones</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {filtered.map(p => {
                const waUrl = p.phone && template
                  ? buildWhatsAppUrl(p.phone, interpolateTemplate(template.body, p))
                  : null

                return (
                  <tr key={p.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-4 py-3">
                      <Link href={`/superadmin/prospeccion/${p.id}`} className="font-medium text-gray-900 hover:underline">
                        {p.business_name}
                      </Link>
                      {p.segment && (
                        <div className="text-xs text-gray-400 capitalize">{p.segment.replace(/_/g, ' ')}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 text-gray-700">{p.contact_name ?? '—'}</td>
                    <td className="px-4 py-3 text-gray-500">{p.city ?? '—'}</td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex px-2 py-0.5 rounded-full text-xs font-medium ${STATUS_COLOR[p.status] ?? 'bg-gray-100 text-gray-700'}`}>
                        {STATUS_LABEL[p.status] ?? p.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-gray-500 text-xs">
                      {p.next_contact ?? '—'}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex gap-2 justify-end">
                        {waUrl && (
                          <a
                            href={waUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-xs px-2.5 py-1 rounded-lg bg-green-50 text-green-700 hover:bg-green-100 font-medium transition-colors"
                          >
                            WhatsApp
                          </a>
                        )}
                        <Link
                          href={`/superadmin/prospeccion/${p.id}`}
                          className="text-xs px-2.5 py-1 rounded-lg bg-gray-100 text-gray-700 hover:bg-gray-200 font-medium transition-colors"
                        >
                          Ver
                        </Link>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
