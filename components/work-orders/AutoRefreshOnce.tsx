'use client'

import { useEffect } from 'react'
import { useRouter, usePathname } from 'next/navigation'

export function AutoRefreshOnce({ delayMs }: { delayMs: number }) {
  const router = useRouter()
  const pathname = usePathname()
  useEffect(() => {
    const t = setTimeout(() => {
      router.replace(pathname)
    }, delayMs)
    return () => clearTimeout(t)
  }, [router, pathname, delayMs])
  return null
}
