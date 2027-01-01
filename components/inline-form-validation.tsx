'use client'

import { useEffect } from 'react'
import { useLocale } from 'next-intl'

type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement
type Lang = 'es' | 'en' | 'pt'

const MESSAGES: Record<Lang, Record<string, string>> = {
  es: {
    required: 'Este campo es obligatorio.',
    select: 'Selecciona una opción.',
    checkbox: 'Debes aceptar para continuar.',
    email: 'Ingresa un correo válido.',
    url: 'Ingresa una URL válida.',
    pattern: 'El formato no es válido.',
    min: 'El valor mínimo es {n}.',
    max: 'El valor máximo es {n}.',
    minLength: 'Mínimo {n} caracteres.',
    maxLength: 'Máximo {n} caracteres.',
    step: 'Ingresa un valor válido.',
    bad: 'El valor no es válido.',
  },
  en: {
    required: 'This field is required.',
    select: 'Select an option.',
    checkbox: 'You must accept to continue.',
    email: 'Enter a valid email address.',
    url: 'Enter a valid URL.',
    pattern: 'The format is not valid.',
    min: 'The minimum value is {n}.',
    max: 'The maximum value is {n}.',
    minLength: 'At least {n} characters.',
    maxLength: 'At most {n} characters.',
    step: 'Enter a valid value.',
    bad: 'The value is not valid.',
  },
  pt: {
    required: 'Este campo é obrigatório.',
    select: 'Selecione uma opção.',
    checkbox: 'Você deve aceitar para continuar.',
    email: 'Informe um e-mail válido.',
    url: 'Informe uma URL válida.',
    pattern: 'O formato não é válido.',
    min: 'O valor mínimo é {n}.',
    max: 'O valor máximo é {n}.',
    minLength: 'Mínimo de {n} caracteres.',
    maxLength: 'Máximo de {n} caracteres.',
    step: 'Informe um valor válido.',
    bad: 'O valor não é válido.',
  },
}

const ERROR_ATTR = 'data-inline-error'

function isField(t: EventTarget | null): t is Field {
  return t instanceof HTMLInputElement || t instanceof HTMLSelectElement || t instanceof HTMLTextAreaElement
}

function messageFor(el: Field, lang: Lang): string {
  const m = MESSAGES[lang]
  const v = el.validity
  const fill = (s: string, n: string | number) => s.replace('{n}', String(n))
  const ds = el.dataset

  // Mensajes propios por campo: data-error-required, data-error-underflow, data-error-overflow, data-error-pattern
  if (v.valueMissing && ds.errorRequired) return ds.errorRequired
  if (v.rangeUnderflow && ds.errorUnderflow) return ds.errorUnderflow
  if (v.rangeOverflow && ds.errorOverflow) return ds.errorOverflow
  if (v.patternMismatch && ds.errorPattern) return ds.errorPattern

  if (v.customError && el.validationMessage) return el.validationMessage
  if (v.valueMissing) {
    if (el instanceof HTMLSelectElement) return m.select
    if (el instanceof HTMLInputElement && el.type === 'checkbox') return m.checkbox
    if (el instanceof HTMLInputElement && el.type === 'radio') return m.select
    return m.required
  }
  if (v.typeMismatch && el instanceof HTMLInputElement) return el.type === 'url' ? m.url : m.email
  if (v.patternMismatch) return el.title || m.pattern
  if (el instanceof HTMLInputElement) {
    if (v.rangeUnderflow) return fill(m.min, el.min)
    if (v.rangeOverflow) return fill(m.max, el.max)
    if (v.stepMismatch) return m.step
  }
  if (v.tooShort) return fill(m.minLength, (el as HTMLInputElement | HTMLTextAreaElement).minLength)
  if (v.tooLong) return fill(m.maxLength, (el as HTMLInputElement | HTMLTextAreaElement).maxLength)
  if (v.badInput) return m.bad
  return el.validationMessage || m.bad
}

function anchorFor(el: Field): Element {
  const parent = el.parentElement
  if (parent) {
    const cs = getComputedStyle(parent)
    const isRowFlex = cs.display.includes('flex') && !cs.flexDirection.startsWith('column')
    if (isRowFlex || cs.display.includes('grid')) return parent
  }
  return el
}

function clearError(el: Field) {
  const id = el.getAttribute('aria-describedby')
  el.removeAttribute('aria-invalid')
  if (el.dataset.inlinePrevBorder !== undefined) {
    el.style.borderColor = el.dataset.inlinePrevBorder
    delete el.dataset.inlinePrevBorder
  }
  if (id && id.startsWith('err-')) {
    document.getElementById(id)?.remove()
    el.removeAttribute('aria-describedby')
  }
}

export function InlineFormValidation() {
  const locale = useLocale()

  useEffect(() => {
    const lang: Lang = locale === 'en' ? 'en' : locale === 'pt' ? 'pt' : 'es'
    let focused = false
    let counter = 0

    function onInvalid(e: Event) {
      const el = e.target
      if (!isField(el)) return
      e.preventDefault() // suprime el globo nativo del navegador

      clearError(el)
      const id = `err-${++counter}`
      const p = document.createElement('p')
      p.id = id
      p.setAttribute('role', 'alert')
      p.setAttribute(ERROR_ATTR, '')
      p.className = 'mt-1 text-xs font-medium text-red-600'
      p.textContent = messageFor(el, lang)

      anchorFor(el).insertAdjacentElement('afterend', p)
      el.setAttribute('aria-invalid', 'true')
      el.setAttribute('aria-describedby', id)
      el.dataset.inlinePrevBorder = el.style.borderColor
      el.style.borderColor = '#f87171'

      if (!focused) {
        focused = true
        el.focus({ preventScroll: true })
        el.scrollIntoView({ block: 'center', behavior: 'smooth' })
        requestAnimationFrame(() => { focused = false })
      }
    }

    function onEdit(e: Event) {
      const el = e.target
      if (isField(el) && el.getAttribute('aria-invalid') === 'true') clearError(el)
    }

    document.addEventListener('invalid', onInvalid, true)
    document.addEventListener('input', onEdit, true)
    document.addEventListener('change', onEdit, true)
    return () => {
      document.removeEventListener('invalid', onInvalid, true)
      document.removeEventListener('input', onEdit, true)
      document.removeEventListener('change', onEdit, true)
      document.querySelectorAll(`[${ERROR_ATTR}]`).forEach(n => n.remove())
    }
  }, [locale])

  return null
}
