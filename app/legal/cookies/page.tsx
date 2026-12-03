import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
  title: 'Política de Cookies — ARK Workshop',
  description: 'Información sobre el uso de cookies en la plataforma ARK Workshop.',
}

export default function CookiesPage() {
  return (
    <div className="min-h-screen bg-gray-50">
      <header className="bg-white border-b border-gray-200 py-4 px-6">
        <div className="max-w-3xl mx-auto flex items-center justify-between">
          <span className="font-semibold text-gray-900">ARK Workshop</span>
          <Link href="/auth/login" className="text-sm text-gray-500 hover:text-gray-900 transition-colors">
            Iniciar sesión
          </Link>
        </div>
      </header>

      <main className="max-w-3xl mx-auto px-6 py-12">
        <h1 className="text-2xl font-bold text-gray-900 mb-2">Política de Cookies</h1>
        <p className="text-sm text-gray-500 mb-10">Última actualización: noviembre de 2026</p>

        <div className="space-y-8 text-gray-700 leading-relaxed">

          <section>
            <h2 className="text-lg font-semibold text-gray-900 mb-3">¿Qué son las cookies?</h2>
            <p>
              Las cookies son pequeños archivos de texto que los sitios web almacenan en tu navegador. Permiten que la plataforma recuerde tus preferencias y mantenga tu sesión activa entre visitas.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900 mb-3">Cookies que usamos</h2>

            <div className="overflow-x-auto">
              <table className="w-full text-sm border border-gray-200 rounded-lg overflow-hidden">
                <thead>
                  <tr className="bg-gray-50 text-left">
                    <th className="px-4 py-3 font-semibold text-gray-700 border-b border-gray-200">Cookie</th>
                    <th className="px-4 py-3 font-semibold text-gray-700 border-b border-gray-200">Proveedor</th>
                    <th className="px-4 py-3 font-semibold text-gray-700 border-b border-gray-200">Duración</th>
                    <th className="px-4 py-3 font-semibold text-gray-700 border-b border-gray-200">Propósito</th>
                    <th className="px-4 py-3 font-semibold text-gray-700 border-b border-gray-200">Tipo</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  <tr>
                    <td className="px-4 py-3 font-mono text-xs text-gray-600">sb-*-auth-token</td>
                    <td className="px-4 py-3">Supabase</td>
                    <td className="px-4 py-3">Sesión</td>
                    <td className="px-4 py-3">Mantiene la sesión autenticada del usuario</td>
                    <td className="px-4 py-3"><span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">Necesaria</span></td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 font-mono text-xs text-gray-600">ARK_LOCALE</td>
                    <td className="px-4 py-3">ARK Workshop</td>
                    <td className="px-4 py-3">1 año</td>
                    <td className="px-4 py-3">Recuerda el idioma preferido del usuario</td>
                    <td className="px-4 py-3"><span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">Necesaria</span></td>
                  </tr>
                  <tr>
                    <td className="px-4 py-3 font-mono text-xs text-gray-600">ark_cookie_prefs</td>
                    <td className="px-4 py-3">ARK Workshop</td>
                    <td className="px-4 py-3">1 año</td>
                    <td className="px-4 py-3">Guarda tus preferencias de cookies (localStorage)</td>
                    <td className="px-4 py-3"><span className="text-xs bg-gray-100 text-gray-600 px-2 py-0.5 rounded-full">Necesaria</span></td>
                  </tr>
                  <tr className="bg-gray-50/50">
                    <td className="px-4 py-3 font-mono text-xs text-gray-400" colSpan={5}>
                      Actualmente no usamos cookies analíticas ni publicitarias de terceros.
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900 mb-3">¿Cómo gestionar tus preferencias?</h2>
            <p>
              Al acceder a la plataforma por primera vez aparece un banner donde puedes elegir qué cookies aceptas. Puedes cambiar tu preferencia en cualquier momento eliminando el ítem <code className="text-xs bg-gray-100 px-1.5 py-0.5 rounded">ark_cookie_prefs</code> del almacenamiento local de tu navegador (DevTools → Application → Local Storage).
            </p>
            <p className="mt-3">
              También puedes configurar tu navegador para rechazar todas las cookies, aunque esto puede afectar el funcionamiento de la plataforma (en particular, la sesión de autenticación).
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900 mb-3">Responsable</h2>
            <p>
              <strong>Developing Assets Consulting Firm S.A.S.</strong><br />
              NIT: 901712266-6 · Mosquera, Cundinamarca, Colombia<br />
              Correo de privacidad:{' '}
              <a href="mailto:privacidad@devassetsconsulting.com" className="text-orange-600 hover:underline">
                privacidad@devassetsconsulting.com
              </a>
            </p>
          </section>

        </div>

        <div className="mt-12 pt-8 border-t border-gray-200 flex flex-wrap gap-4 text-sm text-gray-500">
          <Link href="/legal/privacidad" className="hover:text-gray-900 transition-colors">Política de Privacidad</Link>
          <span>·</span>
          <Link href="/legal/terminos" className="hover:text-gray-900 transition-colors">Términos de Uso</Link>
          <span>·</span>
          <Link href="/auth/login" className="hover:text-gray-900 transition-colors">Volver al inicio</Link>
        </div>
      </main>
    </div>
  )
}
