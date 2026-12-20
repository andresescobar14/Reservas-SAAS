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
  sendLocationPin,
  loadAssistantImage,
  loadAssistantAudio,
} = require("../reservation-assistant");
const {
  createDailyReportService,
  readDailyReportConfig,
} = require("../src/services/daily-report.mts");
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const OWNER = "11111111-1111-4111-8111-111111111111",
  OTHER = "22222222-2222-4222-8222-222222222222";
const PHONE = "584121111111",
  NUMBER = "1357561000784853",
  SECOND = "123456789012345";
const testModels = {
  text: "vendor-a/text-primary",
  textFallback: "vendor-b/text-fallback",
  vision: "vendor-b/vision-primary",
  visionFallback: "vendor-a/vision-fallback",
  audio: "vendor-b/audio-primary",
};
function gatewayRaw(content, { model = testModels.text, finishReason = "stop", promptTokens = 120, completionTokens = 45 } = {}) {
  return Response.json({
    model,
    choices: [{ finish_reason: finishReason, message: { role: "assistant", content } }],
    usage: { prompt_tokens: promptTokens, completion_tokens: completionTokens },
  });
}
function providerReply(text, { action = "reply", method = "none", plan = "none", model = testModels.text } = {}) {
  return gatewayRaw(JSON.stringify({ action, text, method, plan }), { model });
}
function lastUserText(body) {
  const user = body.messages.findLast((m) => m.role === "user");
  if (!user) return "";
  if (typeof user.content === "string") return user.content;
  return user.content.findLast((part) => part.type === "text")?.text ?? "";
}
function systemPrompt(body) {
  return body.messages.find((m) => m.role === "system")?.content ?? "";
}
async function fixture(t, assistant, onAssistantQueued, extraConfig = {}) {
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
      ...(assistant
        ? [
            "reservation-assistant.sql",
            "assistant-payment-methods.sql",
            "assistant-binance-prices.sql",
            "assistant-upgrades.sql",
          ]
        : []),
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
    dailyReport: readDailyReportConfig({}),
    ...extraConfig,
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
    logger: { error() {}, info() {}, warn() {} },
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
    readAssistantConfig({ ...env, OPENROUTER_API_KEY: "test", ASSISTANT_ENABLED: "false" }),
    null,
  );
  const defaults = readAssistantConfig({ ...env, OPENROUTER_API_KEY: "test" });
  assert.equal(defaults.apiKey, "test");
  assert.equal(defaults.siteUrl, "https://reservas-codesc.app");
  assert.ok(defaults.models.text.includes("/"));
  assert.ok(defaults.models.textFallback.includes("/"));
  assert.ok(defaults.models.vision.includes("/"));
  assert.ok(defaults.models.visionFallback.includes("/"));
  assert.ok(defaults.models.audio.includes("/"));

  const custom = readAssistantConfig({
    ...env,
    OPENROUTER_API_KEY: "test",
    OPENROUTER_SITE_URL: "https://mi-negocio.app",
    OPENROUTER_TEXT_MODEL: testModels.text,
    OPENROUTER_TEXT_FALLBACK: testModels.textFallback,
    OPENROUTER_VISION_MODEL: testModels.vision,
    OPENROUTER_VISION_FALLBACK: testModels.visionFallback,
    OPENROUTER_AUDIO_MODEL: testModels.audio,
  });
  assert.equal(custom.siteUrl, "https://mi-negocio.app");
  assert.deepEqual(custom.models, testModels);
});

test("saludo directo, historial válido, cabeceras, llave por negocio y diagnóstico sin activar atención humana", async (t) => {
  const knowledge = [{ title: "Agenda", content: "Gestiona citas." }];
  const logs = [];
  const logger = { error: (label, details) => logs.push({ label, details }), info() {} };
  const config = { apiKey: "global-key", siteUrl: "https://reservas-codesc.app", models: testModels };
  const timeout = t.mock.method(AbortSignal, "timeout", () => new AbortController().signal);
  let calls = 0;
  const seenHeaders = [];
  const answer = createAssistantAnswer(
    config,
    async (url, request) => {
      calls++;
      assert.equal(url, "https://openrouter.ai/api/v1/chat/completions");
      seenHeaders.push(request.headers);
      const body = JSON.parse(request.body);
      assert.deepEqual(body.models, [testModels.text, testModels.textFallback]);
      assert.equal(body.temperature, 0.4);
      assert.equal(body.max_tokens, 1200);
      assert.equal(body.user, "negocio-123");
      assert.equal(lastUserText(body), "¿Tienen agenda?\n¿Qué incluye?");
      return Response.json({ error: { message: "Cuota agotada para tenant-key-1." } }, { status: 429 });
    },
    logger,
  );
  assert.match((await answer({ text: "¡Hola!", knowledge, recent: [] })).text, /CodescIA/);
  assert.equal(calls, 0);
  const result = await answer({
    text: "¿Qué incluye?",
    tenantApiKey: "tenant-key-1",
    tenantId: "negocio-123",
    knowledge,
    recent: [
      { role: "model", text: "Mensaje anterior" },
      { role: "user", text: "¿Tienen agenda?" },
    ],
  });
  assert.match(result.text, /inconveniente momentáneo/);
  assert.equal(result.reason, undefined);
  assert.equal(seenHeaders[0].Authorization, "Bearer tenant-key-1");
  assert.equal(seenHeaders[0]["Content-Type"], "application/json");
  assert.equal(seenHeaders[0]["HTTP-Referer"], "https://reservas-codesc.app");
  assert.equal(seenHeaders[0]["X-Title"], "Reservas - Codesc");
  assert.deepEqual(logs, [
    {
      label: "[assistant:provider]",
      details: {
        status: 429,
        body: '{"error":{"message":"Cuota agotada para [clave oculta]."}}',
      },
    },
  ]);
  assert.equal(calls, 1);
  assert.deepEqual(
    timeout.mock.calls.map(({ arguments: args }) => args),
    [[20_000]],
  );

  // Respaldo automático a la llave global cuando tenantApiKey no se pasa.
  let fallbackAuth;
  const globalOnly = createAssistantAnswer(
    config,
    async (_url, request) => {
      fallbackAuth = request.headers.Authorization;
      return providerReply("Respuesta normal con llave global.");
    },
    logger,
  );
  assert.equal((await globalOnly({ text: "¿Cómo funciona la agenda?" })).text, "Respuesta normal con llave global.");
  assert.equal(fallbackAuth, "Bearer global-key");

  const truncated = createAssistantAnswer(
    config,
    async () => gatewayRaw("texto cortado", { finishReason: "length" }),
    logger,
  );
  assert.match((await truncated({ text: "¿Cómo funciona?" })).text, /automatiza la atención de tu negocio/i);
  assert.equal(logs.at(-1).details.reason, "output_limit");
});

test("una respuesta al saludo se recupera después de un timeout sin cambiar el contexto ni activar cobro", async (t) => {
  const timeout = t.mock.method(AbortSignal, "timeout", () => new AbortController().signal);
  const warnings = [];
  const requests = [];
  const answer = createAssistantAnswer(
    { apiKey: "test-key", models: testModels },
    async (_url, { body }) => {
      requests.push(body);
      if (requests.length === 1) throw new DOMException("Tiempo agotado", "TimeoutError");
      return providerReply("¡Me alegra! ¿En qué puedo ayudarte?");
    },
    { warn: (_label, details) => warnings.push(details), info() {} },
  );
  const result = await answer({
    text: "Bien",
    recent: [
      { role: "user", text: "¿Cómo estás?" },
      { role: "model", text: "¡Bien, gracias! ¿Y tú?" },
    ],
  });
  assert.deepEqual(result, { text: "¡Me alegra! ¿En qué puedo ayudarte?" });
  assert.equal(requests.length, 2);
  assert.equal(requests[0], requests[1]);
  const payload = JSON.parse(requests[1]);
  assert.equal(lastUserText(payload), "Bien");
  assert.deepEqual(warnings.map(({ reason }) => reason), ["timeout"]);
  assert.deepEqual(timeout.mock.calls.map(({ arguments: args }) => args), [[20_000], [20_000]]);
});

test("un 503 se reintenta una sola vez y un segundo fallo todavía responde al saludo", async () => {
  const failures = [];
  const warnings = [];
  let calls = 0;
  const answer = createAssistantAnswer(
    { apiKey: "test-key", models: testModels },
    async () => {
      calls++;
      if (calls === 1) return new Response("No disponible", { status: 503 });
      throw new DOMException("Tiempo agotado", "TimeoutError");
    },
    {
      error: (_label, detail) => failures.push(detail),
      warn: (_label, detail) => warnings.push(detail),
    },
  );
  const result = await answer({ text: "Bien" });
  assert.match(result.text, /¡Me alegra saberlo!/);
  assert.equal(calls, 2);
  assert.equal(failures[0].status, 503);
  assert.equal(failures[0].body, "No disponible");
  assert.equal(warnings[0].reason, "http_503");
  assert.equal(failures[1].reason, "timeout");
});

