'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'

const STORAGE_KEY = 'ark_cookie_prefs'
const CURRENT_VERSION = '1'

interface CookiePrefs {
  necessary: true
  analytics: boolean
  version: string
  timestamp: string
}

export function CookieBanner() {
  const [show, setShow] = useState(false)
  const [configOpen, setConfigOpen] = useState(false)
  const [analytics, setAnalytics] = useState(false)

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY)
      if (!raw) { setShow(true); return }
      const prefs: CookiePrefs = JSON.parse(raw)
      if (prefs.version !== CURRENT_VERSION) setShow(true)
    } catch {
      setShow(true)
    }
  }, [])

  function save(analyticsValue: boolean) {
    const prefs: CookiePrefs = {
      necessary: true,
      analytics: analyticsValue,
      version: CURRENT_VERSION,
      timestamp: new Date().toISOString(),
    }
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs)) } catch {}
    setShow(false)
  }

  if (!show) return null

  return (
    <div
      role="dialog"
      aria-label="Preferencias de cookies"
      className="fixed bottom-0 left-0 right-0 z-50 p-4 md:p-6 md:bottom-4 md:left-4 md:right-auto md:max-w-sm"
    >
      <div className="bg-white border border-gray-200 rounded-2xl shadow-xl p-5 space-y-4">
        <div>
          <p className="text-sm font-semibold text-gray-900 mb-1">Cookies</p>
          <p className="text-xs text-gray-500 leading-relaxed">
            Usamos cookies necesarias para el funcionamiento de la plataforma.{' '}
            {!configOpen && (
              <>
                Lee nuestra{' '}
                <Link href="/legal/cookies" className="underline hover:text-gray-700">
                  política de cookies
                </Link>
                .
              </>
            )}
          </p>
        </div>

        {configOpen && (
          <div className="space-y-3 border-t border-gray-100 pt-3">
            <label className="flex items-center justify-between gap-3">
              <span className="text-xs text-gray-700">
                <span className="font-medium">Necesarias</span>
                <span className="text-gray-400 ml-1">(siempre activas)</span>
              </span>
              <input type="checkbox" checked disabled className="w-4 h-4 accent-slate-800" />
            </label>
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span className="text-xs text-gray-700">
                <span className="font-medium">Analíticas</span>
                <span className="text-gray-400 ml-1">— mejora del servicio</span>
              </span>
              <input
                type="checkbox"
                checked={analytics}
                onChange={e => setAnalytics(e.target.checked)}
                className="w-4 h-4 accent-slate-800 cursor-pointer"
              />
            </label>
            <p className="text-xs text-gray-400">
              <Link href="/legal/cookies" className="underline hover:text-gray-600">
                Ver detalle de cookies
              </Link>
            </p>
          </div>
        )}

        <div className="flex flex-col gap-2">
          <button
            onClick={() => save(true)}
            className="w-full bg-slate-800 hover:bg-slate-700 text-white text-xs font-medium py-2 rounded-lg transition-colors"
          >
            Aceptar todo
          </button>
          <div className="flex gap-2">
            <button
              onClick={() => save(false)}
              className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-medium py-2 rounded-lg transition-colors"
            >
              Solo necesarias
            </button>
            {!configOpen ? (
              <button
                onClick={() => setConfigOpen(true)}
                className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-medium py-2 rounded-lg transition-colors"
              >
                Configurar
              </button>
            ) : (
              <button
                onClick={() => save(analytics)}
                className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-medium py-2 rounded-lg transition-colors"
              >
                Guardar
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
