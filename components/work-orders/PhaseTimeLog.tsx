'use client'

import { useEffect, useState } from 'react'
import { LocalDate } from '@/components/local-date'

export interface WorkSessionEntry {
  id: string
  startedAt: string
  endedAt: string | null
  technicianId: string | null
}

const TIME: Intl.DateTimeFormatOptions = { hour: '2-digit', minute: '2-digit' }
const DAY_TIME: Intl.DateTimeFormatOptions = { day: '2-digit', month: 'short', ...TIME }

function formatDuration(ms: number) {
  const minutes = Math.floor(ms / 60000)
  if (minutes < 1) return '< 1 min'
  if (minutes < 60) return `${minutes} min`
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}

/** Every work session of a phase (start, pause, duration) and the accumulated time. */
export function PhaseTimeLog({ sessions, technicianNames }: {
  sessions: WorkSessionEntry[]
  technicianNames: Record<string, string>
}) {
  // Set after mount so server and browser render the same first HTML
  const [now, setNow] = useState<number | null>(null)
  const running = sessions.some(s => !s.endedAt)

  useEffect(() => {
    setNow(Date.now())
    if (!running) return
    const timer = setInterval(() => setNow(Date.now()), 15000)
    return () => clearInterval(timer)
  }, [running, sessions])

  if (sessions.length === 0) return null

  const elapsed = (s: WorkSessionEntry) => {
    const end = s.endedAt ? new Date(s.endedAt).getTime() : now
    return end === null ? 0 : Math.max(0, end - new Date(s.startedAt).getTime())
  }
  const total = sessions.reduce((sum, s) => sum + elapsed(s), 0)

  return (
    <div className="mt-3 border-t border-gray-200 pt-2">
      <div className="flex items-center justify-between gap-2 text-xs font-medium text-gray-700">
        <span>
          Tiempo dedicado
          <span className="font-normal text-gray-400"> · {sessions.length} {sessions.length === 1 ? 'sesión' : 'sesiones'}</span>
        </span>
        <span className="tabular-nums whitespace-nowrap">{formatDuration(total)}</span>
      </div>
      <ul className="mt-1 space-y-1">
        {sessions.map(s => (
          <li key={s.id} className="flex items-start justify-between gap-2 text-xs text-gray-500">
            <span className="min-w-0">
              <LocalDate date={s.startedAt} options={DAY_TIME} />
              {' – '}
              {s.endedAt
                ? <LocalDate date={s.endedAt} options={TIME} />
                : <span className="text-emerald-600 font-medium">en curso</span>}
              {s.technicianId && technicianNames[s.technicianId] && (
                <span className="text-gray-400"> · {technicianNames[s.technicianId]}</span>
              )}
            </span>
            <span className="tabular-nums whitespace-nowrap">{formatDuration(elapsed(s))}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
