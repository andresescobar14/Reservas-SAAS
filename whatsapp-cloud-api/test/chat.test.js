const { test } = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { PGlite } = require("@electric-sql/pglite");
const { createPostgresDb, createApp, encryptToken, decryptToken, HttpError } = require("../server");
const { extractChatEvents, sendChatReply } = require("../chat");
const {
  createAssistantAnswer,
  readAssistantConfig,
  runAssistantJob,
  sendTypingIndicator,
} = require("../reservation-assistant");
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const OWNER = "11111111-1111-4111-8111-111111111111",
  OTHER = "22222222-2222-4222-8222-222222222222";
const PHONE = "584121111111",
  NUMBER = "1357561000784853",
  SECOND = "123456789012345";
async function fixture(t, assistant, onAssistantQueued) {
  const sql = new PGlite();
  await sql.waitReady;
  t.after(() => sql.close());
  await sql.exec(`create role anon;create role authenticated;create role service_role bypassrls;create role reserva_whatsapp nologin nosuperuser nobypassrls;
    create schema auth;create table auth.users(id uuid primary key,raw_user_meta_data jsonb default '{}');create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
    grant usage on schema public,auth to authenticated,service_role;grant execute on function auth.uid() to authenticated;`);
  await sql.exec(fs.readFileSync(path.join(__dirname, "../../supabase-schema.sql"), "utf8"));
  for (let repeat = 0; repeat < 2; repeat++)
    for (const file of [
      "schema.sql",
      "runtime-role.sql",
      "onboarding.sql",
      "automation.sql",
      "native-automation.sql",
      "chat.sql",
      ...(assistant ? ["reservation-assistant.sql", "assistant-payment-methods.sql"] : []),
    ])
      await sql.exec(
        fs
          .readFileSync(path.join(__dirname, "..", file), "utf8")
          .replace("grant connect on database postgres to reserva_whatsapp;", ""),
      );
  await sql.query("insert into auth.users(id) values($1),($2)", [OWNER, OTHER]);
  await sql.query("update public.companies set id=$2 where owner_id=$1", [OWNER, A]);
  await sql.query("update public.companies set id=$2 where owner_id=$1", [OTHER, B]);
  const config = {
    dbMode: "postgres",
    databaseUrl: "postgresql://localhost/test",
    encryptionKey: crypto.randomBytes(32).toString("hex"),
    appSecret: "s".repeat(32),
    verifyToken: "v".repeat(32),
    buttonSecret: "b".repeat(32),
    graphVersion: "v26.0",
    origins: ["http://localhost:3000"],
    supabaseUrl: "https://test.supabase.co",
    supabaseKey: "public-test-key",
    assistant,
  };
  if (assistant) {
    await sql.query("update public.companies set internal_owner_access=true where id=$1", [A]);
    await sql.exec(`insert into whatsapp_cloud.saas_knowledge_base(section_key,title,content,is_active) values
      ('esencial','Plan Esencial','Agenda y recordatorios por $599 MXN al mes.',true),
      ('pro','Plan Pro','Incluye asistente por $899 MXN al mes.',true),
      ('retirado','Precio anterior','El precio era $499 MXN.',false),
      ('pago_movil_ve','Pago Móvil','Destino privado de prueba',true),
      ('pago_paypal','PayPal','Destino desactivado de prueba',false)`);
  }
  await sql.query(
    `insert into whatsapp_cloud.companies(company_id,whatsapp_token_oficial,whatsapp_phone_id,whatsapp_acceso_aprobado,connection_state) values($1,$3,$4,true,'CONNECTED'),($2,$3,$5,true,'CONNECTED')`,
    [A, B, encryptToken("private-token", config.encryptionKey), NUMBER, SECOND],
  );
  const query = async (text, params = []) => {
    const r = await sql.query(text, params);
    return { rows: r.rows, rowCount: r.affectedRows || r.rows.length };
  };
  const pool = {
    query,
    on() {},
    async connect() {
      return { query, release() {} };
    },
    async end() {},
  };
  const db = createPostgresDb(config, pool),
    calls = [];
  const http = {
    async post(url, body) {
      calls.push({ url, body });
      return { data: { messages: [{ id: "wamid." + crypto.randomUUID() }] } };
    },
  };
  await sql.exec("set role reserva_whatsapp");
  const app = createApp({
    db,
    config,
    http,
    onAssistantQueued,
    authenticate: async (header) => {
      if (!header) throw new HttpError(401, "UNAUTHORIZED", "Inicia sesión");
      return header === "Bearer other" ? OTHER : OWNER;
    },
    logger: { error() {} },
  });
  const server = app.listen(0, "127.0.0.1");
  await new Promise((r) => server.once("listening", r));
  t.after(
    () =>
      new Promise((r) => {
        server.closeAllConnections();
        server.close(r);
      }),
  );
  const base = "http://127.0.0.1:" + server.address().port;
  async function api(route, { body, key, auth = "owner" } = {}) {
    const r = await fetch(base + "/api/whatsapp/inbox/" + route, {
      method: body ? "POST" : "GET",
      headers: {
        Authorization: "Bearer " + auth,
        "Content-Type": "application/json",
        ...(key ? { "Idempotency-Key": key } : {}),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    return { status: r.status, data: await r.json() };
  }
  const inbound = (patch = {}) => ({
    phoneId: NUMBER,
    peer: PHONE,
    phone: PHONE,
    name: "Ana Prueba",
    messageId: "wamid." + crypto.randomUUID(),
    sentAt: new Date().toISOString(),
    kind: "text",
    body: "Mensaje privado de prueba",
    ...patch,
  });
  const company = () => db.companies.findOne({ company_id: A, owner_id: OWNER });
  return { sql, db, query, config, http, calls, base, api, inbound, company };
}

test("el asistente permanece desactivado mientras falte la configuración completa", () => {
  const env = {
    ASSISTANT_ENABLED: "true",
    ASSISTANT_COMPANY_ID: A,
    ASSISTANT_PHONE_ID: NUMBER,
    ASSISTANT_BUSINESS_PHONE: "+584229999999",
  };
  assert.equal(readAssistantConfig(env), null);
  assert.equal(
    readAssistantConfig({ ...env, GEMINI_API_KEY: "test", ASSISTANT_ENABLED: "false" }),
    null,
  );
  assert.equal(
    readAssistantConfig({ ...env, GEMINI_API_KEY: "test" }).model,
    "gemini-3.5-flash-lite",
  );
  assert.equal(
    readAssistantConfig({
      ...env,
      GEMINI_API_KEY: "test",
      GEMINI_MODEL: " models/gemini-3.5-flash-lite ",
    }).model,
    "gemini-3.5-flash-lite",
  );
});

test("saludo directo, historial válido y diagnóstico del proveedor sin activar atención humana", async (t) => {
  const knowledge = [{ title: "Agenda", content: "Gestiona citas." }];
  const logs = [];
  const logger = { error: (label, details) => logs.push({ label, details }) };
  const config = { model: "gemini-3.5-flash-lite", apiKey: "test-key" };
  const timeout = t.mock.method(AbortSignal, "timeout", () => new AbortController().signal);
  let calls = 0;
  const answer = createAssistantAnswer(
    config,
    async (_url, request) => {
      calls++;
      const body = JSON.parse(request.body);
      assert.deepEqual(body.contents, [
        { role: "user", parts: [{ text: "¿Tienen agenda?" }, { text: "¿Qué incluye?" }] },
      ]);
      assert.deepEqual(body.generationConfig.responseJsonSchema.required, ["text"]);
      return Response.json({ error: { message: "Cuota agotada para test-key." } }, { status: 429 });
    },
    logger,
  );
  assert.match((await answer({ text: "¡Hola!", knowledge, recent: [] })).text, /Puedo contarte/);
  assert.equal(calls, 0);
  const result = await answer(
    {
      text: "¿Qué incluye?",
      knowledge,
      recent: [
        { direction: "incoming", body_encrypted: '"¿Tienen agenda?"' },
        { direction: "incoming", body_encrypted: "registro ilegible" },
        { direction: "outgoing", body_encrypted: '"Mensaje anterior"' },
      ],
    },
    (body) => body,
  );
  assert.match(result.text, /no pude consultar/);
  assert.equal(result.reason, undefined);
  assert.deepEqual(logs, [
    {
      label: "[assistant:provider]",
      details: {
        model: config.model,
        reason: "http_error",
        status: 429,
        message: "Cuota agotada para [clave oculta].",
      },
    },
  ]);
  assert.equal(calls, 1);
  assert.deepEqual(
    timeout.mock.calls.map(({ arguments: args }) => args),
    [[15_000]],
  );
});

test("webhook comercial: persistencia, precios vigentes, respuesta simulada y atención humana", async (t) => {
  const assistant = {
    companyId: A,
    phoneId: NUMBER,
    businessPhone: "584229999999",
    model: "gemini-3.5-flash-lite",
    apiKey: "test-key",
  };
  let notifications = 0;
  const f = await fixture(t, assistant, () => notifications++);
  await f.db.chat.capture([f.inbound({ sentAt: "2020-01-01T00:00:00Z" })]);
  await f.query(`insert into whatsapp_cloud.whatsapp_handoff(company_id,phone_id,phone_number,human_mode,reason)
                 select company_id,phone_id,peer_hash,true,'needs_review' from whatsapp_cloud.chat_conversations`);
  const request = [];
  const indicators = [];
  let finishIndicator;
  const options = {
    db: f.db,
    typing: (job, recipient) =>
      sendTypingIndicator({
        config: f.config,
        http: {
          async post(url, body) {
            indicators.push({ url, body, replies: f.calls.length });
            if (body.message_id === "wamid.features")
              await new Promise((resolve) => {
                finishIndicator = resolve;
              });
            if (body.message_id === "wamid.payment-options")
              throw new Error("Meta no mostró el indicador");
          },
        },
        decryptToken,
        job,
        recipient,
      }),
    answer: createAssistantAnswer(assistant, async (url, input) => {
      finishIndicator?.();
      request.push({ url, body: JSON.parse(input.body) });
      return Response.json({
        candidates: [
          {
            content: {
              parts: [
                { text: '{"text":"Esencial incluye agenda y recordatorios.","handoff":false}' },
              ],
            },
          },
        ],
      });
    }),
    send: (reserved, text) =>
      sendChatReply({
        db: f.db,
        config: f.config,
        http: f.http,
        HttpError,
        logger: { error() {} },
        decryptToken,
        reserved,
        text,
      }),
  };
  const sendWebhook = async (message, phoneId = NUMBER, signature = true) => {
    const raw = JSON.stringify({
      object: "whatsapp_business_account",
      entry: [
        {
          changes: [
            {
              field: "messages",
              value: {
                metadata: { phone_number_id: phoneId },
                messages: [
                  {
                    from: PHONE,
                    timestamp: String(Math.floor(Date.now() / 1000)),
                    ...message,
                  },
                ],
              },
            },
          ],
        },
      ],
    });
    const mac = crypto.createHmac("sha256", f.config.appSecret).update(raw).digest("hex");
    return (
      await fetch(`${f.base}/api/webhook`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Hub-Signature-256": `sha256=${signature ? mac : "invalid"}`,
        },
        body: raw,
      })
    ).status;
  };
  const text = (id, body) => ({ id: `wamid.${id}`, type: "text", text: { body } });
  const pricing = text("pricing", "¿Qué precios tienen?");
  assert.equal(await sendWebhook(pricing, NUMBER, false), 403);
  assert.equal(await sendWebhook(pricing), 200);
  assert.equal(await sendWebhook(pricing), 200);
  assert.equal(await sendWebhook(text("other", "Hola"), SECOND), 200);
  assert.equal(
    await sendWebhook({ id: "wamid.button", type: "button", button: { text: "Confirmar" } }),
    200,
  );
  assert.equal(await runAssistantJob(options), true);
  assert.equal(await runAssistantJob(options), false);
  assert.equal(notifications, 1);
  assert.equal(indicators.length, 1);
  assert.equal(indicators[0].replies, 0);
  assert.match(indicators[0].url, new RegExp(`/${NUMBER}/messages$`));
  assert.deepEqual(indicators[0].body, {
    messaging_product: "whatsapp",
    status: "read",
    message_id: "wamid.pricing",
    typing_indicator: { type: "text" },
  });
  assert.equal(f.calls.length, 1);
  assert.equal(request.length, 0);
  assert.match(f.calls[0].body.text.body, /\$599 MXN/);
  assert.match(f.calls[0].body.text.body, /\$899 MXN/);
  assert.doesNotMatch(f.calls[0].body.text.body, /499/);

  // Avanzar el reloj de la cuota del chat sin hacer dormir la prueba.
  const clearThrottle = () =>
    f.query(
      "update whatsapp_cloud.chat_messages set created_at=created_at-interval '2 seconds' where direction='outgoing'",
    );
  await clearThrottle();
  assert.equal(
    await sendWebhook(text("features", "¿Tienen calendario? Mi correo es ana@example.com")),
    200,
  );
  assert.equal(await runAssistantJob(options), true);
  assert.equal(request.length, 1);
  assert.match(request[0].url, /models\/gemini-3\.5-flash-lite:generateContent$/);
  assert.doesNotMatch(
    JSON.stringify(request[0].body),
    /ana@example.com|499|Destino privado de prueba/,
  );
  assert.equal(f.calls[1].body.text.body, "Esencial incluye agenda y recordatorios.");

  await clearThrottle();
  assert.equal(
    await sendWebhook({
      id: "wamid.receipt",
      type: "document",
      document: { id: "1234567890", filename: "comprobante.pdf" },
    }),
    200,
  );
  assert.equal(await runAssistantJob(options), true);
  assert.match(f.calls[2].body.text.body, /equipo revisará tu pago/);
  assert.equal(
    (await f.query("select human_mode,reason from whatsapp_cloud.whatsapp_handoff")).rows[0].reason,
    "requested",
  );
  assert.equal(await sendWebhook(text("followup", "¿Me pueden ayudar?")), 200);
  assert.equal(await runAssistantJob(options), true);
  assert.equal(f.calls.length, 3);
  assert.equal(indicators.length, 3);
  assert.equal(request.length, 1);
  assert.equal(
    (
      await f.query(
        "select state from whatsapp_cloud.whatsapp_chat_history where message_id='wamid.followup'",
      )
    ).rows[0].state,
    "skipped",
  );
  const conversation = (await f.api(A)).data.conversations[0];
  assert.equal(conversation.humanMode, true);
  const thread = await f.api(`${A}/${conversation.id}`);
  assert.ok(thread.data.messages.some((message) => message.body === "¿Me pueden ayudar?"));

  const resumePath = `${A}/${conversation.id}/resume-assistant`;
  assert.equal((await f.api(resumePath, { body: {}, auth: "other" })).status, 404);
  assert.equal(await sendWebhook(text("before-resume", "¿Sigue alguien ahí?")), 200);
  assert.equal((await f.api(resumePath, { body: {} })).status, 200);
  assert.equal(await runAssistantJob(options), false);
  assert.equal((await f.api(A)).data.conversations[0].humanMode, false);
  await clearThrottle();
  assert.equal(await sendWebhook(text("after-resume", "Qué precios tienen ?")), 200);
  assert.equal(await runAssistantJob(options), true);
  assert.match(f.calls[3].body.text.body, /\$599 MXN/);
  assert.match(f.calls[3].body.text.body, /\$899 MXN/);

  await clearThrottle();
  assert.equal(await sendWebhook(text("payment-options", "Qué métodos de pago recibe")), 200);
  assert.equal(await runAssistantJob(options), true);
  assert.equal(request.length, 1);
  assert.equal(indicators.at(-1).body.message_id, "wamid.payment-options");
  assert.equal(indicators.at(-1).replies, 4);
  assert.match(
    f.calls[4].body.text.body,
    /pago móvil \(Venezuela, Banesco\), transferencia bancaria en México \(Banorte\), Binance y PayPal/i,
  );
  assert.equal((await f.api(A)).data.conversations[0].humanMode, false);

  await clearThrottle();
  assert.equal(await sendWebhook(text("payment-without-plan", "Pagaría por pago móvil")), 200);
  assert.equal(await runAssistantJob(options), true);
  assert.match(f.calls[5].body.text.body, /Destino privado de prueba/);
  assert.match(f.calls[5].body.text.body, /¿Cuál plan deseas activar:/);

  await clearThrottle();
  assert.equal(await sendWebhook(text("select-pro", "El plan Pro")), 200);
  assert.equal(await runAssistantJob(options), true);
  assert.match(f.calls[6].body.text.body, /Plan Pro con Agente de IA.*\$899 MXN/);
  assert.match(f.calls[6].body.text.body, /envía el comprobante por este mismo chat/);

  await clearThrottle();
  assert.equal(await sendWebhook(text("payment-confirmed-plan", "Sí, me pasa los datos")), 200);
  assert.equal(await runAssistantJob(options), true);
  assert.equal(
    f.calls[7].body.text.body,
    "Datos de pago de Reservas - Codesc\n\nDestino privado de prueba",
  );

  await clearThrottle();
  assert.equal(await sendWebhook(text("missing-data", "Pásame los datos de PayPal")), 200);
  assert.equal(await runAssistantJob(options), true);
  assert.match(f.calls[8].body.text.body, /Un asesor te compartirá.*PayPal/);
  assert.doesNotMatch(f.calls[8].body.text.body, /Destino desactivado/);
  assert.equal((await f.api(A)).data.conversations[0].humanMode, false);

  await clearThrottle();
  assert.equal(
    await sendWebhook(text("mobile-with-punctuation", "Pásame los datos del pago. Movil")),
    200,
  );
  assert.equal(await runAssistantJob(options), true);
  assert.match(f.calls[9].body.text.body, /Destino privado de prueba/);
  assert.doesNotMatch(f.calls[9].body.text.body, /PayPal|¿Con cuál|¿Cuál plan deseas activar/);
  assert.equal(request.length, 1);
});

test("preguntas de cobro y datos desconocidos no se convierten en una derivación", async () => {
  const answer = createAssistantAnswer({ model: "gemini-3.5-flash-lite" }, async () =>
    Response.json({
      candidates: [{ content: { parts: [{ text: '{"text":"","handoff":true}' }] } }],
    }),
  );
  const payment = await answer({ text: "¿Puedo pagar por PayPal?" });
  assert.match(payment.text, /Un asesor te compartirá.*PayPal/);
  assert.equal(payment.reason, undefined);
  const direct = await answer({
    text: "¿Aceptan pago-movil?",
    details: [{ section_key: "pago_movil_ve", content: "Destino de ejemplo" }],
  });
  assert.match(direct.text, /Destino de ejemplo/);
  assert.doesNotMatch(direct.text, /puedes pedirme|¿Con cuál/);
  assert.equal((await answer({ text: "Ya pagué por transferencia" })).reason, undefined);
  const unknown = await answer({
    text: "¿Atienden los sábados?",
    knowledge: [{ title: "Agenda", content: "Gestiona citas." }],
  });
  assert.match(unknown.text, /no tengo ese dato confirmado/);
  assert.equal(unknown.reason, undefined);
});
test("la atención humana se reserva para comprobantes, soporte y cotizaciones a medida", async () => {
  const answer = createAssistantAnswer({ model: "gemini-3.5-flash-lite" }, async () => {
    throw new Error("Una consulta directa no debería llamar al proveedor");
  });
  for (const prompt of [
    "Quiero contratar",
    "¿Dónde envío el comprobante?",
    "¿Qué horarios hay?",
    "¿Dónde puedo reservar?",
    "¿Cuánto cuesta la instalación?",
  ])
    assert.equal((await answer({ text: prompt })).reason, undefined, prompt);
  for (const prompt of [
    "Aquí está mi comprobante",
    "Quiero hablar con una persona",
    "Necesito soporte técnico",
    "Necesito una cotización personalizada",
  ])
    assert.equal((await answer({ text: prompt })).reason, "requested", prompt);

  const details = [
    { section_key: "pago_movil_ve", content: "Destino de pago de prueba" },
    { section_key: "pago_clabe_mx", content: "Cuenta de ejemplo" },
  ];
  const payments = await answer({ text: "¿Cómo puedo pagar?", details });
  assert.match(payments.text, /Destino de pago de prueba/);
  assert.match(payments.text, /Cuenta de ejemplo/);
  assert.equal(payments.reason, undefined);
  const clabe = await answer({ text: "¿Cuál es la CLABE?", details });
  assert.match(clabe.text, /Cuenta de ejemplo/);
  assert.doesNotMatch(clabe.text, /Destino de pago de prueba/);
  const price = await answer({ text: "Quiero contratar" });
  assert.match(price.text, /\$599 MXN\/mes/);
  assert.match(price.text, /\$899 MXN\/mes/);
  assert.match(price.text, /instalación es gratuita/i);
});

test("una confirmación contextual del plan evita volver a pedirlo en el cobro", async () => {
  const answer = createAssistantAnswer({ model: "gemini-3.5-flash-lite" });
  const details = [{ section_key: "pago_movil_ve", content: "Destino de ejemplo" }];
  const recent = [
    { direction: "incoming", body_encrypted: JSON.stringify("Sí, por favor") },
    { direction: "outgoing", body_encrypted: JSON.stringify("¿Quieres activar el Plan Pro?") },
  ];
  const confirmed = await answer(
    { text: "Pásame los datos del pago móvil", recent, details },
    (value) => value,
  );
  assert.match(confirmed.text, /Destino de ejemplo/);
  assert.doesNotMatch(confirmed.text, /¿Cuál plan deseas activar/);
  recent[0].body_encrypted = JSON.stringify("¿Qué incluye el Plan Pro?");
  const unconfirmed = await answer(
    { text: "Pásame los datos del pago móvil", recent, details },
    (value) => value,
  );
  assert.match(
    unconfirmed.text,
    /¿Cuál plan deseas activar: el Plan Esencial \(\$599 MXN\/mes\) o el Plan Pro con Agente de IA \(\$899 MXN\/mes\)\?/,
  );
  recent[0].body_encrypted = JSON.stringify("Sí, por favor");
  recent[1].body_encrypted = JSON.stringify("¿Quieres saber más del Plan Pro?");
  const informationOnly = await answer(
    { text: "Pásame los datos del pago móvil", recent, details },
    (value) => value,
  );
  assert.match(informationOnly.text, /¿Cuál plan deseas activar/);
});

test("El Esencial confirma su importe al responder a la pregunta de planes", async () => {
  let requests = 0;
  const answer = createAssistantAnswer({ model: "gemini-3.5-flash-lite" }, async () => {
    requests++;
    throw new Error("La confirmación se resuelve con el catálogo");
  });
  const content = "Banesco\n  Cuenta de prueba\n";
  const details = await answer({
    text: "Pásame los datos del pago móvil",
    details: [{ section_key: "pago_movil_ve", content }],
  });
  assert.ok(
    details.text.startsWith(
      `Datos de pago de Reservas - Codesc\n\n${content}\n\n¿Cuál plan deseas activar:`,
    ),
  );
  const result = await answer(
    {
      text: "El Esencial",
      recent: [{ direction: "outgoing", body_encrypted: JSON.stringify(details.text) }],
    },
    (value) => value,
  );
  assert.match(result.text, /Plan Esencial.*\$599 MXN/);
  assert.match(result.text, /envía el comprobante por este mismo chat/);
  assert.equal(result.reason, undefined);
  assert.equal(requests, 0);
});

test("descarta del historial y de la respuesta las instrucciones copiadas por el proveedor", async () => {
  const previousLeak = "Nunca inventes precios ni confirmes pagos o proporciones cuentas";
  const logs = [];
  let useNewRule = false;
  const answer = createAssistantAnswer(
    { model: "gemini-3.5-flash-lite" },
    async (_url, request) => {
      const payload = JSON.parse(request.body);
      assert.doesNotMatch(JSON.stringify(payload.contents), /Nunca inventes precios/);
      const copied = useNewRule
        ? payload.systemInstruction.parts[0].text.split("\n")[0]
        : previousLeak;
      return Response.json({
        candidates: [{ content: { parts: [{ text: JSON.stringify({ text: copied }) }] } }],
      });
    },
    { warn: (_label, details) => logs.push(details.reason) },
  );
  const request = {
    text: "¿Tienen un sistema para barberías?",
    recent: [
      { direction: "outgoing", body_encrypted: JSON.stringify(previousLeak) },
      { direction: "incoming", body_encrypted: JSON.stringify("Hola") },
    ],
  };
  assert.match((await answer(request, (value) => value)).text, /no tengo ese dato confirmado/);
  useNewRule = true;
  assert.match((await answer(request, (value) => value)).text, /no tengo ese dato confirmado/);
  assert.deepEqual(logs, ["internal_instructions", "internal_instructions"]);
});

test("bandeja real: captura cifrada, deduplicación, permisos y aislamiento de números/empresas", async (t) => {
  const f = await fixture(t),
    event = f.inbound();
  await f.db.chat.capture([
    event,
    event,
    f.inbound({ phoneId: SECOND, body: "Privado de otra empresa" }),
  ]);
  const list = await f.api(A);
  assert.equal(list.status, 200);
  assert.equal(list.data.conversations.length, 1);
  const chat = list.data.conversations[0];
  assert.equal(chat.unread, 1);
  assert.equal(chat.messages[0].body, event.body);
  assert.equal((await f.api(B)).status, 404);
  assert.equal((await f.api(A, { auth: "other" })).status, 404);
  assert.equal((await f.api(`${B}/${chat.id}`, { auth: "other" })).status, 404);
  const raw = await f.query("select body_encrypted from whatsapp_cloud.chat_messages");
  assert.ok(
    raw.rows.every(
      (row) => row.body_encrypted.startsWith("v1.") && !row.body_encrypted.includes("privado"),
    ),
  );
  await f.sql.exec("reset role;set role authenticated");
  await assert.rejects(f.query("select * from whatsapp_cloud.chat_messages"), /permission denied/);
});
test("lectura explícita no consume un mensaje que llega después; conserva la ventana original", async (t) => {
  const f = await fixture(t);
  await f.db.chat.capture([f.inbound()]);
  const c = (await f.api(A)).data.conversations[0],
    first = c.messages[0];
  await f.db.chat.capture([f.inbound({ sentAt: new Date(Date.now() - 3600000).toISOString() })]);
  assert.equal((await f.api(`${A}/${c.id}/read`, { body: { messageId: first.id } })).status, 200);
  const list = (await f.api(A)).data.conversations[0];
  assert.equal(list.unread, 1);
  assert.equal(list.lastInboundAt, c.lastInboundAt);
});
test("respuesta real: destinatario del servidor, idempotencia y texto cifrado sin activar automatización", async (t) => {
  const f = await fixture(t);
  await f.db.chat.capture([f.inbound()]);
  const c = (await f.api(A)).data.conversations[0],
    key = crypto.randomUUID();
  const route = `${A}/${c.id}/reply`,
    body = { text: "Hola, te esperamos.", phone: "525599999999", companyId: B };
  assert.equal((await f.api(route, { body, key })).status, 200);
  assert.equal((await f.api(route, { body, key })).status, 200);
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].body.to, PHONE);
  assert.equal(f.calls[0].body.type, "text");
  assert.equal((await f.api(route, { body: { text: "Otro mensaje" }, key })).status, 409);
  assert.equal((await f.api(route, { body, key, auth: "other" })).status, 404);
  assert.equal((await f.query("select * from whatsapp_cloud.usage")).rows.length, 0);
});
test("ventana cerrada, texto inválido y suspensión se bloquean antes de Meta", async (t) => {
  const f = await fixture(t);
  await f.db.chat.capture([f.inbound({ sentAt: new Date(Date.now() - 86401000).toISOString() })]);
  const c = (await f.api(A)).data.conversations[0];
  assert.equal(
    (await f.api(`${A}/${c.id}/reply`, { body: { text: "Hola" }, key: crypto.randomUUID() })).data
      .error,
    "WINDOW_CLOSED",
  );
  assert.equal(
    (
      await f.api(`${A}/${c.id}/reply`, {
        body: { text: "a".repeat(4097) },
        key: crypto.randomUUID(),
      })
    ).status,
    400,
  );
  await f.sql.exec("reset role");
  await f.query(
    "update whatsapp_cloud.companies set status_pago='SUSPENDIDO' where company_id=$1",
    [A],
  );
  await f.sql.exec("set role reserva_whatsapp");
  assert.equal(
    (await f.api(`${A}/${c.id}/reply`, { body: { text: "Hola" }, key: crypto.randomUUID() })).data
      .error,
    "SUSPENDED",
  );
  assert.equal(f.calls.length, 0);
});
test("timeout no reenvía, recibos asíncronos fallidos se muestran y no hay regresión desde leído", async (t) => {
  const f = await fixture(t);
  await f.db.chat.capture([f.inbound()]);
  const c = (await f.api(A)).data.conversations[0],
    key = crypto.randomUUID();
  f.http.post = async () => {
    f.calls.push({});
    throw new Error("timeout");
  };
  const route = `${A}/${c.id}/reply`,
    body = { text: "Respuesta" };
  assert.equal((await f.api(route, { body, key })).status, 503);
  const repeated = await f.api(route, { body, key });
  assert.equal(repeated.data.message.delivery, "unknown");
  assert.equal(f.calls.length, 1);
  assert.equal(
    (await f.api(route, { body, key: crypto.randomUUID() })).data.error,
    "SEND_PENDING_REVIEW",
  );
  const company = await f.company();
  await f.db.chat.recordTemplate(
    company,
    { phone: PHONE, patientName: "Ana", date: "2100-01-01", time: "12:00" },
    "wamid.template",
  );
  const stamp = Math.floor(Date.now() / 1000),
    receipt = { phoneId: NUMBER, messageId: "wamid.template", status: "failed", timestamp: stamp };
  await f.db.chat.capture([], [receipt]);
  let messages = (await f.api(`${A}/${c.id}`)).data.messages;
  assert.equal(messages.find((m) => m.kind === "template").delivery, "failed");
  await f.db.chat.capture(
    [],
    [
      { ...receipt, status: "read", timestamp: stamp + 1 },
      { ...receipt, status: "sent", timestamp: stamp + 2 },
    ],
  );
  messages = (await f.api(`${A}/${c.id}`)).data.messages;
  assert.equal(messages.find((m) => m.kind === "template").delivery, "read");
});
test("el webhook firmado persiste texto antes del 200 y no abre la ventana con plantillas salientes", async (t) => {
  const f = await fixture(t),
    body = {
      object: "whatsapp_business_account",
      entry: [
        {
          changes: [
            {
              field: "messages",
              value: {
                metadata: { phone_number_id: NUMBER },
                contacts: [{ wa_id: PHONE, profile: { name: "Ana" } }],
                messages: [
                  {
                    id: "wamid.incoming",
                    from: PHONE,
                    timestamp: String(Math.floor(Date.now() / 1000)),
                    type: "text",
                    text: { body: "Hola, ¿están abiertos?" },
                  },
                ],
              },
            },
          ],
        },
      ],
    };
  assert.equal(extractChatEvents(body)[0].body, "Hola, ¿están abiertos?");
  const raw = JSON.stringify(body),
    signature =
      "sha256=" + crypto.createHmac("sha256", f.config.appSecret).update(raw).digest("hex");
  const send = (sign) =>
    fetch(f.base + "/webhook", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Hub-Signature-256": sign },
      body: raw,
    });
  assert.equal((await send("sha256=invalid")).status, 403);
  assert.equal((await send(signature)).status, 200);
  assert.equal((await send(signature)).status, 200);
  assert.equal((await f.api(A)).data.conversations[0].messages[0].body, "Hola, ¿están abiertos?");
  const company = await f.company();
  await f.db.chat.recordTemplate(
    company,
    { phone: "584122222222", patientName: "Luis", date: "2100-01-01", time: "12:00" },
    "wamid.only-template",
  );
  const outbound = (await f.api(A)).data.conversations.find((c) => c.phone === "+584122222222");
  assert.equal(outbound.lastInboundAt, null);
});