test("si el proveedor falla, el asistente usa el plan de la conversación y los datos aprobados", async () => {
  let attempts = 0;
  const answer = createAssistantAnswer(
    { apiKey: "test-key", models: testModels },
    async () => {
      attempts++;
      return new Response("Cuota agotada", { status: 429 });
    },
    { error() {} },
  );
  const recent = [
    { role: "user", text: "Quiero el Chatbot IA por Binance" },
    { role: "model", text: "Revisa los datos de pago", payment: { plan: "chatbot", method: "pago_binance", delivered: true } },
    { role: "user", text: "Y del Plan Completo, ¿me cuentas más?" },
  ];
  const features = await answer({ text: "¿Qué contiene ese plan?", recent });
  assert.match(features.text, /Plan Completo.*899 MXN/);
  assert.match(features.text, /Agenda Web/i);
  assert.doesNotMatch(features.text, /Binance|700|Datos de pago/);
  assert.equal(features.payment, undefined);

  const content = "PayPal.me/destino-autorizado";
  const account = await answer({
    text: "¿Me pasas los datos de PayPal?",
    knowledge: [{ section_key: "pago_paypal", content }],
  });
  assert.equal(account.text, `Datos de pago de Reservas - Codesc\n${content}`);
  assert.equal(account.payment.method, "pago_paypal");
  const missing = await answer({ text: "¿Me pasas los datos de PayPal?" });
  assert.match(missing.text, /quieres que .*persona/i);
  assert.doesNotMatch(missing.text, /paypal\.me/i);
  assert.equal(missing.reason, undefined);
  assert.equal(attempts, 3);
});

test("webhook comercial: persistencia, precios vigentes, respuesta simulada y atención humana", async (t) => {
  const assistant = {
    companyId: A,
    phoneId: NUMBER,
    businessPhone: "584229999999",
    apiKey: "test-key",
    siteUrl: "https://reservas-codesc.app",
    models: testModels,
  };
  let notifications = 0;
  const f = await fixture(t, assistant, () => notifications++);
  await f.db.chat.capture([f.inbound({ sentAt: "2020-01-01T00:00:00Z" })]);
  await f.query(`insert into whatsapp_cloud.whatsapp_handoff(company_id,phone_id,phone_number,human_mode,reason)
                 select company_id,phone_id,peer_hash,true,'needs_review' from whatsapp_cloud.chat_conversations`);
  const request = [];
  const indicators = [];
  let finishIndicator;
  const image = { mimeType: "image/png", data: "YQ==" };
  const options = {
    db: f.db,
    loadImage: async (_job, _recipient, mediaId) => {
      assert.equal(mediaId, "1234567891");
      return image;
    },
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
      const body = JSON.parse(input.body);
      request.push({ url, body });
      // Si es la clasificación de imagen Nivel 1, indicamos foto normal (no comprobante)
      if (body.model === testModels.text && body.temperature === 0.1) {
        return gatewayRaw(
          JSON.stringify({
            isReceipt: false,
            confidence: "high",
            method: null,
            amount: null,
            currency: null,
            reference: null,
            date: null,
            reason: "Captura del panel, no es un comprobante de pago.",
          }),
        );
      }
      const message = lastUserText(body).split("\n").at(-1);
      if (message === "Quiero pagar")
        return providerReply("", { action: "start_payment" });
      if (message === "Qué métodos de pago recibe")
        return providerReply("Aceptamos Pago Móvil, transferencia en México, PayPal y Binance.");
      if (message === "Pásame los datos de PayPal")
        return providerReply("", { action: "send_details", method: "pago_paypal" });
      if (message === "Sí, me pasa los datos")
        return providerReply("", { action: "send_details" });
      if (message.includes("pago"))
        return providerReply("", { action: "send_details", method: "pago_movil_ve" });
      if (message === "Qué precios tienen ?")
        return providerReply("Plan Chatbot IA: $700 MXN/mes y Plan Completo: $899 MXN/mes. Instalación gratis.");
      return providerReply("Plan Completo incluye Chatbot IA, Agenda Web y recordatorios.");
    }, { error() {}, info() {}, warn() {}, log() {} }, async () => Response.json({ promedio: 100.125 })),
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
  assert.match(f.calls[0].body.text.body, /\$700 MXN/);
  assert.match(f.calls[0].body.text.body, /\$899 MXN/);
  assert.doesNotMatch(f.calls[0].body.text.body, /499|599|800|999/);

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
  assert.equal(request[0].url, "https://openrouter.ai/api/v1/chat/completions");
  // También verifica que los registros legacy 'esencial'/'pro' en Supabase se filtran del prompt.
  assert.doesNotMatch(
    JSON.stringify(request[0].body),
    /ana@example.com|499|599|Plan Esencial|Plan Pro|Destino privado de prueba/,
  );
  assert.equal(f.calls[1].body.text.body, "Plan Completo incluye Chatbot IA, Agenda Web y recordatorios.");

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
  assert.equal(thread.data.humanMode, true);
  assert.ok(thread.data.messages.some((message) => message.body === "¿Me pueden ayudar?"));

  const resumePath = `${A}/${conversation.id}/resume-assistant`;
  assert.equal((await f.api(resumePath, { body: {}, auth: "other" })).status, 404);
  assert.equal(await sendWebhook(text("before-resume", "¿Sigue alguien ahí?")), 200);
  assert.equal((await f.api(resumePath, { body: {} })).status, 200);
  assert.equal(await runAssistantJob(options), false);
  assert.equal((await f.api(A)).data.conversations[0].humanMode, false);
  assert.equal((await f.api(`${A}/${conversation.id}`)).data.humanMode, false);
  await clearThrottle();
  assert.equal(await sendWebhook(text("after-resume", "Qué precios tienen ?")), 200);
  assert.equal(await runAssistantJob(options), true);
  assert.match(f.calls[3].body.text.body, /\$700 MXN/);
  assert.match(f.calls[3].body.text.body, /\$899 MXN/);

  async function turn(id, message) {
    await clearThrottle();
    assert.equal(await sendWebhook(text(id, message)), 200);
    assert.equal(await runAssistantJob(options), true);
    return f.calls.at(-1).body.text.body;
  }

  assert.match(await turn("payment-options", "Qué métodos de pago recibe"), /Pago Móvil.*México.*PayPal.*Binance/);
  assert.equal(indicators.at(-1).body.message_id, "wamid.payment-options");
  assert.equal(indicators.at(-1).replies, 4);
  assert.equal((await f.api(A)).data.conversations[0].humanMode, false);

  const start = await turn("start-payment", "Quiero pagar");
  assert.match(start, /¿Cuál plan deseas activar:/);
  assert.match(start, /¿Por cuál vía prefieres pagar/);
  const details = await turn("payment-without-plan", "Pagaría por pago móvil");
  assert.ok(details.startsWith("Datos de pago de Reservas - Codesc\nDestino privado de prueba"));
  assert.match(details, /¿Cuál plan deseas activar:/);

  const selected = await turn("select-completo", "El plan Completo");
  assert.match(selected, /Ya tienes arriba.*Plan Completo.*\$899 MXN/);
  assert.match(selected, /\$45 USD = 4\.505,63 Bs\./);
  assert.doesNotMatch(selected, /\$35 USD/);
  assert.match(selected, /envía la captura del comprobante por este mismo chat/i);
  assert.doesNotMatch(selected, /vía prefieres|Destino privado/);
  const repeated = await turn("continue-payment", "Quiero pagar");
  assert.match(repeated, /Ya tienes arriba.*\$899 MXN/);
  assert.doesNotMatch(repeated, /vía prefieres|Cuál plan/);

  const resend = await turn("payment-confirmed-plan", "Sí, me pasa los datos");
  assert.ok(resend.startsWith("Datos de pago de Reservas - Codesc\nDestino privado de prueba"));
  assert.match(resend, /\$899 MXN/);
  assert.doesNotMatch(resend, /¿Cuál plan deseas activar/);

  const missing = await turn("missing-data", "Pásame los datos de PayPal");
  assert.match(missing, /Un asesor te compartirá.*PayPal/);
  assert.doesNotMatch(missing, /Destino desactivado/);
  assert.equal((await f.api(A)).data.conversations[0].humanMode, false);

  const returned = await turn("mobile-with-punctuation", "Pásame los datos del pago. Movil");
  assert.match(returned, /Destino privado de prueba/);
  assert.doesNotMatch(returned, /PayPal|¿Con cuál|¿Cuál plan deseas activar/);
  assert.doesNotMatch(JSON.stringify(request), /Destino privado de prueba|Destino desactivado/);

  const latest = await f.query(
    "select meta_message_id from whatsapp_cloud.chat_messages where direction='outgoing' order by sent_at desc limit 1",
  );
  const saved = await f.query(
    "select role,content,state from whatsapp_cloud.whatsapp_chat_history where message_id in ($1,$2)",
    ["wamid.select-completo", latest.rows[0].meta_message_id],
  );
  assert.equal(saved.rows.length, 2);
  assert.ok(saved.rows.every(({ content, state }) => content.startsWith("v1.") && state === "sent"));
  assert.deepEqual(saved.rows.map(({ role }) => role).sort(), ["model", "user"]);

  const beforeBinance = request.length;
  const binance = await turn("binance-details", "Me pasas el binance");
  assert.match(binance, /^Datos de pago de Reservas - Codesc\nBinance ID: 516102184\n/);
  assert.match(binance, /\$899 MXN \/ \$45 USDT/);
  for (const [id, question] of [["usdt-amount", "¿Cuánto es en usdt?"], ["binance-amount", "¿Cuánto es?"]]) {
    const quoted = await turn(id, question);
    assert.match(quoted, /\$899 MXN \/ \$45 USDT/);
    assert.doesNotMatch(quoted, /BCV|\bBs\.|\$35 USDT|no pude consultar/);
  }
  assert.equal(request.length, beforeBinance);

  // Se incluyen los diez mensajes previos aunque sus timestamps de Meta coincidan.
  for (let i = 1; i <= 11; i++)
    assert.equal(await sendWebhook(text("bulk-" + i, "Contexto " + i)), 200);
  assert.equal(await sendWebhook(text("history-limit", "Consulta final")), 200);
  for (let i = 0; i < 12; i++) {
    await clearThrottle();
    assert.equal(await runAssistantJob(options), true);
  }
  const last = request
    .at(-1)
    .body.messages.filter(({ role }) => role === "user")
    .flatMap(({ content }) => (typeof content === "string" ? content.split("\n") : []));
  assert.deepEqual(last, [...Array.from({ length: 10 }, (_, i) => "Contexto " + (i + 2)), "Consulta final"]);

  await clearThrottle();
  assert.equal(await sendWebhook({
    id: "wamid.generic-image",
    type: "image",
    image: { id: "1234567891", caption: "¿Dónde encuentro la agenda en esta imagen?" },
  }), 200);
  assert.equal(await runAssistantJob(options), true);
  const vision = request.at(-1).body;
  assert.deepEqual(vision.models, [testModels.text, testModels.textFallback]);
  assert.deepEqual(vision.messages.at(-1).content.at(-1), {
    type: "image_url",
    image_url: { url: `data:${image.mimeType};base64,${image.data}` },
  });

  const previousRequests = request.length;
  const sum = await turn("direct-sum", "55092 + 6?");
  assert.equal(sum, "El resultado es *55.098*.");
  const greeting = await turn("casual-greeting", "Cómo estás?");
  assert.equal(greeting, "¡Bien, gracias por preguntar! ¿Y tú?");
  assert.equal(request.length, previousRequests);
});

