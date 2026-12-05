# Contexto de Reservas SaaS para continuar el desarrollo

Estado actualizado al 3 de diciembre de 2026. Reservas - Codesc es un SaaS para que negocios de servicios administren citas, clientes y conversaciones de WhatsApp desde una misma plataforma. El siguiente paso operativo es reactivar Railway, desplegar el backend preparado y comprobar el asistente comercial de Gemini con el número del propietario. La clave privada de Gemini todavía debe añadirse en Railway.

## Objetivo del producto

El propietario quiere vender el software a barberías, salones, spas, consultorios y otros negocios que trabajan con citas. Cada empresa debe tener su cuenta, clientes, agenda, configuración y conversaciones privadas. Un negocio no puede consultar ni modificar los datos de otro.

El flujo deseado es que el negocio se registre, configure sus servicios y horarios, conecte su WhatsApp oficial y comparta un enlace de reservas. Sus clientes deben poder reservar desde ese enlace sin crear una cuenta. La cita debe aparecer automáticamente en la agenda del negocio y, cuando el cliente autorice WhatsApp, generar una confirmación y un recordatorio.

La bandeja de mensajes permite continuar la atención desde el mismo dashboard. El plan con IA contempla un agente configurado con los precios, servicios, horarios y preguntas frecuentes de cada negocio. La integración que se está activando ahora corresponde al asistente comercial del propio SaaS; la administración de agentes independientes para todos los clientes sigue siendo una ampliación del producto.

## Arquitectura y servidores

| Componente | Responsabilidad |
| --- | --- |
| Next.js 16, React 19 y TypeScript | Landing, autenticación, dashboard, agenda, clientes, bandeja y reservas públicas |
| Vercel | Aloja el frontend y sus operaciones de servidor |
| Supabase | Autenticación, PostgreSQL, aislamiento por empresa y colas persistentes |
| Railway | Ejecuta el backend Node.js 24 y los workers de WhatsApp y automatización |
| Meta WhatsApp Cloud API | Recibe y envía los mensajes del número oficial conectado |
| Gemini | Redacta respuestas comerciales a partir de instrucciones, información autorizada e historial |

El frontend público es `https://reservas-saas-ae.vercel.app`. El backend está configurado para `https://whatsapp-cloud-api-production-de1d.up.railway.app`. El chequeo de salud es `/health` y el webhook de Meta admite `/webhook` y `/api/webhook`.

El flujo operativo usa la API oficial de Meta con conexión directa. Evolution API, el motor QR de `whatsapp-engine/` y los escenarios antiguos de Make pertenecen al trabajo previo. Cal.com es una integración opcional mediante webhooks firmados. La integración directa con Google Calendar sigue pendiente.

Railway debe mantener el worker en ejecución continua. Las colas se almacenan en PostgreSQL; el backend actual no necesita Chromium ni archivos de sesión de WhatsApp.

## Funciones existentes

El repositorio contiene login y registro con Supabase, agenda con creación y modificación de reservas, gestión de clientes, controles de suscripción, una pantalla para conectar WhatsApp y una bandeja de conversaciones. Las operaciones resuelven la empresa desde la identidad autenticada y aplican restricciones en la base de datos.

La bandeja está en `/dashboard/mensajes`. Recibe conversaciones del número conectado de cada empresa, permite buscar y consultar mensajes, muestra sus estados y permite responder dentro de la ventana de atención. El historial guardado por esta integración no equivale a importar todos los chats antiguos del teléfono.

La página pública utiliza una sola ruta dinámica, `app/reservar/[slug]/page.tsx`. Por ejemplo, `/reservar/spa-luna` carga los datos del negocio identificado por `spa-luna`. Agregar una empresa no requiere crear otra página de código. Ya existe la demostración `/reservar/reservas-codesc`, que guarda las citas en la agenda del propietario.

El formulario público permite elegir disponibilidad, introducir nombre y teléfono y autorizar los avisos de WhatsApp mediante una casilla opcional. La reserva y su programación se guardan mediante operaciones transaccionales y comprobaciones de disponibilidad para evitar solapamientos.

## Número del propietario y estado de Meta

El número comercial es **0422-0604553**, en formato internacional **584220604553**, identificado por el propietario como Reservas - Codesc. Ya tiene una conexión a la API oficial de Meta. La empresa interna aparece en la base de datos con el nombre histórico `Ejemplo-reservas`.

El 3 de diciembre se consultó Supabase y la conexión figuraba como `CONNECTED`. También se confirmó que la empresa mantiene `internal_owner_access=true`, el permiso interno del propietario. Este permiso no elimina los cargos ni los límites de los proveedores externos.

El contexto anterior documenta que las plantillas `reserva_confirmacion` y `recordatorio_cita` llegaron a estar activas y que una confirmación real de una reserva pública se entregó desde este número. Esa comprobación histórica no sustituye una prueba después del nuevo despliegue. Los documentos antiguos contienen cuentas, identificadores y estados de revisión anteriores; los identificadores actuales se toman de la conexión almacenada en Supabase.

