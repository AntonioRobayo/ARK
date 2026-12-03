import type { Metadata } from 'next'
import Link from 'next/link'

export const metadata: Metadata = {
  title: 'Política de Privacidad — ARK Workshop',
  description: 'Política de tratamiento de datos personales de ARK Workshop por Developing Assets Consulting Firm S.A.S.',
}

export default function PrivacyPage() {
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
        <h1 className="text-2xl font-bold text-gray-900 mb-2">Política de Privacidad y Tratamiento de Datos Personales</h1>
        <p className="text-sm text-gray-500 mb-10">Última actualización: noviembre de 2026</p>

        <div className="prose prose-gray max-w-none space-y-8 text-gray-700 leading-relaxed">

          <section>
            <h2 className="text-lg font-semibold text-gray-900 mb-3">1. Responsable del tratamiento</h2>
            <p>
              <strong>Developing Assets Consulting Firm S.A.S.</strong><br />
              NIT: 901712266-6<br />
              Domicilio: Cl 17 Sur 4 14, Mosquera, Cundinamarca, Colombia<br />
              Representante legal: Jesús Antonio Robayo Torres<br />
              Correo de privacidad (solicitudes ARCO): <a href="mailto:privacidad@devassetsconsulting.com" className="text-orange-600 hover:underline">privacidad@devassetsconsulting.com</a><br />
              Correo comercial: <a href="mailto:comercial@devassetsconsulting.com" className="text-orange-600 hover:underline">comercial@devassetsconsulting.com</a>
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900 mb-3">2. Marco legal</h2>
            <p>
              Esta política se rige por la Ley 1581 de 2012 (Protección de Datos Personales), el Decreto 1377 de 2013 y demás normas concordantes de la República de Colombia.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900 mb-3">3. Datos que recopilamos</h2>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Administradores de taller:</strong> nombre, correo electrónico, teléfono, datos del establecimiento.</li>
              <li><strong>Clientes del taller:</strong> nombre, número de identificación, correo, teléfono, información de vehículos.</li>
              <li><strong>Datos de uso:</strong> registros de actividad dentro de la plataforma para soporte técnico y mejora del servicio.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900 mb-3">4. Finalidades del tratamiento</h2>
            <ul className="list-disc pl-5 space-y-1">
              <li>Prestar el servicio de gestión de talleres (órdenes de trabajo, facturación, cotizaciones, inventario).</li>
              <li>Enviar notificaciones transaccionales relacionadas con el servicio contratado.</li>
              <li>Emitir facturas electrónicas ante la DIAN cuando el taller lo solicite.</li>
              <li>Cumplir obligaciones legales y regulatorias.</li>
              <li>Mejorar la plataforma mediante análisis de uso agregado y anonimizado.</li>
            </ul>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900 mb-3">5. Transferencia de datos</h2>
            <p>
              Los datos se almacenan en servidores de Supabase (infraestructura en la nube con certificación SOC 2). Para el envío de notificaciones se utiliza Resend. Para la facturación electrónica, los datos necesarios se transmiten a DAFact (motor de facturación de DA) y de allí a la DIAN. No vendemos ni cedemos datos personales a terceros con fines comerciales.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900 mb-3">6. Derechos del titular (ARCO)</h2>
            <p>Los titulares tienen derecho a:</p>
            <ul className="list-disc pl-5 space-y-1">
              <li><strong>Acceder</strong> a sus datos personales.</li>
              <li><strong>Rectificar</strong> datos inexactos o incompletos.</li>
              <li><strong>Cancelar</strong> el tratamiento de sus datos.</li>
              <li><strong>Oponerse</strong> al tratamiento para finalidades específicas.</li>
            </ul>
            <p className="mt-3">
              Para ejercer estos derechos, envíe su solicitud a <a href="mailto:privacidad@devassetsconsulting.com" className="text-orange-600 hover:underline">privacidad@devassetsconsulting.com</a> indicando su nombre completo, número de identificación y la solicitud específica. Responderemos en un plazo máximo de quince (15) días hábiles.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900 mb-3">7. Seguridad</h2>
            <p>
              Implementamos medidas técnicas y organizativas para proteger los datos: cifrado en tránsito (TLS), cifrado en reposo, control de acceso basado en roles, y registros de auditoría. No obstante, ningún sistema es completamente infalible; notificaremos a los afectados en caso de una brecha de seguridad que comprometa sus datos.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900 mb-3">8. Vigencia</h2>
            <p>
              Los datos se conservan durante la vigencia del contrato de servicio y por el período adicional exigido por la ley (obligaciones tributarias, laborales o comerciales). Al finalizar la relación comercial, los datos se eliminarán o anonimizarán, salvo obligación legal de conservación.
            </p>
          </section>

          <section>
            <h2 className="text-lg font-semibold text-gray-900 mb-3">9. Cambios a esta política</h2>
            <p>
              Notificaremos cambios relevantes por correo electrónico con al menos diez (10) días de anticipación. El uso continuado de la plataforma después de la fecha de entrada en vigencia implica la aceptación de la nueva política.
            </p>
          </section>

        </div>

        <div className="mt-12 pt-8 border-t border-gray-200 flex flex-wrap gap-4 text-sm text-gray-500">
          <Link href="/legal/terminos" className="hover:text-gray-900 transition-colors">Términos de Uso</Link>
          <span>·</span>
          <Link href="/legal/cookies" className="hover:text-gray-900 transition-colors">Cookies</Link>
          <span>·</span>
          <Link href="/auth/login" className="hover:text-gray-900 transition-colors">Volver al inicio</Link>
        </div>
      </main>
    </div>
  )
}