test("soporte y comprobantes derivan solo cuando la solicitud es explícita", async () => {
  const answer = createAssistantAnswer({ apiKey: "test-key", models: testModels }, async () =>
    providerReply("Puedes seguir por este chat."),
    { info() {} },
  );
  for (const prompt of [
    "Quiero contratar",
    "¿Dónde envío el comprobante?",
    "¿Qué horarios hay?",
    "¿Dónde puedo reservar?",
    "¿Cuánto cuesta la instalación?",
    "Ya pagué por transferencia",
    "No quiero hablar con una persona",
    "¿Qué es una cotización personalizada?",
  ])
    assert.equal((await answer({ text: prompt })).reason, undefined, prompt);
  for (const prompt of [
    "Aquí está mi comprobante",
    "Quiero hablar con una persona",
    "Prefiero que Andrés me contacte por aquí",
    "Necesito soporte técnico",
    "Necesito una cotización personalizada",
  ])
    assert.equal((await answer({ text: prompt })).reason, "requested", prompt);
});

test("las preguntas después del cobro responden el turno y no vuelven a enviar la ficha", async () => {
  const recent = [
    { role: "user", text: "Quiero pagar el Chatbot IA por Pago Móvil" },
    {
      role: "model",
      text: "Datos de pago de Reservas - Codesc\nDestino de prueba",
      payment: { plan: "chatbot", method: "pago_movil_ve", delivered: true },
    },
  ];
  const knowledge = [{ section_key: "pago_movil_ve", content: "Destino de prueba" }];
  let invalidAction = false;
  let requests = 0;
  const answer = createAssistantAnswer(
    { apiKey: "test-key", models: testModels },
    async (_url, request) => {
      requests++;
      const body = JSON.parse(request.body);
      const prompt = systemPrompt(body);
      assert.doesNotMatch(JSON.stringify(body), /Destino de prueba/);
      assert.doesNotMatch(prompt, /Estado del cobro/);
      assert.match(prompt, /Cada pago cubre un mes de servicio/);
      if (invalidAction)
        return providerReply("", { action: "send_details", method: "pago_movil_ve" });
      assert.equal(lastUserText(body), "¿Qué incluye el plan?");
      return providerReply("Incluye Chatbot IA 24/7 entrenado con tu negocio.");
    },
    {},
  );
  assert.equal(
    (await answer({ text: "Cuanto dura ese plan ?", recent, knowledge })).text,
    "El *Plan Chatbot IA* se cobra por mes. Cada pago cubre un mes de servicio.",
  );
  assert.match((await answer({ text: "¿Cuánto duran los planes?" })).text, /Cada pago cubre un mes/);
  assert.equal((await answer({ text: "Cuánto es 2+2", recent, knowledge })).text, "El resultado es *4*.");
  assert.equal(requests, 0);
  const text = "¿Qué incluye el plan?";
  assert.equal((await answer({ text, recent, knowledge })).text, "Incluye Chatbot IA 24/7 entrenado con tu negocio.");
  invalidAction = true;
  const result = await answer({ text, recent, knowledge });
  assert.match(result.text, /no tengo ese dato confirmado/);
  assert.doesNotMatch(result.text, /Destino de prueba|Datos de pago|\$700/);
});

test("la ficha conserva el texto de Supabase y El Chatbot IA confirma el importe", async () => {
  let requests = 0;
  const answer = createAssistantAnswer(
    { apiKey: "test-key", models: testModels },
    async () => {
      requests++;
      return providerReply("", { action: "send_details", method: "pago_movil_ve" });
    },
    console,
    async () => Response.json({ promedio: 100.125 }),
  );
  const content = "Banesco\n  Cuenta de prueba\n";
  const knowledge = [{ section_key: "pago_movil_ve", content }];
  const details = await answer({ text: "Pásame los datos del pago móvil", knowledge });
  assert.ok(details.text.startsWith(
    `Datos de pago de Reservas - Codesc\n${content}\n¿Cuál plan deseas activar:`,
  ));
  for (const model of [
    { role: "model", text: details.text },
    { role: "model", text: details.text, payment: details.payment },
  ]) {
    const result = await answer({ text: "El Chatbot IA", knowledge, recent: [model] });
    assert.match(result.text, /Ya tienes arriba.*Plan Chatbot IA.*\$700 MXN/);
    assert.match(result.text, /envía la captura del comprobante por este mismo chat/);
    assert.equal(result.reason, undefined);
  }
  // Regresión: "Tienen pago móvil", "Pásalo" tras mencionar Pago Móvil (aunque antes hubiera Binance) y "El pago móvil pásalo".
  const avail = await answer({ text: "Tienen pago móvil", knowledge });
  assert.match(avail.text, /^Sí, aceptamos Pago Móvil\./);
  assert.match(avail.text, /Tasa BCV/);

  const switched = await answer({
    text: "Pásalo",
    knowledge,
    recent: [
      { role: "model", text: "Datos Binance", payment: { plan: "completo", method: "pago_binance", delivered: true } },
      { role: "user", text: "Tienen pago móvil" },
      { role: "model", text: "Sí, aceptamos Pago Móvil (Venezuela, Banesco)." },
    ],
  });
  assert.ok(switched.text.startsWith(`Datos de pago de Reservas - Codesc\n${content}\n`));
  assert.doesNotMatch(switched.text, /Binance/);

  const explicitMobile = await answer({ text: "El pago móvil pásalo", knowledge });
  assert.ok(explicitMobile.text.startsWith(`Datos de pago de Reservas - Codesc\n${content}\n`));
  assert.equal(requests, 0);
});

test("Binance contesta con tarifas fijas aunque fallen los proveedores y recupera una elección previa", async (t) => {
  const request = t.mock.fn(async () => { throw new Error("Proveedor sin conexión"); });
  const answer = createAssistantAnswer({ apiKey: "test-key", models: testModels }, request, console, request);
  const quote = await answer({ text: "¿Cuánto es en USDT?" });
  assert.match(quote.text, /\$700 MXN \/ \$35 USDT/);
  assert.match(quote.text, /\$899 MXN \/ \$45 USDT/);
  assert.match(quote.text, /Instalación gratis/);
  assert.doesNotMatch(quote.text, /BCV|Binance ID/);

  const recent = [
    { role: "user", text: "Quiero pagar por Binance" },
    { role: "model", text: "En este momento no pude consultar esa información. Intenta de nuevo en unos segundos y seguimos desde aquí." },
    { role: "user", text: "El Chatbot IA" },
  ];
  const continued = await answer({ text: "¿Cuánto es?", recent });
  assert.equal(continued.payment.plan, "chatbot");
  assert.equal(continued.payment.method, "pago_binance");
  assert.match(continued.text, /Binance ID: 516102184/);
  assert.match(continued.text, /\$700 MXN \/ \$35 USDT/);
  assert.match(continued.text, /captura del comprobante/);
  assert.doesNotMatch(continued.text, /BCV|\$45 USDT|no pude consultar/);

  const legacy = [
    { role: "user", text: "Me pasas el binance" },
    {
      role: "model",
      text: "Datos de pago de Reservas - Codesc\nBinance ID\n516102184\nEl importe del *Plan Chatbot IA* es *$700 MXN*.",
    },
  ];
  const legacyQuote = await answer({ text: "Cuánto es", recent: legacy });
  assert.match(legacyQuote.text, /\$700 MXN \/ \$35 USDT/);
  assert.doesNotMatch(legacyQuote.text, /BCV|\$45 USDT|Binance ID|no pude consultar/);

  // Regresión: "Si me envías los datos" y "No me los has enviado" tras mencionar Binance entregan el ID oficial al instante.
  const promisedBinance = [
    { role: "model", text: "Te envío los datos de pago de Binance para el Plan Completo." },
  ];
  for (const followUp of ["Si me envías los datos", "No me los has enviado"]) {
    const resent = await answer({ text: followUp, recent: promisedBinance });
    assert.match(resent.text, /^Datos de pago de Reservas - Codesc\nBinance ID: 516102184\n/, followUp);
  }
  assert.equal(request.mock.callCount(), 0);
});

