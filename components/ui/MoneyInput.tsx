'use client'

import { NumberInput } from './NumberInput'

interface MoneyInputProps {
  name: string
  defaultValue?: number | string
  className?: string
  required?: boolean
  min?: number
  placeholder?: string
}

/** Campo de dinero: vacío cuando el valor es 0, y en ese caso envía "0". */
export function MoneyInput({
  name,
  defaultValue = 0,
  min = 0,
  placeholder = '0',
  ...rest
}: MoneyInputProps) {
  const raw = Number(defaultValue) || 0
  return (
    <NumberInput
      {...rest}
      name={name}
      defaultValue={raw > 0 ? raw : ''}
      emptyValue="0"
      decimals={2}
      min={min}
      placeholder={placeholder}
    />
  )
}