test("paginación recorre conversaciones y mensajes sin mezclar cursores de otra empresa", async (t) => {
  const f = await fixture(t);
  const events = Array.from({ length: 52 }, (_, i) =>
    f.inbound({
      peer: "584120000" + String(i).padStart(3, "0"),
      phone: "584120000" + String(i).padStart(3, "0"),
    }),
  );
  await f.db.chat.capture(events);
  const first = (await f.api(A)).data;
  assert.equal(first.conversations.length, 50);
  assert.equal(first.hasMore, true);
  const second = (await f.api(`${A}?before=${first.nextCursor}`)).data;
  assert.equal(second.conversations.length, 2);
  assert.equal(second.hasMore, false);
  assert.equal(
    new Set([...first.conversations, ...second.conversations].map((c) => c.id)).size,
    52,
  );
  assert.equal((await f.api(`${B}?before=${first.nextCursor}`, { auth: "other" })).status, 400);
  assert.equal((await f.api(`${A}?before=invalid`)).status, 400);
  const chat = first.conversations[0],
    event = events.find((e) => "+" + e.phone === chat.phone);
  await f.db.chat.capture(
    Array.from({ length: 55 }, (_, i) =>
      f.inbound({
        peer: event.peer,
        phone: event.phone,
        sentAt: new Date(Date.now() - i * 1000).toISOString(),
      }),
    ),
  );
  const page1 = (await f.api(`${A}/${chat.id}`)).data,
    page2 = (await f.api(`${A}/${chat.id}?before=${page1.nextCursor}`)).data;
  assert.equal(page1.messages.length, 50);
  assert.equal(page2.messages.length, 6);
  assert.equal(new Set([...page1.messages, ...page2.messages].map((m) => m.id)).size, 56);
});

test("un recibo que llega antes de guardar el ID de envío se concilia desde la cola durable", async (t) => {
  const f = await fixture(t);
  await f.db.chat.capture([f.inbound()]);
  const chat = (await f.api(A)).data.conversations[0];
  f.http.post = async () => {
    const receipt = {
      id: "delivery:early",
      kind: "delivery",
      phoneId: NUMBER,
      messageId: "wamid.early",
      status: "read",
      timestamp: Math.floor(Date.now() / 1000),
    };
    await f.db.enqueue([receipt]);
    await f.db.chat.capture([], [receipt]);
    return { data: { messages: [{ id: "wamid.early" }] } };
  };
  const result = await f.api(`${A}/${chat.id}/reply`, {
    body: { text: "Respuesta de prueba" },
    key: crypto.randomUUID(),
  });
  assert.equal(result.status, 200);
  assert.equal(result.data.message.delivery, "read");
});