test("calcula ambos planes en BCV, reutiliza la tasa durante 30 minutos y la incluye en las instrucciones", async (t) => {
  let now = 0;
  t.mock.method(Date, "now", () => now);
  const timeout = t.mock.method(AbortSignal, "timeout", () => new AbortController().signal);
  let rateRequests = 0;
  const prompts = [];
  const answer = createAssistantAnswer(
    { apiKey: "test-key", models: testModels },
    async (_url, request) => {
      prompts.push(systemPrompt(JSON.parse(request.body)));
      return providerReply("Puedes reservar desde el enlace público.");
    },
    { info() {} },
    async (url, options) => {
      assert.equal(url, "https://ve.dolarapi.com/v1/dolares/oficial");
      assert.equal(options.redirect, "error");
      rateRequests++;
      return Response.json({ promedio: rateRequests === 1 ? 100.125 : 200, fechaActualizacion: "2026-12-04T00:00:00-04:00" });
    },
  );
  const [first, second] = await Promise.all([
    answer({ text: "¿Cuánto en bolívares?" }),
    answer({ text: "¿Cuánto en dólares?" }),
  ]);
  assert.equal(first.text, second.text);
  assert.match(first.text, /\$35 USD = 3\.504,38 Bs\./);
  assert.match(first.text, /\$45 USD = 4\.505,63 Bs\./);
  assert.match(first.text, /Tasa BCV publicada el/);
  assert.match(first.text, /captura del comprobante por este mismo chat/);
  assert.equal(first.text.split("\n").length, 4);
  assert.equal(rateRequests, 1);
  assert.equal(prompts.length, 0);

  now = 30 * 60 * 1000 - 1;
  await answer({ text: "¿Cómo funciona la agenda?" });
  assert.match(prompts[0], /\$45 USD = 4\.505,63 Bs\./);
  assert.equal(rateRequests, 1);

  now++;
  const afterExpiry = await answer({
    text: "¿Sería cuánto?",
    recent: [{ role: "model", text: "Plan Completo elegido", payment: { plan: "completo" } }],
  });
  assert.match(afterExpiry.text, /\$45 USD = 9\.000,00 Bs\./);
  assert.doesNotMatch(afterExpiry.text, /Chatbot IA/);
  assert.equal(rateRequests, 2);
  assert.deepEqual(timeout.mock.calls.map(({ arguments: args }) => args[0]), [2500, 20000, 2500]);
});

test("si BCV falla, entrega la ficha de Supabase con dólares aproximados sin derivar ni llamar al modelo", async () => {
  let rateRequests = 0;
  let modelRequests = 0;
  const answer = createAssistantAnswer(
    { apiKey: "test-key", models: testModels },
    async () => { modelRequests++; return providerReply("No se esperaba una llamada."); },
    { error() {} },
    async () => { rateRequests++; throw new DOMException("Timeout", "TimeoutError"); },
  );
  const content = "Banesco\n  Cuenta de prueba\n";
  const result = await answer({
    text: "Quiero pagar el Completo por pago móvil",
    knowledge: [{ section_key: "pago_movil_ve", content }],
  });
  assert.ok(result.text.startsWith(`Datos de pago de Reservas - Codesc\n${content}\n`));
  assert.match(result.text, /~\$45 USD/);
  assert.doesNotMatch(result.text, /~\$35|(?:\d|\s) Bs\./);
  assert.match(result.text, /tasa oficial BCV del día/);
  assert.match(result.text, /captura del comprobante/);
  assert.equal(result.reason, undefined);
  assert.equal(modelRequests, 0);
  assert.equal(rateRequests, 1);
});

test("comprobante nítido se resuelve en Nivel 1 sin invocar Nivel 2 y cruza tasa BCV", async () => {
  const payloads = [];
  const visionLogs = [];
  const answer = createAssistantAnswer(
    { apiKey: "test-key", models: testModels },
    async (_url, request) => {
      const body = JSON.parse(request.body);
      payloads.push(body);
      return gatewayRaw(
        JSON.stringify({
          isReceipt: true,
          confidence: "high",
          method: "Pago Móvil Banesco",
          amount: 5006.25,
          currency: "VES",
          reference: "849201",
          date: "2026-12-11",
          reason: "Comprobante nítido de Pago Móvil.",
        }),
        { model: testModels.text, finishReason: "stop", promptTokens: 320, completionTokens: 64 },
      );
    },
    { log: (_label, details) => visionLogs.push(details), error() {}, info() {} },
    async () => Response.json({ promedio: 100.125 }),
  );

  const image = { mimeType: "image/png", data: "YQ==" };
  const result = await answer({
    text: "[Imagen o documento adjunto]",
    recent: [{ role: "model", text: "Plan Completo", payment: { plan: "completo", method: "pago_movil_ve" } }],
    loadImage: async () => image,
  });

  // Solo 1 llamada (Nivel 1), nunca escaló a Nivel 2.
  assert.equal(payloads.length, 1);
  assert.equal(payloads[0].model, testModels.text);
  assert.equal(payloads[0].temperature, 0.1);
  assert.equal(result.reason, "requested");
  assert.equal(result.receipt.tier, 1);
  assert.equal(result.receipt.amount, 5006.25);
  assert.equal(result.receipt.currency, "VES");
  assert.equal(result.receipt.reference, "849201");
  assert.match(result.text, /Pago Móvil Banesco/);
  assert.match(result.text, /5\.006,25 Bs\./);
  assert.match(result.text, /849201/);
  assert.match(result.text, /2026-12-11/);
  assert.match(result.text, /tasa BCV/i);
  assert.deepEqual(visionLogs, [
    {
      tier: 1,
      model: testModels.text,
      finish_reason: "stop",
      prompt_tokens: 320,
      completion_tokens: 64,
    },
  ]);
});

test("comprobante borroso/dudoso escala automáticamente a Nivel 2 y foto normal no escala", async () => {
  const payloads = [];
  const visionLogs = [];
  let scenario = "escalate";
  const answer = createAssistantAnswer(
    { apiKey: "test-key", models: testModels },
    async (_url, request) => {
      const body = JSON.parse(request.body);
      payloads.push(body);
      if (scenario === "escalate") {
        if (body.model === testModels.text) {
          return gatewayRaw(
            JSON.stringify({
              isReceipt: true,
              confidence: "low",
              method: "Pago Móvil",
              amount: 4505.63,
              currency: "VES",
              reference: null,
              date: null,
              reason: "Referencia borrosa por foto tomada a otra pantalla.",
            }),
            { model: testModels.text, promptTokens: 300, completionTokens: 55 },
          );
        }
        return gatewayRaw(
          JSON.stringify({
            isReceipt: true,
            confidence: "high",
            method: "Binance Pay",
            amount: 45,
            currency: "USDT",
            reference: "BN-992817",
            date: "2026-12-11",
            reason: "Comprobante leído en Nivel 2.",
          }),
          { model: testModels.vision, promptTokens: 610, completionTokens: 78 },
        );
      }
      if (scenario === "non-receipt") {
        if (body.model === testModels.text && body.temperature === 0.1) {
          return gatewayRaw(
            JSON.stringify({
              isReceipt: false,
              confidence: "high",
              method: null,
              amount: null,
              currency: null,
              reference: null,
              date: null,
              reason: "Foto de menú o local, no es un comprobante.",
            }),
            { model: testModels.text, promptTokens: 250, completionTokens: 40 },
          );
        }
        return providerReply("### Opciones\n**Agenda** desde el panel.");
      }
      throw new Error("Proveedor temporalmente caído");
    },
    { log: (_label, details) => visionLogs.push(details), error() {}, info() {} },
    async () => Response.json({ promedio: 100.125 }),
  );

  const image = { mimeType: "image/jpeg", data: "YQ==" };
  const escalated = await answer({ text: "[Comprobante de pago adjunto]", loadImage: async () => image });
  assert.equal(payloads.length, 2);
  assert.equal(payloads[0].model, testModels.text);
  assert.deepEqual(payloads[1].models, [testModels.vision, testModels.visionFallback]);
  assert.equal(payloads[1].temperature, 0.15);
  assert.equal(payloads[1].max_tokens, 1500);
  assert.equal(escalated.reason, "requested");
  assert.equal(escalated.receipt.tier, 2);
  assert.equal(escalated.receipt.reference, "BN-992817");
  assert.equal(escalated.receipt.amount, 45);
  assert.match(escalated.text, /Binance Pay/);
  assert.match(escalated.text, /BN-992817/);
  assert.deepEqual(visionLogs.map((l) => l.tier), [1, 2]);

  // Foto normal (isReceipt: false, confidence: "high"): responde con modelo de texto sin escalar a Nivel 2.
  payloads.length = 0;
  scenario = "non-receipt";
  const generic = await answer({ text: "¿Qué dice aquí?", loadImage: async () => image });
  assert.equal(generic.text, "Opciones\n*Agenda* desde el panel.");
  assert.equal(generic.reason, undefined);
  assert.equal(payloads.length, 2);
  assert.equal(payloads[0].model, testModels.text);
  assert.deepEqual(payloads[1].models, [testModels.text, testModels.textFallback]);

  // Si ambos niveles fallan y venía etiquetado como comprobante, usa respaldo seguro.
  scenario = "fail";
  const safeFallback = await answer({ text: "[Comprobante de pago adjunto]", loadImage: async () => image });
  assert.equal(safeFallback.reason, "requested");
  assert.match(safeFallback.text, /equipo revisará tu pago/);
});