El mismo número se utilizará para los avisos de la agenda, las consultas comerciales del SaaS y la atención manual desde la bandeja. No se debe volver a registrar el número para añadir el adaptador de IA.

## Confirmaciones y recordatorios

La automatización existente programa una confirmación al crear una reserva autorizada y un recordatorio previo. El consentimiento se registra por reserva; disponer de un teléfono no constituye autorización para reutilizarlo en otra cita.

El motor soporta distintas anticipaciones y trata las reservas cercanas a su hora para separar los avisos. Los recordatorios respetan una franja de 08:00 a 20:00 según la zona horaria del negocio: se aplazan a la siguiente apertura cuando todavía llegan antes de la cita o se omiten si llegarían tarde. La confirmación tiene su tratamiento propio.

Los botones de las plantillas conservan su flujo de citas: confirmar registra la asistencia; cambiar cita registra una solicitud y detiene el recordatorio pendiente; cancelar cancela la reserva y sus trabajos pendientes. Cancelar una cita no equivale a darse de baja de todos los mensajes del negocio.

La cola y los envíos tienen idempotencia, deduplicación y tratamiento de resultados inciertos. Una respuesta de Meta que acepta un envío no demuestra por sí sola que el destinatario lo recibió. Un timeout no debe provocar un reenvío automático que duplique el mensaje.

## Planes comerciales acordados

| Plan | Precio mensual | Alcance comunicado |
| --- | --- | --- |
| Esencial | $599 MXN | Agenda web, confirmación y recordatorio por WhatsApp; hasta 600 citas con avisos y 1,200 mensajes automáticos al mes |
| Pro con Agente de IA | $899 MXN | Lo del Esencial más un agente configurado con información del negocio |

Ambos planes incluyen instalación gratuita. La web local, el catálogo del backend y la base de conocimiento del asistente se alinearon con estos importes. Los identificadores internos se conservan por compatibilidad: `PRO` corresponde al Esencial y `PREMIUM` al Pro con IA.

La migración `commercial-plans.sql` actualiza los precios y cuotas almacenados. Debe ejecutarse después de desplegar el motor actualizado, porque el motor anterior puede rechazar las cuotas nuevas. Sigue pendiente en producción.

La promoción pública de una prueba de 14 días se retiró de la portada. Eso no elimina automáticamente las reglas internas de pruebas y suscripciones. La venta automática todavía requiere integrar los enlaces de checkout y el webhook que confirme los pagos; mostrar precios o configurar una URL no activa por sí solo una suscripción.

## Integración actual de Gemini

El adaptador está en `whatsapp-cloud-api/src/services/reservation-assistant.mts`. Cuando existe `GEMINI_API_KEY`, realiza un `POST` mediante `fetch` nativo de Node.js a `https://generativelanguage.googleapis.com/v1beta/models/{modelo}:generateContent`.

El modelo se elige mediante `GEMINI_MODEL` y usa `gemini-3.5-flash-lite` por defecto. La solicitud contiene `systemInstruction`, `contents` y `generationConfig`, con temperatura `0.3` y un máximo de `350` tokens de salida. El worker conserva un tiempo límite de cinco segundos y pasa su señal de cancelación a la petición HTTP. El objetivo de responder en segundos requiere medir la API y la entrega reales; no se ha acreditado una latencia inferior a dos segundos.

Sin clave se conserva el proveedor que inyectan las pruebas locales. Un error del proveedor real no se sustituye por una respuesta simulada. El arranque normal exige una clave configurada para activar el asistente; su aceptación por Google se comprueba al realizar la petición.

El asistente se presenta como el asistente virtual de Reservas SaaS y responde en español. Recibe hasta seis mensajes de contexto y la base comercial activa. Se limita a temas del producto y no debe inventar precios ni descuentos. Las consultas de precios se convierten en el texto autorizado de los planes. Cuando el cliente pide contratar, una demo, una cotización a medida o un asesor, se activa el modo de atención humana y la marca interna de derivación se elimina antes del envío.

El procesamiento de IA ocurre después de persistir el evento recibido. La integración distingue texto entrante, duplicados, estados de entrega y botones para conservar el flujo de citas. Las pruebas cubren la deduplicación y la convivencia con la bandeja y la atención humana.

## Persistencia y configuración

Se aplicó `whatsapp-cloud-api/reservation-assistant.sql` en el Supabase del proyecto. Creó estas tablas del esquema privado `whatsapp_cloud`:

- `saas_knowledge_base`: información comercial autorizada y secciones activas.
- `whatsapp_chat_history`: historial cifrado, mensajes e información de los trabajos.
- `whatsapp_handoff`: estado de atención humana por conversación.

Las tres tienen RLS. Se verificó que `anon` y `authenticated` no tienen permisos de lectura ni escritura sobre ellas y que el rol limitado del servidor tiene los permisos necesarios. También se comprobó la conexión con ese rol y la resolución del emisor del asistente.

