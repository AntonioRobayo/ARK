import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
  title: 'Términos de Uso — ARK Workshop',
  description: 'Términos y condiciones de uso de la plataforma ARK Workshop por Developing Assets Consulting Firm S.A.S.',
}

export default function TermsPage() {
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
        <h1 className="text-2xl font-bold text-gray-900 mb-2">Términos y Condiciones de Uso</h1>
        <p className="text-sm text-gray-500 mb-10">Última actualización: noviembre de 2026</p>

        <div className="prose prose-gray max-w-none space-y-8 text-gray-700 leading-relaxed">

          <section>
            <h2 className="text-lg font-semibold text-gray-900 mb-3">1. Partes</h2>
            <p>
              Estos términos regulan el acceso y uso de la plataforma <strong>ARK Workshop</strong>, operada por:
            </p>
            <p className="mt-2">
              <strong>Developing Assets Consulting Firm S.A.S.</strong><br />
              NIT: 901712266-6<br />
              Domicilio: Cl 17 Sur 4 14, Mosquera, Cundinamarca, Colombia<br />
              Representante legal: Jesús Antonio Robayo Torres
            </p>
            <p className="mt-2">
              En adelante <strong>"DA"</strong> o <strong>"el Proveedor"</strong>. El taller o empresa que contrata el servicio es el <strong>"Cliente"</strong>.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900 mb-3">2. Objeto del servicio</h2>
            <p>
              ARK Workshop es una plataforma SaaS multi-tenant para la gestión operativa de talleres mecánicos y de servicios. Incluye módulos de órdenes de trabajo, cotizaciones, facturación, inventario, clientes, vehículos, agenda y facturación electrónica ante la DIAN (módulo DAFact).
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900 mb-3">3. Acceso y cuenta</h2>
            <ul className="list-disc pl-5 space-y-1">
              <li>El acceso se otorga mediante invitación del administrador del taller o por suscripción directa.</li>
              <li>El Cliente es responsable de la confidencialidad de sus credenciales.</li>
              <li>El Cliente no debe compartir su cuenta ni permitir acceso no autorizado a terceros.</li>
              <li>DA se reserva el derecho de suspender cuentas que incumplan estos términos.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900 mb-3">4. Planes y facturación</h2>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Starter:</strong> COP $350.000/mes — hasta 10 usuarios, módulos Terceros y Proyectos.</li>
              <li><strong>Professional:</strong> COP $650.000/mes — hasta 25 usuarios, todos los módulos.</li>
              <li><strong>Enterprise:</strong> condiciones a la medida según acuerdo escrito.</li>
              <li><strong>Trial:</strong> 30 días gratuitos, sin tarjeta de crédito requerida.</li>
            </ul>
            <p className="mt-3">Los precios pueden ajustarse con un aviso de treinta (30) días de anticipación. El uso continuado implica aceptación del nuevo precio.</p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900 mb-3">5. Uso aceptable</h2>
            <p>El Cliente se compromete a:</p>
            <ul className="list-disc pl-5 space-y-1">
              <li>Usar la plataforma únicamente para fines lícitos relacionados con la gestión de su taller.</li>
              <li>No intentar acceder a datos de otros tenants o usuarios no autorizados.</li>
              <li>No realizar ingeniería inversa, descompilar ni intentar extraer el código fuente.</li>
              <li>No sobrecargar intencionalmente los servidores ni realizar ataques de denegación de servicio.</li>
              <li>Garantizar que los datos de terceros (sus clientes) ingresados en la plataforma cuenten con el consentimiento requerido por la ley.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900 mb-3">6. Disponibilidad del servicio</h2>
            <p>
              DA se compromete a mantener una disponibilidad objetivo del 99 % mensual, excluyendo ventanas de mantenimiento programado notificadas con anticipación. No nos hacemos responsables por interrupciones causadas por proveedores de infraestructura (Supabase, Vercel) o fuerza mayor.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900 mb-3">7. Propiedad intelectual</h2>
            <p>
              La plataforma ARK Workshop, su código, diseño y documentación son propiedad exclusiva de DA. El Cliente conserva la propiedad de los datos que ingresa. DA no reclamará derechos sobre los datos del negocio del Cliente.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900 mb-3">8. Limitación de responsabilidad</h2>
            <p>
              DA no será responsable por daños indirectos, lucro cesante ni pérdida de datos derivados del uso o imposibilidad de uso de la plataforma, salvo dolo o culpa grave comprobada. La responsabilidad máxima de DA frente al Cliente no excederá el valor pagado en los últimos tres (3) meses de servicio.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900 mb-3">9. Terminación</h2>
            <p>
              Cualquiera de las partes puede terminar el contrato con quince (15) días de aviso escrito. DA puede terminar el servicio de inmediato ante incumplimiento grave de estos términos. Tras la terminación, el Cliente dispone de treinta (30) días para exportar sus datos; pasado ese plazo, los datos serán eliminados.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900 mb-3">10. Tratamiento de datos de terceros (Ley 1581 — Responsable / Encargado)</h2>
            <p>
              ARK Workshop es una plataforma multi-tenant. Cuando el Cliente ingresa datos personales de sus propios clientes (propietarios de vehículos, conductores u otras personas naturales), opera como <strong>Encargado del Tratamiento</strong> conforme a la Ley 1581 de 2012, y DA actúa como <strong>Responsable del Tratamiento</strong> de la infraestructura que los almacena.
            </p>
            <p className="mt-3">El Cliente, como Encargado, se compromete a:</p>
            <ul className="list-disc pl-5 space-y-1 mt-2">
              <li>Haber obtenido autorización previa, expresa e informada de las personas cuyos datos ingresa a la plataforma.</li>
              <li>Tratar los datos únicamente para las finalidades propias de la gestión del taller (OTs, cotizaciones, historial de vehículos).</li>
              <li>No ceder los datos a terceros sin autorización del titular ni de DA.</li>
              <li>Notificar a DA en un plazo no mayor a 48 horas si detecta una brecha de seguridad que afecte datos de terceros.</li>
            </ul>
            <p className="mt-3">
              DA garantiza que los datos son almacenados bajo medidas técnicas adecuadas (cifrado, control de acceso, registros de auditoría) y que los subencargados utilizados (Supabase, Vercel) ofrecen garantías equivalentes de protección.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900 mb-3">11. Ley aplicable y jurisdicción</h2>

            <p>
              Estos términos se rigen por las leyes de la República de Colombia. Cualquier controversia se someterá a los jueces competentes de Bogotá D.C., Colombia, con renuncia expresa a cualquier otro fuero.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900 mb-3">12. Contacto</h2>
            <p>
              Para consultas sobre estos términos: <a href="mailto:comercial@devassetsconsulting.com" className="text-orange-600 hover:underline">comercial@devassetsconsulting.com</a>
            </p>
          </section>

        </div>

        <div className="mt-12 pt-8 border-t border-gray-200 flex flex-wrap gap-4 text-sm text-gray-500">
          <Link href="/legal/privacidad" className="hover:text-gray-900 transition-colors">Política de Privacidad</Link>
          <span>·</span>
          <Link href="/legal/cookies" className="hover:text-gray-900 transition-colors">Cookies</Link>
          <span>·</span>
          <Link href="/auth/login" className="hover:text-gray-900 transition-colors">Volver al inicio</Link>
        </div>
      </main>
    </div>
  )
}