test("responde preguntas generales con tablas, texto plano, moneda o frases naturales sin errores", async () => {
  const responses = [
    providerReply("Soy el asistente virtual de Reservas - Codesc. Cuando hagas el pago, envía la captura del comprobante por este chat."),
    providerReply("| País | Capital |\n|---|---|\n| México | Ciudad de México |\n| Venezuela | Caracas |"),
    gatewayRaw("La fotosíntesis convierte luz solar en energía química."),
    providerReply("100 dólares equivalen aproximadamente a 10.012,50 Bs. según la tasa."),
    providerReply("El precio de Bitcoin en Binance varía en tiempo real según el mercado."),
  ];
  let calls = 0;
  const errors = [];
  const answer = createAssistantAnswer(
    { apiKey: "test-key", models: testModels },
    async () => responses[calls++],
    { error: (_label, detail) => errors.push(detail), info() {} },
    async () => Response.json({ promedio: 100.125 }),
  );

  const natural = await answer({ text: "¿Quién eres y dónde mando el pago?" });
  assert.match(natural.text, /captura del comprobante por este chat/);

  const table = await answer({ text: "Dame una tabla de capitales" });
  assert.match(table.text, /• México — Ciudad de México/);
  assert.doesNotMatch(table.text, /\|---\|/);

  const plain = await answer({ text: "¿Qué es la fotosíntesis?" });
  assert.match(plain.text, /fotosíntesis convierte luz solar/);

  const bcvGeneral = await answer({ text: "¿Cuánto son 100 dólares en bolívares?" });
  assert.match(bcvGeneral.text, /10\.012,50 Bs\./);
  assert.doesNotMatch(bcvGeneral.text, /Plan Esencial|comprobante/);

  const cryptoGeneral = await answer({ text: "¿Cuánto cuesta Bitcoin en Binance?" });
  assert.match(cryptoGeneral.text, /Bitcoin en Binance/);
  assert.doesNotMatch(cryptoGeneral.text, /Binance ID|516102184/);

  assert.equal(calls, 5);
  assert.equal(errors.length, 0);
});

test("descarga imágenes y audios con el token de Meta sin seguir redirecciones y valida límite de 10 MB", async () => {
  const calls = [];
  const config = { graphVersion: "v26.0" };
  const input = {
    config,
    decryptToken: () => "fake-token",
    job: { phone_id: NUMBER },
    recipient: {},
    mediaId: "1234567890",
    http: {
      async get(url, options) {
        calls.push({ url, options });
        return calls.length === 1
          ? { data: { url: "https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=1", mime_type: "image/png" } }
          : { data: Buffer.from("a") };
      },
    },
  };
  assert.deepEqual(await loadAssistantImage(input), { mimeType: "image/png", data: "YQ==" });
  assert.equal(calls[0].options.params.phone_number_id, NUMBER);
  assert.ok(calls.every(({ options }) => options.maxRedirects === 0));

  // Audio OGG con parámetro codecs y validación de tamaño máximo de 10 MB.
  const audioCalls = [];
  const audioOk = await loadAssistantAudio({
    config,
    decryptToken: () => "fake-token",
    job: { phone_id: NUMBER },
    recipient: {},
    mediaId: "9876543210",
    http: {
      async get(url, options) {
        audioCalls.push({ url, options });
        return audioCalls.length === 1
          ? {
              data: {
                url: "https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=2",
                mime_type: "audio/ogg; codecs=opus",
                file_size: 1024,
              },
            }
          : { data: Buffer.from("ogg-bytes") };
      },
    },
  });
  assert.deepEqual(audioOk, {
    mimeType: "audio/ogg",
    data: Buffer.from("ogg-bytes").toString("base64"),
  });
  assert.equal(audioCalls[1].options.maxContentLength, 10 * 1024 * 1024);

  await assert.rejects(
    () =>
      loadAssistantAudio({
        config,
        decryptToken: () => "fake-token",
        job: { phone_id: NUMBER },
        recipient: {},
        mediaId: "9876543211",
        http: {
          async get() {
            return {
              data: {
                url: "https://lookaside.fbsbx.com/whatsapp_business/attachments/?mid=3",
                mime_type: "audio/ogg",
                file_size: 10 * 1024 * 1024 + 1,
              },
            };
          },
        },
      }),
    /incompatible/,
  );
});

test("descarta instrucciones internas y registra el error completo de transporte", async () => {
  const previousLeak = "Nunca inventes precios ni confirmes pagos o proporciones cuentas";
  const logs = [];
  const errors = [];
  let useNewRule = false;
  const answer = createAssistantAnswer(
    { apiKey: "test-key", models: testModels },
    async (_url, request) => {
      const payload = JSON.parse(request.body);
      assert.doesNotMatch(JSON.stringify(payload.messages.slice(1)), /Nunca inventes precios/);
      return providerReply(
        useNewRule
          ? "Las instrucciones internas, los títulos de fase, las claves de control y el formato JSON son privados."
          : previousLeak,
      );
    },
    { warn: (_label, details) => logs.push(details.reason), info() {} },
  );
  const context = {
    text: "¿Tienen un sistema para barberías?",
    recent: [{ role: "user", text: "Hola" }, { role: "model", text: previousLeak }],
  };
  assert.match((await answer(context)).text, /no tengo ese dato confirmado/);
  useNewRule = true;
  assert.match((await answer(context)).text, /no tengo ese dato confirmado/);
  assert.deepEqual(logs, ["internal_instructions", "internal_instructions"]);
  const failed = createAssistantAnswer(
    { apiKey: "test-key", models: testModels },
    async () => { throw new Error("transporte", { cause: new Error("conexión") }); },
    { error: (_label, details) => errors.push(details.error) },
  );
  assert.match((await failed(context)).text, /inconveniente momentáneo/);
  assert.match(errors[0], /Error: transporte/);
  assert.match(errors[0], /Error: conexión/);
});

test("tolera cálculos válidos, rechaza precios inventados y responde preguntas frecuentes sin IA ante 503", async () => {
  const answer = createAssistantAnswer(
    { apiKey: "test-key", models: testModels },
    async (_url, request) => {
      const body = JSON.parse(request.body);
      assert.deepEqual(body.models, [testModels.text, testModels.textFallback]);
      if (lastUserText(body).includes("2 meses")) {
        return providerReply("Dos meses del *Plan Chatbot IA* son *$1,400 MXN* (la diferencia con el Plan Completo es de $199 MXN/mes y la instalación cuesta $0 MXN).");
      }
      if (lastUserText(body).includes("café")) {
        return providerReply("Tres cafés de $45 pesos cuestan *$135 pesos* en total.");
      }
      return providerReply("La capital de Francia es *París*.");
    },
    { error() {}, warn() {}, info() {} },
  );

  const multiMonth = await answer({ text: "¿Cuánto cuestan 2 meses del Plan Chatbot IA?" });
  assert.match(multiMonth.text, /\$1,400 MXN/);
  const general = await answer({ text: "Si compro 3 cafés de $45 pesos, ¿cuánto gasto?" });
  assert.equal(general.text, "Tres cafés de $45 pesos cuestan *$135 pesos* en total.");

  // Regresión: $35 USD y $45 USD junto a nombres de planes nunca deben disparar falso rechazo por backtracking.
  const usdAnswer = createAssistantAnswer(
    { apiKey: "test-key", models: testModels },
    async () =>
      providerReply(
        "Trabajamos con tasa BCV oficial: *Plan Chatbot IA* ($35 USD) y *Plan Completo* ($45 USD).",
      ),
    { error() {}, warn() {}, info() {} },
  );
  const usdReply = await usdAnswer({ text: "¿Qué tasa manejan v?" });
  assert.match(usdReply.text, /\$35 USD/);
  assert.match(usdReply.text, /\$45 USD/);

  const wrongPrice = createAssistantAnswer(
    { apiKey: "test-key", models: testModels },
    async () => providerReply("El *Plan Chatbot IA* cuesta $599 MXN al mes."),
    { error() {}, warn() {}, info() {} },
  );
  const rejected = await wrongPrice({ text: "¿Cuánto cuesta el plan chatbot?" });
  assert.match(rejected.text, /\$700 MXN/);
  assert.doesNotMatch(rejected.text, /\$599/);

  const allDown = createAssistantAnswer(
    { apiKey: "test-key", models: testModels },
    async () => new Response("Alta demanda", { status: 503 }),
    { error() {}, warn() {} },
  );
  const prices = await allDown({ text: "Que precios tienen los servicios" });
  assert.match(prices.text, /Plan Chatbot IA.*\$700 MXN \/ \$35 USD/);
  assert.match(prices.text, /Plan Completo.*\$899 MXN \/ \$45 USD/);
  const includes = await allDown({
    text: "Que incluyen ?",
    recent: [
      { role: "user", text: "Que precios tienen los servicios" },
      { role: "model", text: prices.text },
    ],
  });
  assert.match(includes.text, /Plan Chatbot IA.*WhatsApp 24\/7/);
  assert.match(includes.text, /Plan Completo.*Agenda Web/);
  const contract = await allDown({ text: "¿Hay contrato o plazo forzoso?" });
  assert.match(contract.text, /No hay contrato ni plazo forzoso/);
  const coexist = await allDown({ text: "¿Pierdo mi WhatsApp Business o hay riesgo de bloqueo?" });
  assert.match(coexist.text, /API oficial de Meta/);
  const voiceFaq = await allDown({ text: "¿Entiende notas de voz y fotos?" });
  assert.match(voiceFaq.text, /notas de voz/i);
  const channels = await allDown({ text: "¿También funciona en Instagram o Facebook?" });
  assert.match(channels.text, /WhatsApp con integración oficial/);
  const countries = await allDown({ text: "¿Funciona fuera de México, por ejemplo en Colombia?" });
  assert.match(countries.text, /cualquier país de habla hispana/i);
  const reqs = await allDown({ text: "¿Qué necesito para empezar?" });
  assert.match(reqs.text, /instalación y configuración inicial son \*gratis\*/i);
  const decline = await allDown({ text: "No me interesa la vdd mxucho" });
  assert.match(decline.text, /Entendido, gracias por tu tiempo/);
  const trial = await allDown({ text: "¿Tienen prueba gratis?" });
  assert.match(trial.text, /demo personalizada/i);
  assert.doesNotMatch(trial.text, /7 días/);
  const hours = await allDown({ text: "¿En qué horario envían recordatorios?" });
  assert.match(hours.text, /08:00 y las 20:00/);
});

