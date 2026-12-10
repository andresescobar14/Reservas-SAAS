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
  loadAssistantImage,
} = require("../reservation-assistant");
const A = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  B = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const OWNER = "11111111-1111-4111-8111-111111111111",
  OTHER = "22222222-2222-4222-8222-222222222222";
const PHONE = "584121111111",
  NUMBER = "1357561000784853",
  SECOND = "123456789012345";
const defaultModel = "gemini-4-hydrogen";
function providerReply(text, { action = "reply", method = "none", plan = "none" } = {}) {
  return Response.json({
    candidates: [{ content: { parts: [{ text: JSON.stringify({ action, text, method, plan }) }] } }],
  });
}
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
      ...(assistant ? ["reservation-assistant.sql", "assistant-payment-methods.sql", "assistant-binance-prices.sql"] : []),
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
    defaultModel,
  );
  const parsed = readAssistantConfig({
    ...env,
    GEMINI_API_KEY: "test",
    GEMINI_MODEL: " models/gemini-3.5-flash-lite ",
  });
  assert.equal(parsed.model, "gemini-3.5-flash-lite");
  assert.deepEqual(parsed.fallbackModels, [
    "gemini-3.6-flash",
    "gemini-3.8-flash",
    "gemini-3.1-flash-lite",
  ]);
  assert.deepEqual(
    readAssistantConfig({ ...env, GEMINI_API_KEY: "test" }).fallbackModels,
    ["gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-3.8-flash", "gemini-3.1-flash-lite"],
  );
  assert.deepEqual(
    readAssistantConfig({
      ...env,
      GEMINI_API_KEY: "test",
      GEMINI_FALLBACK_MODELS: "gemini-4-neon, gemini-3.8-flash",
    }).fallbackModels,
    ["gemini-4-neon", "gemini-3.8-flash"],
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
      assert.deepEqual(body.generationConfig.responseJsonSchema.required, ["action", "text", "plan", "method"]);
      assert.equal(body.generationConfig.temperature, 0.4);
      assert.equal(body.generationConfig.maxOutputTokens, 1500);
      assert.deepEqual(body.generationConfig.thinkingConfig, { thinkingLevel: "low" });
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
        { role: "model", text: "Mensaje anterior" },
        { role: "user", text: "¿Tienen agenda?" },
      ],
    },
    (body) => body,
  );
  assert.match(result.text, /inconveniente momentáneo/);
  assert.equal(result.reason, undefined);
  assert.deepEqual(logs, [
    {
      label: "[assistant:provider]",
      details: {
        model: config.model,
        status: 429,
        body: '{"error":{"message":"Cuota agotada para [clave oculta]."}}',
      },
    },
  ]);
  assert.equal(calls, 1);
  assert.deepEqual(
    timeout.mock.calls.map(({ arguments: args }) => args),
    [[15_000]],
  );

  const truncated = createAssistantAnswer(
    config,
    async () => Response.json({ candidates: [{ finishReason: "MAX_TOKENS" }] }),
    logger,
  );
  assert.match((await truncated({ text: "¿Cómo funciona?" })).text, /pueden reservar en tu agenda web/);
  assert.equal(logs.at(-1).details.reason, "output_limit");
});

