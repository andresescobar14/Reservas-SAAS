# Contexto de Reservas SaaS para continuar el desarrollo

Estado del código actualizado al 5 de diciembre de 2026. Reservas - Codesc es un SaaS para que negocios de servicios administren citas, clientes y conversaciones de WhatsApp desde una misma plataforma. La rama de publicación es `main`; contiene la atención comercial, los métodos de pago, la conversión BCV y las mejoras de reservas públicas. Los estados de infraestructura fechados el 3 de diciembre se conservan como antecedentes, no como una comprobación de producción del día 5.

## Objetivo del producto

El propietario quiere vender el software a barberías, salones, spas, consultorios y otros negocios que trabajan con citas. Cada empresa debe tener su cuenta, clientes, agenda, configuración y conversaciones privadas. Un negocio no puede consultar ni modificar los datos de otro.

El flujo deseado es que el negocio se registre, configure sus servicios y horarios, conecte su WhatsApp oficial y comparta un enlace de reservas. Sus clientes deben poder reservar desde ese enlace sin crear una cuenta. La cita debe aparecer automáticamente en la agenda del negocio y, cuando el cliente autorice WhatsApp, generar una confirmación y un recordatorio.

La bandeja de mensajes permite continuar la atención desde el mismo dashboard. El plan con IA contempla un agente configurado con los precios, servicios, horarios y preguntas frecuentes de cada negocio. La integración que se está activando ahora corresponde al asistente comercial del propio SaaS; la administración de agentes independientes para todos los clientes sigue siendo una ampliación del producto.

## Arquitectura y servidores

| Componente | Responsabilidad |
| --- | --- |
| Next.js 16, React 19 y TypeScript | Landing, autenticación, dashboard, agenda, clientes, bandeja y reservas públicas |
| Vercel | Aloja el frontend y sus operaciones de servidor; existe una entrada alternativa para el backend de WhatsApp |
| Supabase | Autenticación, PostgreSQL, aislamiento por empresa y colas persistentes |
| Railway | Ejecuta el backend Node.js 24 y los workers de WhatsApp y automatización |
| Meta WhatsApp Cloud API | Recibe y envía los mensajes del número oficial conectado |
| Gemini | Redacta respuestas comerciales a partir de instrucciones, información autorizada e historial |

El frontend público es `https://reservas-saas-ae.vercel.app`. El backend está configurado para `https://whatsapp-cloud-api-production-de1d.up.railway.app`. El chequeo de salud es `/health` y el webhook de Meta admite `/webhook` y `/api/webhook`.

El flujo operativo usa la API oficial de Meta con conexión directa. Evolution API, el motor QR de `whatsapp-engine/` y los escenarios antiguos de Make pertenecen al trabajo previo. Cal.com es una integración opcional mediante webhooks firmados. La integración directa con Google Calendar sigue pendiente.

El modo Railway mantiene los workers en ejecución continua. La entrada alternativa `whatsapp-cloud-api/api/index.js` permite procesar las colas de citas en Vercel mediante peticiones y un endpoint privado `/internal/tick`, protegido con `CRON_SECRET`; ese modo requiere una tarea programada externa y fuerza el asistente comercial a desactivado. El asistente actual utiliza el worker del servidor. Las colas se almacenan en PostgreSQL y el backend no necesita Chromium ni archivos de sesión de WhatsApp.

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
| Esencial | $599 MXN | Agenda web, confirmación y recordatorio por WhatsApp; el catálogo del backend asigna 1,200 mensajes al mes |
| Pro con Agente de IA | $899 MXN | Incluye el agente configurado para el negocio; el catálogo actual del backend asigna 2,500 mensajes al mes |

Ambos planes incluyen instalación gratuita. Los precios de la web se presentan en `lib/pricing.ts`; los importes y cuotas del backend se definen en `whatsapp-cloud-api/commercial-plans.json`. Los identificadores internos se conservan por compatibilidad: `PRO` corresponde al Esencial y `PREMIUM` al Pro con IA.

La migración `commercial-plans.sql` actualiza los precios y cuotas almacenados. En una instalación existente debe ejecutarse después de desplegar un motor compatible. Antes de aplicarla se comprueba el esquema remoto y se conserva el consumo registrado.

La promoción pública de una prueba de 14 días se retiró de la portada. Eso no elimina automáticamente las reglas internas de pruebas y suscripciones. La pantalla de suscripción usa `BILLING_CHECKOUT_URL` cuando está configurada. La venta automática todavía requiere integrar el webhook que confirme los pagos; mostrar precios o configurar una URL no activa por sí solo una suscripción.

