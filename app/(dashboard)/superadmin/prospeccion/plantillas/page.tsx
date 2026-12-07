import { createClient } from '@/lib/supabase/server'
import TemplateEditor from './_template-editor'

export default async function PlantillasPage() {
  const supabase = await createClient()

  const { data: templates } = await (supabase as any)
    .schema('crm')
    .from('message_templates')
    .select('id, name, body, created_at')
    .order('name')

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg font-semibold text-gray-900">Plantillas de mensaje</h2>
          <p className="text-sm text-gray-500">
            Variables disponibles: <code className="bg-gray-100 px-1 rounded text-xs">{'{nombre}'}</code>{' '}
            <code className="bg-gray-100 px-1 rounded text-xs">{'{municipio}'}</code>{' '}
            <code className="bg-gray-100 px-1 rounded text-xs">{'{precio_starter}'}</code>{' '}
            <code className="bg-gray-100 px-1 rounded text-xs">{'{precio_business}'}</code>
          </p>
        </div>
      </div>

      <TemplateEditor templates={templates ?? []} />
    </div>
  )
}