test("una respuesta al saludo se recupera después de un timeout sin cambiar el contexto ni activar cobro", async (t) => {
  const timeout = t.mock.method(AbortSignal, "timeout", () => new AbortController().signal);
  const warnings = [];
  const requests = [];
  const answer = createAssistantAnswer(
    { model: defaultModel },
    async (_url, { body }) => {
      requests.push(body);
      if (requests.length === 1) throw new DOMException("Tiempo agotado", "TimeoutError");
      return providerReply("¡Me alegra! ¿En qué puedo ayudarte?");
    },
    { warn: (_label, details) => warnings.push(details) },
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
  assert.deepEqual(payload.contents.at(-1), { role: "user", parts: [{ text: "Bien" }] });
  assert.deepEqual(payload.generationConfig.responseJsonSchema.properties.action.enum, ["reply"]);
  assert.deepEqual(warnings.map(({ reason }) => reason), ["timeout"]);
  assert.deepEqual(timeout.mock.calls.map(({ arguments: args }) => args), [[15_000], [7_000]]);
});

test("un 503 se reintenta una sola vez y un segundo fallo todavía responde al saludo", async () => {
  const failures = [];
  const warnings = [];
  let calls = 0;
  const answer = createAssistantAnswer(
    { model: defaultModel },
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
  assert.deepEqual(result, { text: "¡Me alegra saberlo! ¿En qué te puedo ayudar?" });
  assert.equal(calls, 2);
  assert.equal(failures[0].status, 503);
  assert.equal(failures[0].body, "No disponible");
  assert.equal(warnings[0].reason, "http_503");
  assert.equal(failures[1].reason, "timeout");
});

test("si el proveedor falla, el asistente usa el plan de la conversación y los datos aprobados", async () => {
  let attempts = 0;
  const answer = createAssistantAnswer(
    { model: defaultModel },
    async () => {
      attempts++;
      return new Response("Cuota agotada", { status: 429 });
    },
    { error() {} },
  );
  const recent = [
    { role: "user", text: "Quiero el Esencial por Binance" },
    { role: "model", text: "Revisa los datos de pago", payment: { plan: "esencial", method: "pago_binance", delivered: true } },
    { role: "user", text: "Y del Plan Pro, ¿me cuentas más?" },
  ];
  const features = await answer({ text: "¿Qué contiene ese plan?", recent });
  assert.match(features.text, /Plan Pro.*899 MXN/);
  assert.match(features.text, /24 horas/);
  assert.doesNotMatch(features.text, /Binance|599|Datos de pago/);
  assert.equal(features.payment, undefined);

  const content = "PayPal.me/destino-autorizado";
  const account = await answer({
    text: "¿Me pasas los datos de PayPal?",
    knowledge: [{ section_key: "pago_paypal", content }],
  });
  assert.equal(account.text, `Datos de pago de Reservas - Codesc\n${content}`);
  assert.equal(account.payment.method, "pago_paypal");
  const missing = await answer({ text: "¿Me pasas los datos de PayPal?" });
  assert.match(missing.text, /quieres que una persona/i);
  assert.doesNotMatch(missing.text, /paypal\.me/i);
  assert.equal(missing.reason, undefined);
  assert.equal(attempts, 3);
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
      const message = body.contents.at(-1).parts.findLast((part) => part.text).text;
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
      return providerReply("Esencial incluye agenda y recordatorios.");
    }, console, async () => Response.json({ promedio: 100.125 })),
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

  const selected = await turn("select-pro", "El plan Pro");
  assert.match(selected, /Ya tienes arriba.*Plan Pro con Agente de IA.*\$899 MXN/);
  assert.match(selected, /\$45 USD = 4\.505,63 Bs\./);
  assert.doesNotMatch(selected, /\$30 USD/);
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
    ["wamid.select-pro", latest.rows[0].meta_message_id],
  );
  assert.equal(saved.rows.length, 2);
  assert.ok(saved.rows.every(({ content, state }) => content.startsWith("v1.") && state === "sent"));
  assert.deepEqual(saved.rows.map(({ role }) => role).sort(), ["model", "user"]);

  const { rows: [binanceRates] } = await f.query(
    "select content from whatsapp_cloud.saas_knowledge_base where section_key='tarifas_binance' and is_active",
  );
  assert.match(binanceRates.content, /\$599 MXN \/ \$30 USDT/);
  assert.match(binanceRates.content, /\$899 MXN \/ \$45 USDT/);
  const beforeBinance = request.length;
  const binance = await turn("binance-details", "Me pasas el binance");
  assert.match(binance, /^Datos de pago de Reservas - Codesc\nBinance ID: 516102184\n/);
  assert.match(binance, /\$899 MXN \/ \$45 USDT/);
  for (const [id, question] of [["usdt-amount", "¿Cuánto es en usdt?"], ["binance-amount", "¿Cuánto es?"]]) {
    const quoted = await turn(id, question);
    assert.match(quoted, /\$899 MXN \/ \$45 USDT/);
    assert.doesNotMatch(quoted, /BCV|\bBs\.|\$30 USDT|no pude consultar/);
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
  const last = request.at(-1).body.contents
    .filter(({ role }) => role === "user").flatMap(({ parts }) => parts.map(({ text }) => text));
  assert.deepEqual(last, [...Array.from({ length: 10 }, (_, i) => "Contexto " + (i + 2)), "Consulta final"]);

  await clearThrottle();
  assert.equal(await sendWebhook({
    id: "wamid.generic-image",
    type: "image",
    image: { id: "1234567891", caption: "¿Dónde encuentro la agenda en esta imagen?" },
  }), 200);
  assert.equal(await runAssistantJob(options), true);
  const vision = request.at(-1).body;
  assert.equal(vision.generationConfig.thinkingConfig.thinkingLevel, "medium");
  assert.deepEqual(vision.contents.at(-1).parts.at(-1), { inlineData: image });

  const previousRequests = request.length;
  const sum = await turn("direct-sum", "55092 + 6?");
  assert.equal(sum, "El resultado es *55.098*.");
  const greeting = await turn("casual-greeting", "Cómo estás?");
  assert.equal(greeting, "¡Bien, gracias por preguntar! ¿Y tú?");
  const services = await turn("services", "Qué servicios venden?");
  assert.match(services, /^Ofrecemos un sistema de reservas en línea/);
  assert.match(services, /Plan Esencial\* \(\$599 MXN\/mes\)/);
  assert.match(services, /Plan Pro con Agente de IA\* \(\$899 MXN\/mes\)/);
  assert.match(services, /La instalación es gratuita en ambos planes/);
  assert.doesNotMatch(services, /gracias por preguntar|Datos de pago/);
  assert.equal(request.length, previousRequests);
});