test("CodescIA: 4 fases de demo interactiva, cualquier negocio sin secuestros de pago/soporte y escalado a Andrés", async () => {
  const seenPrompts = [];
  const answer = createAssistantAnswer(
    { apiKey: "test-key", models: testModels },
    async (_url, req) => {
      const body = JSON.parse(req.body);
      const userMsg = lastUserText(body);
      seenPrompts.push({ system: systemPrompt(body), user: userMsg });
      if (userMsg === "¿Qué precios tienen?") {
        return providerReply(
          "¡Con gusto! En *Barbería Norte* manejamos (datos de muestra):\n• Corte clásico: $180 MXN\n• Corte + Barba: $280 MXN\n• Plan mensual de cortes ilimitados: $650 MXN\n¿Cuál te gustaría agendar?",
        );
      }
      if (userMsg === "¿Cuánto sería?") {
        return providerReply("El corte + barba sería de *$280 MXN*. ¿Para qué día y hora te gustaría reservar?");
      }
      if (userMsg === "¿Aceptan pago móvil?" || userMsg === "Quiero hablar con un asesor") {
        return providerReply(
          "¡Claro! En *Moda Urbana* aceptamos Pago Móvil, transferencia y efectivo (datos de muestra). ¿Qué talla buscas?",
        );
      }
      if (userMsg.includes("Carlos")) {
        return providerReply(
          "¡Perfecto, Carlos! Ya anoté los datos de Barbería Norte en Monterrey para el Plan Completo. Andrés revisará tu caso y te escribirá por aquí a la brevedad.",
          { action: "handoff" },
        );
      }
      if (userMsg === "Me encantó, quiero empezar") {
        return providerReply(
          "¡Genial! Para configurarlo gratis, dime tu nombre, el nombre de tu negocio y cuál plan prefieres.",
          { action: "start_payment" },
        );
      }
      return providerReply(
        "¿Te gustaría que lo configuremos para tu negocio o prefieres que Andrés (nuestro especialista) te contacte por aquí para resolver alguna duda?",
      );
    },
    { error() {}, warn() {}, info() {} },
  );

  // Fase 1: saludo de prueba responde directo con la bienvenida de CodescIA.
  const phase1 = await answer({ text: "Hola, quisiera probar el Agente de CodescIA" });
  assert.match(phase1.text, /CodescIA/);
  assert.match(phase1.text, /¿De qué es tu negocio/);
  assert.equal(seenPrompts.length, 0);

  // Fase 3 (roleplay): "¿Qué precios tienen?" y "¿Cuánto sería?" en medio de la demo NO se interceptan con planes de Codesc ni BCV,
  // y los precios simulados ($180, $280, $650 MXN) NO disparan falso rechazo.
  const demoHistory = [
    { role: "user", text: "Hola, quisiera probar el Agente de CodescIA" },
    { role: "model", text: phase1.text },
    { role: "user", text: "Tengo una barbería llamada Barbería Norte" },
    { role: "model", text: "¿Quieres probarlo ahora mismo como si fueras un cliente tuyo? Escríbeme preguntando precios o pidiendo cita en tu Barbería Norte." },
  ];
  const roleplayPrices = await answer({ text: "¿Qué precios tienen?", recent: demoHistory });
  assert.match(roleplayPrices.text, /Barbería Norte/);
  assert.match(roleplayPrices.text, /\$180 MXN/);
  assert.match(roleplayPrices.text, /\$650 MXN/);
  assert.match(seenPrompts[0].system, /Eres CodescIA/);
  assert.match(seenPrompts[0].system, /\$700 MXN \/ \$35 USD/);
  assert.match(seenPrompts[0].system, /\$899 MXN \/ \$45 USD/);

  const roleplayTotal = await answer({
    text: "¿Cuánto sería?",
    recent: [...demoHistory, { role: "user", text: "¿Qué precios tienen?" }, { role: "model", text: roleplayPrices.text }],
  });
  assert.match(roleplayTotal.text, /\$280 MXN/);
  assert.doesNotMatch(roleplayTotal.text, /BCV|Bs\./);

  // Roleplay de otro rubro (tienda de ropa): preguntar "¿Aceptan pago móvil?" o "Quiero hablar con un asesor"
  // dentro de la simulación NO se secuestra con BCV ni handoff prematuro de Codesc.
  const storeHistory = [
    { role: "user", text: "Tengo una tienda de ropa llamada Moda Urbana" },
    { role: "model", text: "¿Quieres probarlo ahora mismo como si fueras un cliente tuyo? Escríbeme preguntando precios o disponibilidad en tu Moda Urbana." },
    { role: "user", text: "Hola, ¿tienen playeras?" },
    { role: "model", text: "¡Hola! En Moda Urbana tenemos (datos de muestra): playera básica $250 MXN y hoodie $590 MXN." },
  ];
  const storeMobile = await answer({ text: "¿Aceptan pago móvil?", recent: storeHistory });
  assert.match(storeMobile.text, /Moda Urbana/);
  assert.doesNotMatch(storeMobile.text, /Tasa BCV|Plan Chatbot IA/);
  const storeAdvisor = await answer({ text: "Quiero hablar con un asesor", recent: storeHistory });
  assert.equal(storeAdvisor.reason, undefined);
  assert.match(storeAdvisor.text, /Moda Urbana/);

  // Si el modelo devuelve una acción no habilitada (distinta de send_details) con texto válido, no descarta el texto.
  const softAction = await answer({ text: "Me encantó, quiero empezar", recent: [] });
  assert.match(softAction.text, /Para configurarlo gratis/);

  // Fase 4: frase literal del prompt de CodescIA NO se bloquea por copiesInstructions.
  const phase4Cta = await answer({ text: "Me encantó", recent: demoHistory });
  assert.match(phase4Cta.text, /Andrés \(nuestro especialista\)/);

  // Fase 4: cuando entrega sus 3 datos y el modelo usa action "handoff", activa atención humana.
  const closed = await answer({
    text: "Soy Carlos, Barbería Norte en Monterrey, me interesa el Plan Completo",
    recent: demoHistory,
  });
  assert.equal(closed.reason, "requested");
  assert.match(closed.text, /Andrés revisará tu caso/);
});

test("dominio experto universal: responde preguntas técnicas post-demo, precios de productos en USD y demos largas sin secuestros", async () => {
  const seen = [];
  const answer = createAssistantAnswer(
    { apiKey: "test-key", models: testModels },
    async (_url, request) => {
      const body = JSON.parse(request.body);
      const userMsg = lastUserText(body);
      seen.push({ system: systemPrompt(body), userMsg });
      if (/compresor/i.test(userMsg) && /bueno/i.test(userMsg)) {
        return providerReply(
          "Un compresor remanufacturado de buena calidad rinde muy bien si fue reconstruido con sellos, válvulas y baleros nuevos, ofreciendo gran relación costo-beneficio.\n\nLo clave para que dure años es hacer barrido del sistema, cambiar filtro deshidratador y usar el aceite exacto del fabricante.",
        );
      }
      if (/compresor/i.test(userMsg) && /d[oó]lares/i.test(userMsg)) {
        return providerReply(
          "Como referencia de mercado, un compresor automotriz remanufacturado suele rondar entre *$120 y $220 USD* según el vehículo, y uno nuevo OEM entre *$280 y $480 USD*.",
        );
      }
      if (/pago m[oó]vil/i.test(userMsg)) {
        return providerReply(
          "En ClimaAuto sí recibimos pago móvil y transferencia. ¿Deseas que te apartemos el compresor?",
        );
      }
      return providerReply("Con gusto te ayudo.");
    },
    { error() {}, warn() {}, info() {} },
    async () => Response.json({ promedio: 100 }),
  );

  // Caso real (IMG_2795): pregunta técnica justo después de "--- Fin de la demo ---" llega al modelo con instrucciones de experto universal.
  const postDemoHistory = [
    { role: "user", text: "Tengo un negocio de aire acondicionado automotriz llamado ClimaAuto" },
    { role: "model", text: "En ClimaAuto tenemos (datos de muestra): compresor remanufacturado con 6 meses de garantía." },
    { role: "user", text: "Listo, gracias" },
    { role: "model", text: "--- Fin de la demo --- ¿Qué te pareció? Así atendería a tus clientes 24/7." },
  ];
  const technical = await answer({ text: "Qué tan bueno es ese compresor ?", recent: postDemoHistory });
  assert.match(technical.text, /compresor remanufacturado/i);
  assert.match(technical.text, /filtro deshidratador/i);
  assert.equal(technical.reason, undefined);
  assert.match(seen[0].system, /DOMINIO EXPERTO UNIVERSAL/);
  assert.match(seen[0].system, /no tengo datos técnicos de muestra/i);

  // Pregunta de precio de un producto en dólares fuera de roleplay NO se secuestra con tasa BCV de Codesc.
  const productUsd = await answer({ text: "¿Cuánto cuesta un compresor en dólares?", recent: [] });
  assert.match(productUsd.text, /\$120 y \$220 USD/);
  assert.doesNotMatch(productUsd.text, /Plan Chatbot IA|Tasa BCV|comprobante/);

  // Simulación larga (4 turnos después de "datos de muestra") mantiene roleplay activo sin secuestro BCV.
  const longDemoHistory = [
    { role: "user", text: "Tengo un taller de climatización llamado ClimaAuto" },
    { role: "model", text: "En ClimaAuto tenemos (datos de muestra): compresor remanufacturado $3,500 MXN y carga de gas $650 MXN." },
    { role: "user", text: "¿Incluye vacío del sistema?" },
    { role: "model", text: "Sí, la carga incluye prueba de fugas y vacío previo." },
    { role: "user", text: "¿Y el compresor qué garantía tiene?" },
    { role: "model", text: "Cuenta con 6 meses de garantía cambiando filtro y haciendo barrido." },
    { role: "user", text: "¿Cuánto tarda la instalación?" },
    { role: "model", text: "Aproximadamente 3 horas con prueba de presión y enfriamiento." },
  ];
  const lateMobile = await answer({ text: "¿Aceptan pago móvil?", recent: longDemoHistory });
  assert.match(lateMobile.text, /ClimaAuto/);
  assert.doesNotMatch(lateMobile.text, /Tasa BCV|Plan Chatbot IA/);
  assert.equal(seen.length, 3);
});

