'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { CatalogCombobox } from './CatalogCombobox'

interface Option { value: string; label: string }

interface Props {
  brandOptions: Option[]
  // value = 'Brand:ModelName', label = 'ModelName'
  modelOptions: Option[]
  defaultBrand?: string
  defaultModel?: string
  required?: boolean
}

export function VehicleBrandModelFields({
  brandOptions,
  modelOptions,
  defaultBrand = '',
  defaultModel = '',
  required,
}: Props) {
  const t = useTranslations('vehicles')
  const [selectedBrand, setSelectedBrand] = useState(defaultBrand)

  // Filter models whose value starts with 'SelectedBrand:'
  const filteredModels = selectedBrand
    ? modelOptions
        .filter(o => o.value.startsWith(selectedBrand + ':'))
        .map(o => ({ value: o.label, label: o.label }))
    : []

  // When the brand changes from its initial value, reset the model field
  const modelDefault = selectedBrand === defaultBrand ? defaultModel : ''

  return (
    <>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1.5">{t('new.brand')}</label>
        <CatalogCombobox
          name="brand"
          options={brandOptions}
          defaultValue={defaultBrand}
          placeholder="Honda"
          required={required}
          onChange={setSelectedBrand}
        />
      </div>
      <div>
        <label className="block text-sm font-medium text-gray-700 mb-1.5">{t('new.model')}</label>
        <CatalogCombobox
          key={selectedBrand}
          name="model"
          options={filteredModels}
          defaultValue={modelDefault}
          placeholder={selectedBrand ? 'CB190R' : '—'}
          required={required}
          allowCustom
        />
      </div>
    </>
  )
}