test("soporte y comprobantes derivan solo cuando la solicitud es explícita", async () => {
  const answer = createAssistantAnswer({ model: defaultModel }, async () =>
    providerReply("Puedes seguir por este chat."),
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
    "Necesito soporte técnico",
    "Necesito una cotización personalizada",
  ])
    assert.equal((await answer({ text: prompt })).reason, "requested", prompt);
});

test("las preguntas después del cobro responden el turno y no vuelven a enviar la ficha", async () => {
  const recent = [
    { role: "user", text: "Quiero pagar el Esencial por Pago Móvil" },
    {
      role: "model",
      text: "Datos de pago de Reservas - Codesc\nDestino de prueba",
      payment: { plan: "esencial", method: "pago_movil_ve", delivered: true },
    },
  ];
  const knowledge = [{ section_key: "pago_movil_ve", content: "Destino de prueba" }];
  let invalidAction = false;
  let requests = 0;
  const answer = createAssistantAnswer(
    { model: defaultModel },
    async (_url, request) => {
      requests++;
      const body = JSON.parse(request.body);
      const prompt = body.systemInstruction.parts[0].text;
      assert.doesNotMatch(JSON.stringify(body), /Destino de prueba/);
      assert.doesNotMatch(prompt, /Estado del cobro/);
      assert.match(prompt, /Cada pago cubre un mes de servicio/);
      assert.deepEqual(body.generationConfig.responseJsonSchema.properties.action.enum, ["reply"]);
      if (invalidAction)
        return providerReply("", { action: "send_details", method: "pago_movil_ve" });
      assert.equal(body.contents.at(-1).parts.at(-1).text, "¿Qué incluye el plan?");
      return providerReply("Incluye agenda y recordatorios.");
    },
    {},
  );
  assert.equal(
    (await answer({ text: "Cuanto dura ese plan ?", recent, knowledge })).text,
    "El *Plan Esencial* se cobra por mes. Cada pago cubre un mes de servicio.",
  );
  assert.match((await answer({ text: "¿Cuánto duran los planes?" })).text, /Cada pago cubre un mes/);
  assert.equal((await answer({ text: "Cuánto es 2+2", recent, knowledge })).text, "El resultado es *4*.");
  assert.equal(requests, 0);
  const text = "¿Qué incluye el plan?";
  assert.equal((await answer({ text, recent, knowledge })).text, "Incluye agenda y recordatorios.");
  invalidAction = true;
  const result = await answer({ text, recent, knowledge });
  assert.match(result.text, /no tengo ese dato confirmado/);
  assert.doesNotMatch(result.text, /Destino de prueba|Datos de pago|\$599/);
});

test("la ficha conserva el texto de Supabase y El Esencial confirma el importe", async () => {
  let requests = 0;
  const answer = createAssistantAnswer({ model: defaultModel }, async () => {
    requests++;
    return providerReply("", { action: "send_details", method: "pago_movil_ve" });
  }, console, async () => Response.json({ promedio: 100.125 }));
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
    const result = await answer({ text: "El Esencial", knowledge, recent: [model] });
    assert.match(result.text, /Ya tienes arriba.*Plan Esencial.*\$599 MXN/);
    assert.match(result.text, /envía la captura del comprobante por este mismo chat/);
    assert.equal(result.reason, undefined);
  }
  assert.equal(requests, 0);
});

