'use client'

import { useEffect } from 'react'
import { useRouter } from 'next/navigation'

/**
 * Mantiene la OT al día mientras el cliente no responde un hallazgo o una cotización.
 * Solo consulta mientras `active` sea true (hay respuestas pendientes) y la pestaña esté
 * visible; al volver a la pestaña refresca de inmediato. Cuando el cliente responde, el
 * servidor entrega `active=false` y el sondeo se detiene solo.
 */
export function AwaitingResponseRefresh({
  active,
  intervalMs = 10000,
}: {
  active: boolean
  intervalMs?: number
}) {
  const router = useRouter()

  useEffect(() => {
    if (!active) return

    const tick = () => {
      if (document.visibilityState === 'visible') router.refresh()
    }
    const timer = setInterval(tick, intervalMs)
    document.addEventListener('visibilitychange', tick)

    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [active, intervalMs, router])

  return null
}