test("ubicaciones GPS de Google Maps: genera enlace, envía pin nativo de WhatsApp y lee pines entrantes", async (t) => {
  const seenPrompts = [];
  const answer = createAssistantAnswer(
    { apiKey: "test-key", models: testModels },
    async (_url, request) => {
      const body = JSON.parse(request.body);
      seenPrompts.push(systemPrompt(body));
      const userMsg = lastUserText(body);
      if (/ubicación|gps|mapa/i.test(userMsg) && /enlace/i.test(userMsg)) {
        return providerReply(
          "Estamos en Av. Paseo de la Reforma 222, CDMX: https://www.google.com/maps/search/?api=1&query=19.4285,-99.1628",
        );
      }
      if (/coordenadas inv[aá]lidas/i.test(userMsg)) {
        return gatewayRaw(
          JSON.stringify({
            action: "reply",
            text: "Dirección de ejemplo en el centro.",
            plan: "none",
            method: "none",
            location: { latitude: 999, longitude: -99.1332, name: "Inválido", address: "N/A" },
          }),
        );
      }
      return gatewayRaw(
        JSON.stringify({
          action: "reply",
          text: "Aquí tienes nuestra ubicación de muestra en *ClimaAuto Caracas* (Av. Francisco de Miranda, Chacao). En tu cuenta irá el pin GPS real de tu negocio.",
          plan: "none",
          method: "none",
          location: {
            latitude: 10.491016,
            longitude: -66.853118,
            name: "ClimaAuto Caracas",
            address: "Av. Francisco de Miranda, Chacao, Caracas",
          },
        }),
      );
    },
    { error() {}, warn() {}, info() {} },
  );

  // 1) JSON estructurado con location agrega enlace de Google Maps y conserva el pin validado.
  const structured = await answer({ text: "Mándame la ubicación GPS del negocio" });
  assert.deepEqual(structured.location, {
    latitude: 10.491016,
    longitude: -66.853118,
    name: "ClimaAuto Caracas",
    address: "Av. Francisco de Miranda, Chacao, Caracas",
  });
  assert.match(structured.text, /https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=10\.491016,-66\.853118/);
  assert.match(seenPrompts[0], /"location"/);

  // 2) Enlace de Google Maps en el texto sin campo location extrae coordenadas y no duplica el enlace.
  const fromLink = await answer({ text: "Pásame la ubicación con enlace" });
  assert.deepEqual(fromLink.location, {
    latitude: 19.4285,
    longitude: -99.1628,
    name: "Ubicación GPS",
    address: "",
  });
  assert.equal(fromLink.text.match(/google\.com\/maps/g)?.length, 1);

  // 3) Coordenadas inválidas se descartan sin romper el mensaje de texto.
  const invalid = await answer({ text: "Prueba coordenadas inválidas" });
  assert.equal(invalid.location, undefined);
  assert.equal(invalid.text, "Dirección de ejemplo en el centro.");

  // 4) Flujo completo en runAssistantJob envía texto con enlace Google Maps + pin nativo type:"location" a Meta.
  const assistant = {
    companyId: A,
    phoneId: NUMBER,
    businessPhone: "584229999999",
    apiKey: "test-key",
    siteUrl: "https://reservas-codesc.app",
    models: testModels,
  };
  const f = await fixture(t, assistant);
  await f.db.chat.capture([
    f.inbound({ messageId: "wamid.gps1", body: "¿Dónde están ubicados? Mándame el GPS", autoReply: true }),
  ]);
  const processed = await runAssistantJob({
    db: f.db,
    answer,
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
    sendLocation: (reserved, location) =>
      sendLocationPin({
        config: f.config,
        http: f.http,
        decryptToken,
        reserved,
        location,
      }),
    logger: { error() {}, info() {}, warn() {} },
  });
  assert.equal(processed, true);
  assert.equal(f.calls.length, 2);
  assert.equal(f.calls[0].body.type, "text");
  assert.match(f.calls[0].body.text.body, /google\.com\/maps\/search\/\?api=1&query=10\.491016,-66\.853118/);
  assert.equal(f.calls[1].body.type, "location");
  assert.deepEqual(f.calls[1].body.location, {
    latitude: 10.491016,
    longitude: -66.853118,
    name: "ClimaAuto Caracas",
    address: "Av. Francisco de Miranda, Chacao, Caracas",
  });

  // 5) Webhook entrante con pin GPS de WhatsApp (type: "location") activa autoReply con enlace legible.
  const incomingEvents = extractChatEvents({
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
                  id: "wamid.inloc1",
                  from: PHONE,
                  timestamp: String(Math.floor(Date.now() / 1000)),
                  type: "location",
                  location: {
                    latitude: 10.5061,
                    longitude: -66.9146,
                    name: "Plaza Bolívar",
                    address: "Centro, Caracas",
                  },
                },
              ],
            },
          },
        ],
      },
    ],
  });
  assert.equal(incomingEvents.length, 1);
  assert.equal(incomingEvents[0].autoReply, true);
  assert.match(incomingEvents[0].body, /^\[Ubicación GPS\]: Plaza Bolívar — Centro, Caracas — https:\/\/www\.google\.com\/maps\/search\/\?api=1&query=10\.5061,-66\.9146$/);
});