test("Binance contesta con tarifas fijas aunque fallen los proveedores y recupera una elección previa", async (t) => {
  const request = t.mock.fn(async () => { throw new Error("Proveedor sin conexión"); });
  const answer = createAssistantAnswer({ model: defaultModel }, request, console, request);
  const quote = await answer({ text: "¿Cuánto es en USDT?" });
  assert.match(quote.text, /\$599 MXN \/ \$30 USDT/);
  assert.match(quote.text, /\$899 MXN \/ \$45 USDT/);
  assert.match(quote.text, /Instalación gratis/);
  assert.doesNotMatch(quote.text, /BCV|Binance ID/);

  const recent = [
    { role: "user", text: "Quiero pagar por Binance" },
    { role: "model", text: "En este momento no pude consultar esa información. Intenta de nuevo en unos segundos y seguimos desde aquí." },
    { role: "user", text: "El Esencial" },
  ];
  const continued = await answer({ text: "¿Cuánto es?", recent });
  assert.equal(continued.payment.plan, "esencial");
  assert.equal(continued.payment.method, "pago_binance");
  assert.match(continued.text, /Binance ID: 516102184/);
  assert.match(continued.text, /\$599 MXN \/ \$30 USDT/);
  assert.match(continued.text, /captura del comprobante/);
  assert.doesNotMatch(continued.text, /BCV|\$45 USDT|no pude consultar/);

  const legacy = [
    { role: "user", text: "Me pasas el binance" },
    {
      role: "model",
      text: "Datos de pago de Reservas - Codesc\nBinance ID\n516102184\nEl importe del *Plan Esencial* es *$599 MXN*.",
    },
  ];
  const legacyQuote = await answer({ text: "Cuánto es", recent: legacy });
  assert.match(legacyQuote.text, /\$599 MXN \/ \$30 USDT/);
  assert.doesNotMatch(legacyQuote.text, /BCV|\$45 USDT|Binance ID|no pude consultar/);
  assert.equal(request.mock.callCount(), 0);
});

test("calcula ambos planes en BCV, reutiliza la tasa durante 30 minutos y la incluye en las instrucciones", async (t) => {
  let now = 0;
  t.mock.method(Date, "now", () => now);
  const timeout = t.mock.method(AbortSignal, "timeout", () => new AbortController().signal);
  let rateRequests = 0;
  const prompts = [];
  const answer = createAssistantAnswer(
    { model: defaultModel },
    async (_url, request) => {
      prompts.push(JSON.parse(request.body).systemInstruction.parts[0].text);
      return providerReply("Puedes reservar desde el enlace público.");
    },
    console,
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
  assert.match(first.text, /\$30 USD = 3\.003,75 Bs\./);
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
    recent: [{ role: "model", text: "Plan Pro elegido", payment: { plan: "pro" } }],
  });
  assert.match(afterExpiry.text, /\$45 USD = 9\.000,00 Bs\./);
  assert.doesNotMatch(afterExpiry.text, /Esencial/);
  assert.equal(rateRequests, 2);
  assert.deepEqual(timeout.mock.calls.map(({ arguments: args }) => args[0]), [2500, 15000, 2500]);
});

test("si BCV falla, entrega la ficha de Supabase con dólares aproximados sin derivar ni llamar al modelo", async () => {
  let rateRequests = 0;
  let modelRequests = 0;
  const answer = createAssistantAnswer(
    { model: defaultModel },
    async () => { modelRequests++; return providerReply("No se esperaba una llamada."); },
    console,
    async () => { rateRequests++; throw new DOMException("Timeout", "TimeoutError"); },
  );
  const content = "Banesco\n  Cuenta de prueba\n";
  const result = await answer({
    text: "Quiero pagar el Pro por pago móvil",
    knowledge: [{ section_key: "pago_movil_ve", content }],
  });
  assert.ok(result.text.startsWith(`Datos de pago de Reservas - Codesc\n${content}\n`));
  assert.match(result.text, /~\$45 USD/);
  assert.doesNotMatch(result.text, /~\$30|(?:\d|\s) Bs\./);
  assert.match(result.text, /tasa oficial BCV del día/);
  assert.match(result.text, /captura del comprobante/);
  assert.equal(result.reason, undefined);
  assert.equal(modelRequests, 0);
  assert.equal(rateRequests, 1);
});