## Integración actual de Gemini

La lógica de respuestas está en `whatsapp-cloud-api/src/services/reservation-assistant.mts`; `whatsapp-cloud-api/reservation-assistant.js` mantiene la persistencia y el worker. El proveedor realiza un `POST` mediante `fetch` nativo de Node.js a `https://generativelanguage.googleapis.com/v1beta/models/{modelo}:generateContent` y transmite `GEMINI_API_KEY` en la cabecera privada correspondiente.

El modelo se elige mediante `GEMINI_MODEL` y usa `gemini-4-hydrogen` por defecto. La solicitud contiene `systemInstruction`, `contents` y `generationConfig`, con temperatura `0.35`, un máximo de `1500` tokens y `thinkingLevel` bajo para texto o medio cuando se pudo cargar una imagen. La consulta utiliza `AbortSignal.timeout(15000)`. El margen de tokens permite completar el razonamiento y la salida; la brevedad se pide en las instrucciones, con tres o cuatro líneas por mensaje. La latencia real depende del proveedor y de la entrega de Meta.

`readAssistantConfig` mantiene el asistente desactivado si faltan la clave o los identificadores requeridos. Las pruebas inyectan respuestas HTTP y no consumen la API real. Los fallos de consulta se registran con la clave oculta y se tratan con el mensaje operativo previsto por el servicio.

El asistente se presenta como el asistente virtual de Reservas SaaS y responde en español. La persistencia recupera los diez mensajes anteriores del cliente con sus respuestas en orden cronológico. Se limita a temas del producto y no debe inventar precios ni descuentos. Las fichas disponibles en `whatsapp_cloud.saas_knowledge_base` se entregan conservando su contenido; los importes de referencia de cada método se calculan o seleccionan en el servidor y los datos privados de cobro no se envían al modelo. El flujo pregunta por el plan y el método, entrega los datos y solicita el comprobante. Un comprobante identificado, una solicitud explícita de atención humana o una cotización a medida pasan la conversación al equipo.

La función `getBcvRateContext` consulta `https://ve.dolarapi.com/v1/dolares/oficial` con un plazo de 2.5 segundos y valida el campo `promedio`. Conserva la cotización durante treinta minutos y evita consultas simultáneas duplicadas. Las referencias configurables son `PLAN_ESENCIAL_USD=30` y `PLAN_PRO_USD=45`; el servidor calcula los bolívares con dos decimales. Ante un fallo utiliza dólares aproximados y recuerda que para Pago Móvil aplica la tasa oficial BCV del día, sin romper la entrega de los datos de pago. El texto usa un solo asterisco para negritas y evita encabezados Markdown.

El procesamiento de IA ocurre después de persistir el evento recibido. La integración distingue texto entrante, duplicados, estados de entrega y botones para conservar el flujo de citas. Las pruebas cubren la deduplicación y la convivencia con la bandeja y la atención humana.

## Persistencia y configuración

Se aplicó `whatsapp-cloud-api/reservation-assistant.sql` en el Supabase del proyecto. Creó estas tablas del esquema privado `whatsapp_cloud`:

- `saas_knowledge_base`: información comercial autorizada y secciones activas.
- `whatsapp_chat_history`: historial cifrado, mensajes e información de los trabajos.
- `whatsapp_handoff`: estado de atención humana por conversación.

Las tres tienen RLS. Se verificó que `anon` y `authenticated` no tienen permisos de lectura ni escritura sobre ellas y que el rol limitado del servidor tiene los permisos necesarios. También se comprobó la conexión con ese rol y la resolución del emisor del asistente.

La implementación reutiliza `DATABASE_URL` con el rol PostgreSQL limitado, en lugar de añadir una clave administrativa de Supabase. Los tokens de Meta se recuperan de las credenciales cifradas de la empresa. Ninguna clave privada debe tener el prefijo `NEXT_PUBLIC_`, incluirse en el documento ni guardarse en Git.

Las variables del asistente son `ASSISTANT_COMPANY_ID`, `ASSISTANT_PHONE_ID`, `ASSISTANT_BUSINESS_PHONE`, `GEMINI_MODEL`, `GEMINI_API_KEY` y `ASSISTANT_ENABLED`. Los importes de referencia se configuran con `PLAN_ESENCIAL_USD` y `PLAN_PRO_USD`. La publicación del código no sustituye la comprobación de estas variables privadas en el servicio que lo ejecuta.

