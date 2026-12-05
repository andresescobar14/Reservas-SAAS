const { test } = require("node:test");
const assert = require("node:assert/strict");
const { setImmediate } = require("node:timers/promises");
const { createAssistantWorker } = require("../src/services/reservation-assistant.mts");
const { readAssistantScope } = require("../server");

function environment(t, values) {
  for (const [name, value] of Object.entries(values)) {
    const previous = process.env[name];
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
    t.after(() => {
      if (previous === undefined) delete process.env[name];
      else process.env[name] = previous;
    });
  }
}

function fixture(t) {
  const job = { id: "job" };
  let pending = true;
  const history = [
    { role: "user", content: "Hola" },
    { role: "model", content: "¿En qué puedo ayudarte?" },
    { role: "user", content: "¿Qué es Reservas SaaS?" },
  ];
  const generate = t.mock.fn(async () => "Respuesta simulada");
  const send = t.mock.fn(async () => "wamid.reply");
  const finish = t.mock.fn(async () => {});
  const worker = createAssistantWorker({
    store: {
      async claim() {
        if (!pending) return undefined;
        pending = false;
        return job;
      },
      async inHumanMode() {
        return false;
      },
      async context() {
        return { knowledge: [{ title: "Producto", content: "Agenda para negocios" }], history };
      },
      async beginSend() {
        return true;
      },
      finish,
    },
    generate,
    send,
  });
  return { worker, job, history, generate, send, finish };
}

for (const apiKey of [undefined, ""]) {
  test(`sin clave ${apiKey === undefined ? "definida" : "con contenido"} usa el proveedor simulado`, async (t) => {
    environment(t, { GEMINI_API_KEY: apiKey });
    const fetch = t.mock.method(globalThis, "fetch", async () =>
      assert.fail("No debe usar la red"),
    );
    const f = fixture(t);
    assert.equal(await f.worker.processNext(), true);
    assert.equal(fetch.mock.callCount(), 0);
    assert.equal(f.generate.mock.callCount(), 1);
    assert.equal(f.send.mock.calls[0].arguments[1], "Respuesta simulada");
  });
}

for (const model of [undefined, "modelo-configurado"]) {
  test(`Gemini ${model || "por defecto"} recibe el contexto y entrega su respuesta`, async (t) => {
    environment(t, { GEMINI_API_KEY: "test-key&private", GEMINI_MODEL: model });
    const fetch = t.mock.method(globalThis, "fetch", async () =>
      Response.json({
        candidates: [
          {
            content: {
              parts: [
                { text: "Razonamiento privado", thought: true },
                { text: "Gestiona citas " },
                { text: "y recordatorios." },
              ],
            },
          },
        ],
      }),
    );
    const f = fixture(t);
    await f.worker.processNext();
    const [url, options] = fetch.mock.calls[0].arguments;
    const endpoint = new URL(url);
    assert.equal(endpoint.origin, "https://generativelanguage.googleapis.com");
    assert.equal(
      endpoint.pathname,
      `/v1beta/models/${model || "gemini-3.5-flash-lite"}:generateContent`,
    );
    assert.equal(endpoint.searchParams.get("key"), "test-key&private");
    assert.equal(options.method, "POST");
    assert.equal(options.headers["Content-Type"], "application/json");
    assert.ok(options.signal instanceof AbortSignal);
    const payload = JSON.parse(options.body);
    assert.match(payload.systemInstruction.parts[0].text, /Agenda para negocios/);
    assert.deepEqual(
      payload.contents,
      f.history.map(({ role, content }) => ({ role, parts: [{ text: content }] })),
    );
    assert.deepEqual(payload.generationConfig, { temperature: 0.3, maxOutputTokens: 350 });
    assert.equal(f.generate.mock.callCount(), 0);
    assert.equal(f.send.mock.calls[0].arguments[1], "Gestiona citas y recordatorios.");
    assert.deepEqual(f.finish.mock.calls[0].arguments, [
      f.job,
      "sent",
      {
        text: "Gestiona citas y recordatorios.",
        messageId: "wamid.reply",
      },
    ]);
  });
}

test("un rechazo HTTP de Gemini no usa la simulación ni envía una respuesta", async (t) => {
  environment(t, { GEMINI_API_KEY: "test-key" });
  t.mock.method(
    globalThis,
    "fetch",
    async () => new Response("private provider error", { status: 429 }),
  );
  const f = fixture(t);
  await assert.rejects(f.worker.processNext(), /^Error: Gemini devolvió HTTP 429\.$/);
  assert.equal(f.generate.mock.callCount(), 0);
  assert.equal(f.send.mock.callCount(), 0);
});

test("una respuesta de Gemini sin texto marca el trabajo fallido", async (t) => {
  environment(t, { GEMINI_API_KEY: "test-key" });
  t.mock.method(globalThis, "fetch", async () => Response.json({ candidates: [] }));
  const f = fixture(t);
  await f.worker.processNext();
  assert.equal(f.generate.mock.callCount(), 0);
  assert.equal(f.send.mock.callCount(), 0);
  assert.deepEqual(f.finish.mock.calls[0].arguments, [f.job, "failed"]);
});

test("el tiempo límite del asistente aborta la petición HTTP de Gemini", async (t) => {
  environment(t, { GEMINI_API_KEY: "test-key" });
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let signal;
  t.mock.method(globalThis, "fetch", async (_url, options) => {
    signal = options.signal;
    return new Promise((_resolve, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    });
  });
  const f = fixture(t);
  const rejected = assert.rejects(f.worker.processNext(), /tiempo|abort/i);
  await setImmediate();
  t.mock.timers.tick(5000);
  await rejected;
  assert.equal(signal.aborted, true);
  assert.equal(f.generate.mock.callCount(), 0);
  assert.equal(f.send.mock.callCount(), 0);
});

test("el arranque valida la activación, la clave y el emisor del asistente", () => {
  assert.equal(readAssistantScope({}), undefined);
  assert.equal(readAssistantScope({ ASSISTANT_ENABLED: "false" }), undefined);
  assert.throws(() => readAssistantScope({ ASSISTANT_ENABLED: "yes" }), /true o false/);
  assert.throws(() => readAssistantScope({ ASSISTANT_ENABLED: "true" }), /GEMINI_API_KEY/);
  const env = {
    ASSISTANT_ENABLED: "true",
    GEMINI_API_KEY: "test-key",
    ASSISTANT_COMPANY_ID: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
    ASSISTANT_PHONE_ID: "123456789012345",
    ASSISTANT_BUSINESS_PHONE: "584220000000",
  };
  assert.deepEqual(readAssistantScope(env), {
    companyId: env.ASSISTANT_COMPANY_ID,
    phoneId: env.ASSISTANT_PHONE_ID,
    businessPhone: env.ASSISTANT_BUSINESS_PHONE,
  });
  for (const name of ["ASSISTANT_COMPANY_ID", "ASSISTANT_PHONE_ID", "ASSISTANT_BUSINESS_PHONE"])
    assert.throws(() => readAssistantScope({ ...env, [name]: "invalid" }), /válidos/);
});