test("una imagen genérica usa razonamiento medio y un comprobante por imagen se analiza con visión", async () => {
  const payloads = [];
  let mode = "generic";
  const answer = createAssistantAnswer(
    { model: defaultModel },
    async (_url, request) => {
      payloads.push(JSON.parse(request.body));
      if (mode === "receipt") {
        return providerReply(
          "Recibimos tu comprobante de *Pago Móvil* (Banesco) por *4.505,63 Bs.*, ref. *849201*. El equipo verificará el pago para activar tu cuenta.",
          { action: "receipt_received" },
        );
      }
      if (mode === "fail") throw new Error("Proveedor temporalmente caído");
      return providerReply("### Opciones\n**Agenda** desde el panel.");
    },
    { error() {} },
    async () => Response.json({ promedio: 100.125 }),
  );
  const image = { mimeType: "image/png", data: "YQ==" };
  const context = { text: "[Imagen o documento adjunto]", loadImage: async () => image };
  const reply = await answer(context);
  assert.equal(reply.text, "Opciones\n*Agenda* desde el panel.");
  assert.equal(reply.reason, undefined);
  assert.deepEqual(payloads[0].generationConfig.thinkingConfig, { thinkingLevel: "medium" });
  assert.ok(payloads[0].generationConfig.responseJsonSchema.properties.action.enum.includes("receipt_received"));
  assert.deepEqual(payloads[0].contents[0].parts.at(-1), { inlineData: image });

  mode = "receipt";
  const receiptRecent = [{
    role: "model",
    text: "Cuando hagas el pago, envía la captura del comprobante por este mismo chat para que el equipo la revise y pueda activar tu cuenta.",
  }];
  const receipt = await answer({ ...context, recent: receiptRecent });
  assert.equal(receipt.reason, "requested");
  assert.match(receipt.text, /4\.505,63 Bs\./);
  assert.match(receipt.text, /849201/);
  assert.equal(payloads.length, 2);
  assert.deepEqual(payloads[1].generationConfig.thinkingConfig, { thinkingLevel: "medium" });

  mode = "fail";
  const safeFallback = await answer({ ...context, recent: receiptRecent });
  assert.equal(safeFallback.reason, "requested");
  assert.match(safeFallback.text, /equipo revisará tu pago/);
});