## Punto exacto de continuación

La rama de publicación es `main`. El 5 de diciembre se integró la rama histórica `trabajo-local` sobre la versión más reciente de GitHub, conservando la implementación actual del asistente, los métodos de pago, las mejoras de reservas públicas y la actualización de Next.js a 16.4.6. Los módulos y pruebas antiguos sustituidos por la implementación actual quedan en el historial de Git.

En la integración del 5 de diciembre pasaron las 82 pruebas del backend, las 37 del frontend, TypeScript de la web y del módulo de respuestas, lint y la compilación de producción de Next.js. La suite incluye webhooks, aislamiento, historial, cobro, conversión BCV, caché, fallos del proveedor y tratamiento de imágenes. Estas pruebas simulan los proveedores y no acreditan por sí solas una entrega real de WhatsApp.

Al consultar Railway el 3 de diciembre, el servicio seguía existiendo con sus variables, pero no había un despliegue activo; los últimos despliegues figuraban retirados. Ese es un antecedente: el estado del servicio, su facturación y sus variables deben comprobarse en el entorno de destino antes de una nueva activación.

Los paquetes de despliegue históricos guardados en `.cache` corresponden a versiones anteriores. Una nueva publicación debe prepararse desde `main`, con los archivos del Dockerfile actual y el módulo TypeScript de respuestas. Los secretos permanecen en las variables del servicio.

El orden de continuación es:

1. Comprobar la infraestructura elegida y las variables privadas del servicio existente `whatsapp-cloud-api`.
2. Publicar el backend desde `main`, incluidos `reservation-assistant.js`, `commercial-plans.json` y `src/services/reservation-assistant.mts`.
3. Esperar a que el despliegue esté saludable y comprobar `/health`.
4. Verificar las migraciones de Supabase, incluidas las fichas de pago, y aplicar las que falten en el orden compatible con el backend.
5. Comprobar `ASSISTANT_ENABLED=true` en el servicio con worker y confirmar el arranque del asistente.
6. Enviar desde un teléfono de prueba una consulta al 0422 y verificar la respuesta real en WhatsApp y en la bandeja. Probar precios y derivación a humano y medir el tiempo de respuesta.
7. Verificar una reserva real con consentimiento, confirmación, botones y recordatorio, sin duplicar envíos ni reenviar resultados inciertos.
8. Comprobar el despliegue del frontend y los precios mostrados en producción.

## Mejoras pendientes del producto

Además de la activación inmediata, quedan la integración de cobros de suscripciones, la configuración completa de servicios y horarios por cada negocio, la incorporación de nuevos negocios con su propio número autorizado, la administración de agentes de IA por empresa, una experiencia clara de baja global de WhatsApp y la integración directa con Google Calendar.

Antes de ofrecer el producto a muchos negocios, deben comprobarse los flujos completos entre varias empresas y reforzarse las alertas de errores, la revisión de trabajos fallidos y la renovación de credenciales. Una bandeja funcional o una prueba local no acreditan por sí solas todo el circuito de producción.

## Archivos principales y forma de trabajar

Las áreas centrales son `app/`, `components/dashboard/`, `lib/pricing.ts`, `whatsapp-cloud-api/server.js`, `whatsapp-cloud-api/chat.js`, `whatsapp-cloud-api/native-automation.js`, `whatsapp-cloud-api/public-booking.js`, `whatsapp-cloud-api/reservation-assistant.js`, `whatsapp-cloud-api/src/services/` y los scripts SQL del backend. La guía de activación está en `whatsapp-cloud-api/README.md`.

Hay que conservar las modificaciones locales existentes y comprobar la rama y el diff antes de editar. `AGENTS.md` exige leer la documentación instalada de Next.js en `node_modules/next/dist/docs/` antes de escribir código relacionado. Los cambios de plantillas, permisos externos y pagos deben tratarse con su alcance específico. La información histórica compartida sirve de contexto, pero los estados vigentes se comprueban en los servicios y en la base de datos.

Las comprobaciones principales son `npm --prefix whatsapp-cloud-api test`, `npm test`, `npm run typecheck`, `npm run lint` y `npm run build`. El módulo de respuestas también puede comprobarse con `node node_modules/typescript/bin/tsc --noEmit --strict --module nodenext --target es2023 --skipLibCheck --resolveJsonModule whatsapp-cloud-api/src/services/reservation-assistant.mts`; el objetivo ES2023 incluye `Array.findLast`, compatible con Node.js 24.
