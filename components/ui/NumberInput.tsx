'use client'

import { useEffect, useRef, useState } from 'react'
import { useLocale } from 'next-intl'
import { applyEdit, rawToText, textToRaw } from '@/lib/number-format'

type NumberInputProps = Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  'type' | 'value' | 'defaultValue' | 'onChange' | 'min' | 'max' | 'step' | 'name'
> & {
  name?: string
  /** Uso controlado. Para formularios simples basta con defaultValue. */
  value?: number | string
  defaultValue?: number | string | null
  /** Recibe el número limpio ("1234.5"), o "" si el campo está vacío. */
  onValueChange?: (raw: string) => void
  /** Decimales permitidos. 0 = solo enteros. */
  decimals?: number
  min?: number
  max?: number
  minMessage?: string
  maxMessage?: string
  /** Lo que se envía al servidor cuando el campo está vacío. */
  emptyValue?: string
}

const RANGE_MESSAGES = {
  es: { min: 'El valor mínimo es {n}.', max: 'El valor máximo es {n}.' },
  en: { min: 'The minimum value is {n}.', max: 'The maximum value is {n}.' },
  pt: { min: 'O valor mínimo é {n}.', max: 'O valor máximo é {n}.' },
}

/**
 * Campo numérico con separador de miles mientras se escribe ("150.000,50").
 * El campo visible es de texto; el valor limpio viaja en un campo oculto con
 * el `name`, así que las Server Actions reciben lo mismo que con type="number".
 */
export function NumberInput({
  name,
  value,
  defaultValue,
  onValueChange,
  decimals = 0,
  min,
  max,
  minMessage,
  maxMessage,
  emptyValue = '',
  onFocus,
  onBlur,
  onMouseUp,
  ...rest
}: NumberInputProps) {
  const locale = useLocale()
  const ref = useRef<HTMLInputElement>(null)
  const keepSelection = useRef(false)
  const controlled = value !== undefined

  // `raw` conserva el valor original hasta que el usuario lo edite
  const [state, setState] = useState(() => {
    const initial = controlled ? value : defaultValue
    return { text: rawToText(initial), raw: initial == null ? '' : String(initial) }
  })

  // Cambio externo en modo controlado (p. ej. al elegir un repuesto del inventario)
  if (controlled) {
    const external = String(value)
    const same = external === ''
      ? state.raw === ''
      : Object.is(Number(state.raw), Number(external)) // Object.is: NaN no puede ciclar
    if (!same) setState({ text: rawToText(external), raw: external })
  }

  const initialRef = useRef(defaultValue)
  useEffect(() => { initialRef.current = defaultValue })

  // React 19 hace form.reset() al terminar una Server Action: hay que seguirlo
  useEffect(() => {
    const form = ref.current?.form
    if (!form || controlled) return
    function onReset() {
      const initial = initialRef.current
      setState({ text: rawToText(initial), raw: initial == null ? '' : String(initial) })
    }
    form.addEventListener('reset', onReset)
    return () => form.removeEventListener('reset', onReset)
  }, [controlled])

  useEffect(() => {
    const messages = RANGE_MESSAGES[locale === 'en' ? 'en' : locale === 'pt' ? 'pt' : 'es']
    let error = ''
    if (state.raw !== '') {
      const n = Number(state.raw)
      if (min !== undefined && n < min) error = minMessage ?? messages.min.replace('{n}', rawToText(min))
      else if (max !== undefined && n > max) error = maxMessage ?? messages.max.replace('{n}', rawToText(max))
    }
    ref.current?.setCustomValidity(error)
  }, [state.raw, min, max, minMessage, maxMessage, locale])

  function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const el = e.target
    const native = e.nativeEvent as InputEvent
    const next = applyEdit({
      value: el.value,
      caret: el.selectionStart ?? el.value.length,
      previous: state.text,
      decimals,
      inputType: native.inputType,
      data: native.data,
    })
    el.value = next.text
    el.setSelectionRange(next.caret, next.caret)
    const raw = textToRaw(next.text)
    setState({ text: next.text, raw })
    onValueChange?.(raw)
  }

  return (
    <>
      <input
        {...rest}
        ref={ref}
        type="text"
        inputMode={decimals > 0 ? 'decimal' : 'numeric'}
        autoComplete="off"
        value={state.text}
        onChange={handleChange}
        onFocus={e => {
          // Un 0 se selecciona entero para que lo que se escriba lo reemplace
          if (!e.target.readOnly && state.raw !== '' && Number(state.raw) === 0) {
            keepSelection.current = true
            e.target.select()
          }
          onFocus?.(e)
        }}
        onMouseUp={e => {
          if (keepSelection.current) e.preventDefault()
          keepSelection.current = false
          onMouseUp?.(e)
        }}
        onBlur={e => {
          if (state.text.endsWith(',')) setState(s => ({ ...s, text: s.text.slice(0, -1) }))
          onBlur?.(e)
        }}
      />
      {name && <input type="hidden" name={name} value={state.raw === '' ? emptyValue : state.raw} />}
    </>
  )
}