La implementación reutiliza `DATABASE_URL` con el rol PostgreSQL limitado, en lugar de añadir una clave administrativa de Supabase. Los tokens de Meta se recuperan de las credenciales cifradas de la empresa. Ninguna clave privada debe tener el prefijo `NEXT_PUBLIC_`, incluirse en el documento ni guardarse en Git.

Las variables del asistente ya preparadas en Railway y en el entorno local privado son `ASSISTANT_COMPANY_ID`, `ASSISTANT_PHONE_ID`, `ASSISTANT_BUSINESS_PHONE`, `GEMINI_MODEL` y `ASSISTANT_ENABLED=false`. La variable `GEMINI_API_KEY` está pendiente de que el propietario la añada privadamente en Railway.

## Punto exacto de continuación

El trabajo local está en la rama `trabajo-local`. Hay cambios previos importantes sin commit; deben conservarse. El último commit observado es `850fcc4`, relativo a bandeja, reservas públicas y mejoras de WhatsApp.

En la última verificación pasaron **77 pruebas del backend**, TypeScript de la web y TypeScript estricto del servicio. Las pruebas de Gemini interceptan HTTP: comprueban el formato de la solicitud, el modelo, la selección del proveedor, los errores, las respuestas vacías y la cancelación sin consumir la API real.

Al consultar Railway el 3 de diciembre, el servicio seguía existiendo con sus variables, pero no había un despliegue activo; los últimos despliegues figuraban retirados. El propietario está completando el pago para reactivar el servicio. El adaptador preparado todavía no está desplegado y la IA permanece apagada.

Se preparó un paquete local del backend con 13 archivos seleccionados y un manifiesto de integridad SHA256, bajo `whatsapp-cloud-api/.cache/reservation-release-Ofsfkk/`. El paquete contiene únicamente los archivos de ejecución y configuración de construcción; los secretos se conservan en las variables del servicio. Se verificaron sus hashes y la carga de sus módulos. La sesión existente de la CLI oficial de Railway está autenticada; en este equipo debe ejecutarse fuera del sandbox para resolver el perfil de Windows. La subida espera a que el propietario termine la activación del servicio.

El orden de continuación es:

1. Completar la activación de Railway y añadir `GEMINI_API_KEY` en las variables privadas del servicio existente `whatsapp-cloud-api`.
2. Subir el backend actualizado, incluidos `commercial-plans.json` y `src/services/*.mts`, manteniendo `ASSISTANT_ENABLED=false` durante la comprobación inicial.
3. Esperar a que el despliegue esté saludable y comprobar `/health`.
4. Aplicar `commercial-plans.sql` en Supabase después de ese despliegue.
5. Cambiar `ASSISTANT_ENABLED=true`, aplicar las variables y comprobar el arranque del asistente.
6. Enviar desde un teléfono de prueba una consulta al 0422 y verificar la respuesta real en WhatsApp y en la bandeja. Probar precios y derivación a humano y medir el tiempo de respuesta.
7. Verificar una reserva real con consentimiento, confirmación, botones y recordatorio, sin duplicar envíos ni reenviar resultados inciertos.
8. Publicar por separado en Vercel los cambios comerciales de la web que sigan locales.

## Mejoras pendientes del producto

Además de la activación inmediata, quedan la integración de cobros de suscripciones, la configuración completa de servicios y horarios por cada negocio, la incorporación de nuevos negocios con su propio número autorizado, la administración de agentes de IA por empresa, una experiencia clara de baja global de WhatsApp y la integración directa con Google Calendar.

Antes de ofrecer el producto a muchos negocios, deben comprobarse los flujos completos entre varias empresas y reforzarse las alertas de errores, la revisión de trabajos fallidos y la renovación de credenciales. Una bandeja funcional o una prueba local no acreditan por sí solas todo el circuito de producción.

## Archivos principales y forma de trabajar

Las áreas centrales son `app/`, `components/dashboard/`, `lib/pricing.ts`, `whatsapp-cloud-api/server.js`, `whatsapp-cloud-api/chat.js`, `whatsapp-cloud-api/native-automation.js`, `whatsapp-cloud-api/public-booking.js`, `whatsapp-cloud-api/src/services/` y los scripts SQL del backend. La guía de activación está en `whatsapp-cloud-api/README.md`.

Hay que conservar las modificaciones locales existentes y comprobar la rama y el diff antes de editar. `AGENTS.md` exige leer la documentación instalada de Next.js en `node_modules/next/dist/docs/` antes de escribir código relacionado. Los cambios de plantillas, permisos externos y pagos deben tratarse con su alcance específico. La información histórica compartida sirve de contexto, pero los estados vigentes se comprueban en los servicios y en la base de datos.

Las siguientes comprobaciones técnicas están disponibles: `npm --prefix whatsapp-cloud-api test`, `node node_modules/typescript/bin/tsc --noEmit`, `node node_modules/typescript/bin/tsc --noEmit -p whatsapp-cloud-api/tsconfig.json` y `npm run build` para la web cuando cambie su código.
