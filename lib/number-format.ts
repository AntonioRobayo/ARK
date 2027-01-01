/**
 * Formato de números mientras se escribe, en convención colombiana:
 * punto para miles y coma para decimales.
 *
 * "texto" es lo que ve el usuario ("1.234,5"); "raw" es lo que se envía al
 * servidor ("1234.5").
 */

function group(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.')
}

/** Reagrupa lo tecleado. Descarta todo lo que no sea dígito o la primera coma. */
export function formatTyping(input: string, decimals: number): string {
  const clean = input.replace(/[^\d,]/g, '')
  const comma = decimals > 0 ? clean.indexOf(',') : -1
  let int = (comma >= 0 ? clean.slice(0, comma) : clean).replace(/,/g, '')
  int = int.replace(/^0+(?=\d)/, '')

  if (comma < 0) return group(int)

  const dec = clean.slice(comma + 1).replace(/,/g, '').slice(0, decimals)
  return `${group(int || '0')},${dec}`
}

export function textToRaw(text: string): string {
  return text.replace(/\./g, '').replace(/,$/, '').replace(',', '.')
}

/** Valor que llega de la base de datos ("1234.5" o 1234.5) a texto visible. */
export function rawToText(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === '') return ''
  const n = Number(value)
  if (!Number.isFinite(n)) return ''
  return n.toLocaleString('es-CO', { useGrouping: true, maximumFractionDigits: 6 })
    // es-CO no agrupa los números de 4 cifras en todos los motores: se fuerza
    .replace(/^(-?)([\d.]+)/, (_m, sign: string, int: string) => sign + group(int.replace(/\./g, '')))
}

/**
 * Aplica una edición del usuario y devuelve el texto formateado y dónde debe
 * quedar el cursor.
 */
export function applyEdit(opts: {
  value: string
  caret: number
  previous: string
  decimals: number
  inputType?: string
  data?: string | null
}): { text: string; caret: number } {
  const { previous, decimals, inputType, data } = opts
  let { value, caret } = opts

  // El punto del teclado numérico se toma como coma decimal
  if (decimals > 0 && data === '.' && value[caret - 1] === '.') {
    value = value.slice(0, caret - 1) + ',' + value.slice(caret)
  }
  // Al pegar "1234.56" el punto es decimal, no separador de miles
  if (decimals > 0 && inputType === 'insertFromPaste' && /^\d+\.\d{1,2}$/.test(value)) {
    value = value.replace('.', ',')
  }
  // Suprimir sobre un separador de miles borra el dígito siguiente
  if (inputType === 'deleteContentForward' && formatTyping(value, decimals) === previous) {
    value = value.slice(0, caret) + value.slice(caret + 1)
  }

  const text = formatTyping(value, decimals)

  const before = value.slice(0, caret).replace(/[^\d,]/g, '')
  const leadingZeros = before.match(/^0+(?=\d)/)?.[0].length ?? 0
  let wanted = before.length - leadingZeros
  // Si se antepuso un "0" a una coma inicial, el cursor lo tiene que saltar
  if (before.startsWith(',') && text.startsWith('0,')) wanted += 1

  let pos = 0
  while (pos < text.length && wanted > 0) {
    if (text[pos] !== '.') wanted -= 1
    pos += 1
  }
  return { text, caret: pos }
}