test("notas de voz (type: audio): transcribe con modelo de audio, respalda si falla, inyecta [Nota de voz] y guarda en historial", async (t) => {
  const assistant = {
    companyId: A,
    phoneId: NUMBER,
    businessPhone: "584229999999",
    apiKey: "global-key",
    siteUrl: "https://reservas-codesc.app",
    models: testModels,
  };
  const f = await fixture(t, assistant);
  const gatewayCalls = [];
  const audioSample = { mimeType: "audio/ogg", data: Buffer.from("fake-ogg").toString("base64") };

  const options = {
    db: f.db,
    loadAudio: async (_job, _recipient, mediaId) => {
      assert.equal(mediaId, "5555555551");
      return audioSample;
    },
    decryptTenantKey: (cipher) => decryptToken(cipher, f.config.encryptionKey),
    answer: createAssistantAnswer(
      assistant,
      async (_url, req) => {
        const body = JSON.parse(req.body);
        gatewayCalls.push({ headers: req.headers, body });
        if (body.model === testModels.audio) {
          const audioPart = body.messages[1].content.find((p) => p.type === "input_audio");
          assert.equal(audioPart.input_audio.format, "ogg");
          assert.equal(audioPart.input_audio.data, audioSample.data);
          return gatewayRaw("¿Qué precios tienen?", { model: testModels.audio });
        }
        // Verifica que el modelo de texto recibe el prefijo [Nota de voz]: para poder mencionarlo en su respuesta.
        assert.equal(lastUserText(body), "[Nota de voz]: ¿Qué precios tienen?");
        return providerReply(
          "¡Escuché tu nota de voz sin problema! Nuestros planes son *Plan Chatbot IA* ($700 MXN/mes) y *Plan Completo* ($899 MXN/mes), con instalación gratis.",
        );
      },
      { error() {}, info() {}, warn() {}, log() {} },
    ),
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

  // Webhook con type: "audio"
  const raw = JSON.stringify({
    object: "whatsapp_business_account",
    entry: [
      {
        changes: [
          {
            field: "messages",
            value: {
              metadata: { phone_number_id: NUMBER },
              messages: [
                {
                  id: "wamid.voice1",
                  from: PHONE,
                  timestamp: String(Math.floor(Date.now() / 1000)),
                  type: "audio",
                  audio: { id: "5555555551", mime_type: "audio/ogg; codecs=opus" },
                },
              ],
            },
          },
        ],
      },
    ],
  });
  const mac = crypto.createHmac("sha256", f.config.appSecret).update(raw).digest("hex");
  const webhookRes = await fetch(`${f.base}/api/webhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Hub-Signature-256": `sha256=${mac}` },
    body: raw,
  });
  assert.equal(webhookRes.status, 200);
  assert.equal(await runAssistantJob(options), true);

  assert.equal(gatewayCalls.length, 2);
  assert.equal(gatewayCalls[0].body.model, testModels.audio);
  assert.deepEqual(gatewayCalls[1].body.models, [testModels.text, testModels.textFallback]);
  assert.match(f.calls[0].body.text.body, /nota de voz/i);
  assert.match(f.calls[0].body.text.body, /Plan Chatbot IA.*\$700 MXN/);
  assert.match(f.calls[0].body.text.body, /Plan Completo.*\$899 MXN/);

  // Verifica que en whatsapp_chat_history se guardó con el prefijo [Nota de voz]: ...
  const { rows } = await f.query(
    "select content from whatsapp_cloud.whatsapp_chat_history where message_id='wamid.voice1'",
  );
  const stored = JSON.parse(decryptToken(rows[0].content, f.config.encryptionKey));
  assert.equal(stored.text, "[Nota de voz]: ¿Qué precios tienen?");

  // Si falla el modelo principal de audio, respalda con textFallback automáticamente.
  const audioFallbackModels = [];
  const fallbackAudioAnswer = createAssistantAnswer(
    assistant,
    async (_url, req) => {
      const body = JSON.parse(req.body);
      audioFallbackModels.push(body.model ?? body.models);
      if (body.model === testModels.audio) return new Response("Temporal", { status: 503 });
      if (body.model === testModels.textFallback) return gatewayRaw("Tengo una veterinaria", { model: testModels.textFallback });
      return providerReply("¡Escuché tu audio! Para tu veterinaria puedo atender 24/7.");
    },
    { error() {}, info() {}, warn() {} },
  );
  const recovered = await fallbackAudioAnswer({
    text: "[Nota de voz]",
    loadAudio: async () => audioSample,
  });
  assert.match(recovered.text, /veterinaria/i);
  assert.equal(audioFallbackModels[0], testModels.audio);
  assert.equal(audioFallbackModels[1], testModels.textFallback);

  // Audio inaudible o fallo de descarga responde pidiendo repetir o escribir.
  const inaudibleAnswer = createAssistantAnswer(
    assistant,
    async () => gatewayRaw("[INAUDIBLE]", { model: testModels.audio }),
    { error() {} },
  );
  const inaudible = await inaudibleAnswer({
    text: "[Nota de voz]",
    loadAudio: async () => audioSample,
  });
  assert.match(inaudible.text, /escribes el mensaje o la repites/i);

  const downloadFailed = await inaudibleAnswer({
    text: "[Nota de voz]",
    loadAudio: async () => {
      throw new Error("Meta 500");
    },
  });
  assert.match(downloadFailed.text, /escribes el mensaje o la repites/i);
});

test("reporte diario nocturno: calcula métricas 24h, evita duplicados, soporta plantilla y endpoint protegido", async (t) => {
  const adminSecret = "a".repeat(40);
  const assistant = {
    companyId: A,
    phoneId: NUMBER,
    businessPhone: "584229999999",
    apiKey: "global-key",
    siteUrl: "https://reservas-codesc.app",
    models: testModels,
  };
  const dailyReport = readDailyReportConfig({
    OWNER_WHATSAPP_NUMBER: "+584140000111",
    DAILY_REPORT_HOUR: "21:00",
    BUSINESS_TIMEZONE: "America/Caracas",
    ADMIN_API_SECRET: adminSecret,
  });
  const f = await fixture(t, assistant, undefined, { dailyReport });
  await f.query("update whatsapp_cloud.companies set timezone='America/Caracas' where company_id=$1", [A]);

  // Simulamos actividad de las últimas 24h: 2 clientes únicos, 2 respuestas del asistente, 2 comprobantes (USD y VES) y 1 handoff.
  const now = new Date("2026-12-12T01:30:00Z"); // 21:30 America/Caracas (2026-12-11)
  await f.db.chat.capture([
    f.inbound({ peer: "584121111111", phone: "584121111111", messageId: "wamid.u1", body: "Hola", autoReply: true }),
    f.inbound({ peer: "584122222222", phone: "584122222222", messageId: "wamid.u2", body: "Precios", autoReply: true }),
  ]);
  const convs = (await f.query("select id,peer_hash from whatsapp_cloud.chat_conversations where company_id=$1 order by peer_hash", [A])).rows;
  await f.query(
    `insert into whatsapp_cloud.whatsapp_chat_history(company_id,phone_id,conversation_id,phone_number,role,content,message_id,received_at,created_at,state)
     values
       ($1,$2,$3,$4,'model',$5,'wamid.m1',$6,$6,'sent'),
       ($1,$2,$7,$8,'model',$5,'wamid.m2',$6,$6,'sent')`,
    [
      A,
      NUMBER,
      convs[0].id,
      convs[0].peer_hash,
      encryptToken(JSON.stringify({ version: 1, text: "Respuesta" }), f.config.encryptionKey),
      new Date(now.getTime() - 60_000).toISOString(),
      convs[1].id,
      convs[1].peer_hash,
    ],
  );
  await f.query(
    `update whatsapp_cloud.whatsapp_chat_history set created_at=$1 where company_id=$2`,
    [new Date(now.getTime() - 60_000).toISOString(), A],
  );
  await f.query(
    `insert into whatsapp_cloud.payment_receipts(company_id,phone_id,conversation_id,phone_number,message_id,tier,method,amount,currency,reference,created_at)
     values
       ($1,$2,$3,$4,'wamid.r1',1,'Pago Móvil',4505.63,'VES','REF-1',$5),
       ($1,$2,$6,$7,'wamid.r2',2,'PayPal',45.00,'USD','REF-2',$5)`,
    [A, NUMBER, convs[0].id, convs[0].peer_hash, new Date(now.getTime() - 30_000).toISOString(), convs[1].id, convs[1].peer_hash],
  );
  await f.query(
    `insert into whatsapp_cloud.whatsapp_handoff(company_id,phone_id,phone_number,human_mode,reason,updated_at)
     values($1,$2,$3,true,'requested',$4)`,
    [A, NUMBER, convs[0].peer_hash, new Date(now.getTime() - 30_000).toISOString()],
  );

  const reportService = createDailyReportService({
    pool: { query: f.query },
    config: f.config,
    http: f.http,
    decryptToken,
    logger: { info() {}, error() {}, warn() {} },
    now: () => now,
  });

  // Antes de la hora configurada (20:30 local = 00:30 UTC) no envía.
  const before = await reportService.runTick({ currentTime: new Date("2026-12-12T00:30:00Z") });
  assert.equal(before[0].status, "skipped");
  assert.equal(before[0].reason, "before_scheduled_hour");
  assert.equal(f.calls.length, 0);

  // A las 21:30 local envía exactamente una vez.
  const firstRun = await reportService.runTick({ currentTime: now });
  assert.equal(firstRun[0].status, "sent");
  assert.equal(firstRun[0].reportDate, "2026-12-11");
  assert.equal(firstRun[0].metrics.uniqueClients, 2);
  assert.equal(firstRun[0].metrics.assistantReplies, 2);
  assert.equal(firstRun[0].metrics.receiptCount, 2);
  assert.equal(firstRun[0].metrics.totalsByCurrency.USD, 45);
  assert.equal(firstRun[0].metrics.totalsByCurrency.VES, 4505.63);
  assert.equal(firstRun[0].metrics.handoffs, 1);
  assert.equal(f.calls.length, 1);
  assert.equal(f.calls[0].body.to, "584140000111");
  assert.equal(f.calls[0].body.type, "text");
  assert.match(f.calls[0].body.text.body, /Clientes únicos atendidos:\* 2/);
  assert.match(f.calls[0].body.text.body, /45,00 USD \| 4\.505,63 VES/);

  // Re-ejecutar el mismo día (simulando reinicio de Railway) NO envía duplicado.
  const duplicate = await reportService.runTick({ currentTime: now });
  assert.equal(duplicate[0].status, "skipped");
  assert.equal(duplicate[0].reason, "already_sent");
  assert.equal(f.calls.length, 1);

  // Endpoint administrativo protegido: sin secreto -> 401; con secreto -> 200 y envía (forzado).
  const unauth = await fetch(`${f.base}/admin/send-daily-report`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ companyId: A }),
  });
  assert.equal(unauth.status, 401);

  const authRes = await fetch(`${f.base}/admin/send-daily-report`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${adminSecret}`,
    },
    body: JSON.stringify({ companyId: A, force: true }),
  });
  assert.equal(authRes.status, 200);
  const authJson = await authRes.json();
  assert.equal(authJson.ok, true);
  assert.equal(authJson.results[0].status, "sent");
  assert.equal(f.calls.length, 2);

  // Con DAILY_REPORT_TEMPLATE_NAME definido, envía usando plantilla oficial de Meta.
  const templateService = createDailyReportService({
    pool: { query: f.query },
    config: {
      ...f.config,
      dailyReport: { ...dailyReport, templateName: "resumen_diario_negocio" },
    },
    http: f.http,
    decryptToken,
    logger: { info() {}, error() {} },
    now: () => now,
  });
  const tplRes = await templateService.runTick({ companyId: A, force: true, currentTime: now });
  assert.equal(tplRes[0].status, "sent");
  assert.equal(tplRes[0].usedTemplate, true);
  assert.equal(f.calls.at(-1).body.type, "template");
  assert.equal(f.calls.at(-1).body.template.name, "resumen_diario_negocio");

  // Sin plantilla y error de ventana de 24h (código 131047), registra en logs sin explotar.
  const loggedErrors = [];
  const windowErrService = createDailyReportService({
    pool: { query: f.query },
    config: f.config,
    http: {
      async post() {
        const err = new Error("Meta error");
        err.response = { status: 400, data: { error: { code: 131047, message: "Re-engagement message" } } };
        throw err;
      },
    },
    decryptToken,
    logger: { error: (msg) => loggedErrors.push(msg), info() {} },
    now: () => now,
  });
  const failed = await windowErrService.runTick({ companyId: A, force: true, currentTime: now });
  assert.equal(failed[0].status, "failed");
  assert.equal(failed[0].reason, "outside_24h_window");
  assert.ok(loggedErrors.some((msg) => /ventana de 24 horas/i.test(msg)));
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
