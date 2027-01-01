'use client'

import { useEffect } from 'react'

/**
 * Campos numéricos con valor 0 (precio, cantidad, etc.): al enfocarlos se
 * selecciona el contenido para que lo que se escriba reemplace el 0 en vez
 * de quedar "0256". Solo actúa cuando el valor es exactamente cero; con
 * cualquier otro valor el cursor se comporta normal.
 */
export function NumberFieldFocus() {
  useEffect(() => {
    let justFocused: HTMLInputElement | null = null

    function isZeroNumber(el: EventTarget | null): el is HTMLInputElement {
      return el instanceof HTMLInputElement
        && el.type === 'number'
        && !el.readOnly
        && el.value.trim() !== ''
        && Number(el.value) === 0
    }

    function onFocusIn(e: FocusEvent) {
      const el = e.target
      if (!isZeroNumber(el)) return
      justFocused = el
      el.select()
    }

    // El mouseup posterior al foco deshace la selección; lo evitamos una vez.
    function onMouseUp(e: MouseEvent) {
      if (justFocused && e.target === justFocused) e.preventDefault()
      justFocused = null
    }

    document.addEventListener('focusin', onFocusIn)
    document.addEventListener('mouseup', onMouseUp, true)
    return () => {
      document.removeEventListener('focusin', onFocusIn)
      document.removeEventListener('mouseup', onMouseUp, true)
    }
  }, [])

  return null
}