test("responde preguntas generales con tablas, texto plano, moneda o frases naturales sin errores", async () => {
  const responses = [
    providerReply("Soy el asistente virtual de Reservas - Codesc. Cuando hagas el pago, envía la captura del comprobante por este chat."),
    providerReply("| País | Capital |\n|---|---|\n| México | Ciudad de México |\n| Venezuela | Caracas |"),
    Response.json({
      candidates: [{ content: { parts: [{ text: "La fotosíntesis convierte luz solar en energía química." }] } }],
    }),
    providerReply("100 dólares equivalen aproximadamente a 10.012,50 Bs. según la tasa."),
    providerReply("El precio de Bitcoin en Binance varía en tiempo real según el mercado."),
  ];
  let calls = 0;
  const errors = [];
  const answer = createAssistantAnswer(
    { model: defaultModel },
    async () => responses[calls++],
    { error: (_label, detail) => errors.push(detail) },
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

test("descarga imágenes con el token de Meta sin seguir redirecciones", async () => {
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
});

test("descarta instrucciones internas y registra el error completo de transporte", async () => {
  const previousLeak = "Nunca inventes precios ni confirmes pagos o proporciones cuentas";
  const logs = [];
  const errors = [];
  let useNewRule = false;
  const answer = createAssistantAnswer(
    { model: defaultModel },
    async (_url, request) => {
      const payload = JSON.parse(request.body);
      assert.doesNotMatch(JSON.stringify(payload.contents), /Nunca inventes precios/);
      return providerReply(useNewRule ? payload.systemInstruction.parts[0].text.split("\n")[0] : previousLeak);
    },
    { warn: (_label, details) => logs.push(details.reason) },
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
    { model: defaultModel, apiKey: "test-key" },
    async () => { throw new Error("transporte", { cause: new Error("conexión") }); },
    { error: (_label, details) => errors.push(details.error) },
  );
  assert.match((await failed(context)).text, /inconveniente momentáneo/);
  assert.match(errors[0], /Error: transporte/);
  assert.match(errors[0], /Error: conexión/);
});

test("cambia a modelos de respaldo ante 503/429, responde temas generales y destraba PayPal y rechazos", async () => {
  const calledModels = [];
  const warnings = [];
  const answer = createAssistantAnswer(
    {
      model: defaultModel,
      fallbackModels: ["gemini-3.8-flash", "gemini-3.5-flash-lite"],
      apiKey: "test-key",
    },
    async (url, request) => {
      const model = url.match(/models\/([^:]+):generateContent/)?.[1];
      calledModels.push(model);
      const body = JSON.parse(request.body);
      if (model === defaultModel) return new Response("Alta demanda", { status: 503 });
      assert.doesNotMatch(JSON.stringify(body.contents), /¿Qué parte te interesa revisar/);
      if (body.contents.at(-1).parts.at(-1).text.includes("café")) {
        return providerReply("Tres cafés de $45 pesos cuestan *$135 pesos* en total.");
      }
      assert.ok(body.generationConfig.responseJsonSchema.properties.action.enum.includes("send_details"));
      return providerReply("", { action: "send_details", method: "pago_paypal" });
    },
    { error() {}, warn: (_label, detail) => warnings.push(detail) },
  );

  // 1) Pregunta general ajena al negocio con cifras en pesos: se recupera vía modelo de respaldo sin ser rechazada.
  const general = await answer({
    text: "Si compro 3 cafés de $45 pesos, ¿cuánto gasto?",
    recent: [
      { role: "user", text: "Q ?" },
      {
        role: "model",
        text: "Puedo orientarte sobre la agenda, los planes, los pagos y los avisos por WhatsApp. ¿Qué parte te interesa revisar?",
      },
    ],
  });
  assert.equal(general.text, "Tres cafés de $45 pesos cuestan *$135 pesos* en total.");
  assert.deepEqual(calledModels, [defaultModel, "gemini-3.8-flash"]);
  assert.ok(warnings.some((entry) => entry.nextModel === "gemini-3.8-flash"));

  // 2) "Pagaría por PayPal" desbloquea send_details y entrega la ficha oficial de Supabase.
  const paypalContent = "PayPal: https://paypal.me/reservascodesc";
  const paypalViaModel = await answer({
    text: "Pagaría por PayPal",
    knowledge: [{ section_key: "pago_paypal", content: paypalContent }],
  });
  assert.ok(paypalViaModel.text.startsWith(`Datos de pago de Reservas - Codesc\n${paypalContent}\n`));
  assert.equal(paypalViaModel.payment.method, "pago_paypal");

  // 3) Si todos los modelos fallan con 503, igual respeta "No me interesa", entrega PayPal y no entra en bucle.
  const allDown = createAssistantAnswer(
    { model: defaultModel, fallbackModels: ["gemini-3.8-flash"] },
    async () => new Response("Alta demanda", { status: 503 }),
    { error() {}, warn() {} },
  );
  const decline = await allDown({ text: "No me interesa la vdd mxucho" });
  assert.match(decline.text, /Entendido, gracias por tu tiempo/);
  assert.doesNotMatch(decline.text, /¿Qué parte te interesa revisar/);

  const paypalOffline = await allDown({
    text: "Pagaría por PayPal",
    knowledge: [{ section_key: "pago_paypal", content: paypalContent }],
  });
  assert.ok(paypalOffline.text.startsWith(`Datos de pago de Reservas - Codesc\n${paypalContent}\n`));
  assert.equal(paypalOffline.payment.method, "pago_paypal");

  const firstFail = await allDown({ text: "Q ?" });
  const secondFail = await allDown({
    text: "Q ?",
    recent: [{ role: "model", text: firstFail.text }],
  });
  assert.notEqual(firstFail.text, secondFail.text);
});

test("circuit breaker evita repetir modelos con 503, adapta thinkingConfig, tolera cálculos válidos y responde 'Que incluyen ?' sin IA", async () => {
  // 1) Circuit breaker + thinkingLevel minimal en respaldo + failover ante 404/MAX_TOKENS.
  const calls = [];
  const answer = createAssistantAnswer(
    {
      model: defaultModel,
      fallbackModels: ["gemini-3.5-flash-lite", "gemini-2.5-flash-lite"],
      apiKey: "test-key",
    },
    async (url, request) => {
      const model = url.match(/models\/([^:]+):generateContent/)?.[1];
      const body = JSON.parse(request.body);
      calls.push({ model, thinkingConfig: body.generationConfig.thinkingConfig });
      if (model === defaultModel) return new Response("Alta demanda", { status: 503 });
      if (model === "gemini-3.5-flash-lite") {
        if (body.contents.at(-1).parts.at(-1).text.includes("2 meses")) {
          return providerReply("Dos meses del *Plan Esencial* son *$1,198 MXN* (la diferencia con Pro es de $300 MXN/mes y la instalación cuesta $0 MXN).");
        }
        return Response.json({ candidates: [{ finishReason: "MAX_TOKENS" }] });
      }
      return providerReply("La capital de Francia es *París*.");
    },
    { error() {}, warn() {}, info() {} },
  );

  // Turno 1: defaultModel devuelve 503 -> cambia a gemini-3.5-flash-lite con thinkingLevel minimal y acepta $1,198 MXN / $300 MXN / $0 MXN.
  const multiMonth = await answer({ text: "¿Cuánto cuestan 2 meses del Plan Esencial?" });
  assert.match(multiMonth.text, /\$1,198 MXN/);
  assert.deepEqual(
    calls.map((c) => c.model),
    [defaultModel, "gemini-3.5-flash-lite"],
  );
  assert.deepEqual(calls[0].thinkingConfig, { thinkingLevel: "low" });
  assert.deepEqual(calls[1].thinkingConfig, { thinkingLevel: "minimal" });

  // Turno 2: defaultModel sigue en cooldown (60 s), así que empieza directo en gemini-3.5-flash-lite;
  // como devuelve MAX_TOKENS, pasa a gemini-2.5-flash-lite usando thinkingBudget: 0 (no thinkingLevel).
  calls.length = 0;
  const general = await answer({ text: "¿Cuál es la capital de Francia?" });
  assert.equal(general.text, "La capital de Francia es *París*.");
  assert.deepEqual(
    calls.map((c) => c.model),
    ["gemini-3.5-flash-lite", "gemini-2.5-flash-lite"],
  );
  assert.deepEqual(calls[1].thinkingConfig, { thinkingBudget: 0 });

  // 2) Precios inventados siguen rechazándose.
  const wrongPrice = createAssistantAnswer(
    { model: "gemini-3.5-flash-lite" },
    async () => providerReply("El *Plan Esencial* cuesta $499 MXN al mes."),
    { error() {}, warn() {} },
  );
  const rejected = await wrongPrice({ text: "¿Cuánto cuesta el plan esencial?" });
  assert.match(rejected.text, /\$599 MXN/);
  assert.doesNotMatch(rejected.text, /\$499/);

  // 3) Reproducción exacta de la captura: "Que precios tienen los servicios" -> "Que incluyen ?" con todos los modelos caídos.
  const allDown = createAssistantAnswer(
    { model: defaultModel, fallbackModels: ["gemini-3.5-flash-lite"] },
    async () => new Response("Alta demanda", { status: 503 }),
    { error() {}, warn() {} },
  );
  const prices = await allDown({ text: "Que precios tienen los servicios" });
  assert.match(prices.text, /Plan Esencial.*\$599 MXN/);
  const includes = await allDown({
    text: "Que incluyen ?",
    recent: [
      { role: "user", text: "Que precios tienen los servicios" },
      { role: "model", text: prices.text },
    ],
  });
  assert.match(includes.text, /Plan Esencial.*Agenda web personalizada/);
  assert.match(includes.text, /Plan Pro con Agente de IA.*24 horas/);
  assert.doesNotMatch(includes.text, /inconveniente momentáneo/);

  // 4) Preguntas de prueba gratuita y horarios también responden sin IA.
  const trial = await allDown({ text: "¿Tienen prueba gratis?" });
  assert.match(trial.text, /prueba gratuita de 7 días/i);
  const hours = await allDown({ text: "¿En qué horario envían recordatorios?" });
  assert.match(hours.text, /08:00 y las 20:00/);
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
