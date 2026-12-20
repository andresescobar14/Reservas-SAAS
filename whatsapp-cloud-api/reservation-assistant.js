"use strict";

const { randomUUID } = require("node:crypto");
const {
  classifyAssistantAttachment,
  readAssistantConfig,
  createAssistantAnswer,
  paymentDetailKeys,
} = require("./src/services/reservation-assistant.mts");

const activeHandoff =
  "human_mode and coalesce(reason,'') not in ('provider_unavailable','knowledge_unavailable','needs_review')";

function readHistoryEntry(content, decrypt) {
  const plaintext = decrypt(content);
  try {
    const decoded = JSON.parse(plaintext);
    if (typeof decoded?.text === "string" && decoded.version === 1) return decoded;
  } catch {
    // Las primeras versiones guardaban texto plano dentro del sobre cifrado.
  }
  return { text: plaintext };
}

function createAssistantStore({ pool, scope, encrypt, decrypt, logger = console }) {
  const scoped = (companyId, phoneId) => companyId === scope.companyId && phoneId === scope.phoneId;

  async function setHandoff(client, companyId, phoneId, peerHash, reason) {
    await client.query(
      `insert into whatsapp_cloud.whatsapp_handoff(company_id,phone_id,phone_number,human_mode,reason)
       values($1,$2,$3,true,$4) on conflict(company_id,phone_id,phone_number) do update
       set human_mode=true,reason=excluded.reason,updated_at=now()`,
      [companyId, phoneId, peerHash, reason],
    );
  }

  function readRecent(job) {
    return pool.query(
      `with recent_users as (
         select h.id,h.content,h.created_at,h.received_at
         from whatsapp_cloud.whatsapp_chat_history h
         join whatsapp_cloud.whatsapp_chat_history target on target.id=$4
           and target.company_id=h.company_id and target.phone_id=h.phone_id
           and target.conversation_id=h.conversation_id
         where h.company_id=$1 and h.phone_id=$2 and h.conversation_id=$3
           and h.role='user' and (h.created_at,h.id)<(target.created_at,target.id)
         order by h.received_at desc,h.created_at desc,h.id desc limit 10
       )
       select role,content,legacy from (
         select 'user' as role,u.content,u.received_at as message_at,u.created_at,u.id,false as legacy from recent_users u
         union all
         select 'model',coalesce(h.content,m.body_encrypted),m.sent_at,m.created_at,m.id,h.id is null
         from recent_users u
         join whatsapp_cloud.chat_messages m on m.company_id=$1 and m.conversation_id=$3
           and m.idempotency_key=u.id and m.direction='outgoing'
         left join whatsapp_cloud.whatsapp_chat_history h on h.company_id=m.company_id
           and h.phone_id=$2 and h.conversation_id=m.conversation_id
           and h.message_id=m.meta_message_id and h.role='model'
         where m.delivery in ('accepted','delivered','read')
       ) history order by message_at,created_at,id`,
      [job.company_id, job.phone_id, job.conversation_id, job.id],
    );
  }

  return {
    async enqueue(client, thread, event) {
      if (
        !event.autoReply ||
        !scoped(thread.company_id, event.phoneId) ||
        !event.phone ||
        event.phone === scope.businessPhone ||
        !event.body.trim()
      )
        return false;
      const { rowCount } = await client.query(
        `insert into whatsapp_cloud.whatsapp_chat_history
         (company_id,phone_id,conversation_id,phone_number,role,content,message_id,received_at,state)
         values($1,$2,$3,$4,'user',$5,$6,$7,'pending')
         on conflict(company_id,phone_id,message_id) do nothing`,
        [
          thread.company_id,
          event.phoneId,
          thread.id,
          thread.peer_hash,
          encrypt(
            JSON.stringify({
              version: 1,
              text: event.body,
              mediaId: event.mediaId,
              ...(event.mediaType ? { mediaType: event.mediaType } : {}),
            }),
          ),
          event.messageId,
          event.sentAt,
        ],
      );
      return rowCount > 0;
    },

    async claim() {
      await pool.query(
        `with abandoned as (
           update whatsapp_cloud.whatsapp_chat_history
           set state='unknown',lease_id=null,lease_until=null
           where company_id=$1 and phone_id=$2 and state='sending' and lease_until<=now() returning id
         )
         update whatsapp_cloud.chat_messages m set delivery='unknown'
         from abandoned a where m.company_id=$1 and m.idempotency_key=a.id and m.delivery='sending'`,
        [scope.companyId, scope.phoneId],
      );
      const { rows } = await pool.query(
        `with ready as (
           select h.id from whatsapp_cloud.whatsapp_chat_history h
           where h.company_id=$1 and h.phone_id=$2 and h.role='user'
             and (h.state='pending' or (h.state='generating' and h.lease_until<=now()))
             and not exists (
               select 1 from whatsapp_cloud.whatsapp_chat_history prior
               where prior.company_id=h.company_id and prior.phone_id=h.phone_id
                 and prior.conversation_id=h.conversation_id
                 and prior.state in ('pending','generating','sending')
                 and (prior.created_at,prior.id)<(h.created_at,h.id)
             )
           order by h.created_at,h.id limit 1 for update of h skip locked
         )
         update whatsapp_cloud.whatsapp_chat_history h
         set state=case when h.attempts>=3 then 'failed' else 'generating' end,
             attempts=h.attempts+1,lease_id=$3,lease_until=now()+interval '40 seconds'
         from ready where h.id=ready.id returning h.*`,
        [scope.companyId, scope.phoneId, randomUUID()],
      );
      return rows[0];
    },

    async recipient(job) {
      const {
        rows: [owner],
      } = await pool.query(
        `select c.owner_id,w.whatsapp_token_oficial,w.ai_api_key_encrypted from public.companies c
         join whatsapp_cloud.companies w on w.company_id=c.id
         where c.id=$1 and c.internal_owner_access and w.whatsapp_phone_id=$2
           and w.connection_state='CONNECTED' and w.status_pago='ACTIVO'
           and w.whatsapp_token_oficial is not null
           and (w.token_expires_at is null or w.token_expires_at>now())
           and (w.plan_actual<>'TRIAL' or w.whatsapp_acceso_aprobado)
           and not exists (select 1 from whatsapp_cloud.whatsapp_handoff h
             where h.company_id=c.id and h.phone_id=$2 and h.phone_number=$3 and ${activeHandoff})
           and not exists (select 1 from whatsapp_cloud.chat_messages m
             where m.company_id=c.id and m.conversation_id=$4 and m.direction='outgoing'
               and m.delivery in ('sending','unknown'))`,
        [job.company_id, job.phone_id, job.phone_number, job.conversation_id],
      );
      if (!owner || +new Date(job.received_at) <= Date.now() - 86400000) return null;
      return owner;
    },

    async context(job) {
      const { text, mediaId, mediaType } = readHistoryEntry(job.content, decrypt);
      const [{ rows: knowledge }, { rows: history }] = await Promise.all([
        pool
          .query(
            `select section_key,title,content from whatsapp_cloud.saas_knowledge_base
           where is_active order by (section_key=any($1::text[])) desc, section_key limit 24`,
            [paymentDetailKeys],
          )
          .catch((error) => {
            logger.error("[assistant:knowledge] No se pudo leer la base comercial.", {
              code: error?.code,
              message: error instanceof Error ? error.message : String(error),
            });
            return { rows: [] };
          }),
        readRecent(job),
      ]);
      const recent = history.flatMap(({ role, content, legacy }) => {
        try {
          const entry = legacy
            ? { text: JSON.parse(decrypt(content)) }
            : readHistoryEntry(content, decrypt);
          return typeof entry.text === "string"
            ? [{ role, text: entry.text, payment: entry.payment }]
            : [];
        } catch {
          return [];
        }
      });
      return { text, recent, knowledge, mediaId, mediaType };
    },

    async saveReceipt(job, receipt) {
      await pool.query(
        `insert into whatsapp_cloud.payment_receipts
         (company_id,phone_id,conversation_id,phone_number,message_id,tier,method,amount,currency,reference,receipt_date,plan,model)
         values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
         on conflict(company_id,phone_id,message_id) do nothing`,
        [
          job.company_id,
          job.phone_id,
          job.conversation_id,
          job.phone_number,
          job.message_id,
          receipt.tier,
          receipt.method || null,
          receipt.amount,
          receipt.currency || "USD",
          receipt.reference,
          receipt.date || null,
          receipt.plan || null,
          receipt.model || null,
        ],
      );
    },

    async beginReply(client, thread, job, reason) {
      if (!scoped(thread.company_id, thread.phone_id)) return false;
      const { rowCount } = await client.query(
        `update whatsapp_cloud.whatsapp_chat_history q set state='sending'
         where q.id=$1 and q.lease_id=$2 and q.state='generating' and q.lease_until>now()
           and q.company_id=$3 and q.phone_id=$4 and q.conversation_id=$5 and q.phone_number=$6
           and not exists (select 1 from whatsapp_cloud.whatsapp_handoff h
             where h.company_id=q.company_id and h.phone_id=q.phone_id
               and h.phone_number=q.phone_number and ${activeHandoff})`,
        [job.id, job.lease_id, thread.company_id, thread.phone_id, thread.id, thread.peer_hash],
      );
      if (rowCount && reason)
        await setHandoff(client, thread.company_id, thread.phone_id, thread.peer_hash, reason);
      return Boolean(rowCount);
    },

    async manualReply(client, thread) {
      if (scoped(thread.company_id, thread.phone_id))
        await setHandoff(
          client,
          thread.company_id,
          thread.phone_id,
          thread.peer_hash,
          "manual_reply",
        );
    },

    async handoffs(company, peerHashes) {
      if (!scoped(company.company_id, company.whatsapp_phone_id) || !peerHashes.length)
        return new Set();
      const { rows } = await pool.query(
        `select phone_number from whatsapp_cloud.whatsapp_handoff
         where company_id=$1 and phone_id=$2 and phone_number=any($3::text[]) and ${activeHandoff}`,
        [company.company_id, company.whatsapp_phone_id, peerHashes],
      );
      return new Set(rows.map((row) => row.phone_number));
    },

    async resume(client, thread) {
      if (!scoped(thread.company_id, thread.phone_id)) return false;
      const { rowCount } = await client.query(
        `update whatsapp_cloud.whatsapp_handoff set human_mode=false,reason=null,updated_at=now()
         where company_id=$1 and phone_id=$2 and phone_number=$3 and human_mode`,
        [thread.company_id, thread.phone_id, thread.peer_hash],
      );
      if (rowCount) {
        // Tras reanudar, el siguiente mensaje nuevo inicia la atención automática.
        await client.query(
          `update whatsapp_cloud.whatsapp_chat_history set state='skipped',lease_id=null,lease_until=null
           where company_id=$1 and phone_id=$2 and conversation_id=$3 and state in ('pending','generating')`,
          [thread.company_id, thread.phone_id, thread.id],
        );
      }
      return true;
    },

    async finish(job, state, result) {
      const userTranscript =
        state === "sent" && typeof result?.transcript === "string" && result.transcript.trim()
          ? encrypt(JSON.stringify({ version: 1, text: result.transcript.trim() }))
          : null;
      const modelPayload = result
        ? encrypt(
            JSON.stringify({
              version: 1,
              text: result.text,
              ...(result.payment ? { payment: result.payment } : {}),
              ...(result.reason ? { reason: result.reason } : {}),
            }),
          )
        : null;
      await pool.query(
        `with finished as (
           update whatsapp_cloud.whatsapp_chat_history
           set state=$3,lease_id=null,lease_until=null
           where id=$1 and lease_id=$2 and state in ('generating','sending')
           returning id,company_id,phone_id,conversation_id,phone_number
         ), remembered as (
           insert into whatsapp_cloud.whatsapp_chat_history
             (company_id,phone_id,conversation_id,phone_number,role,content,message_id,received_at,state)
           select f.company_id,f.phone_id,f.conversation_id,f.phone_number,'model',$4,
             m.meta_message_id,m.sent_at,'sent'
           from finished f join whatsapp_cloud.chat_messages m
             on m.company_id=f.company_id and m.conversation_id=f.conversation_id and m.idempotency_key=f.id
           where $3='sent' and m.delivery in ('accepted','delivered','read') and m.meta_message_id is not null
           on conflict(company_id,phone_id,message_id) do nothing
         )
         update whatsapp_cloud.chat_messages m set delivery='unknown'
         from finished f where $3='unknown' and m.company_id=f.company_id
           and m.idempotency_key=f.id and m.delivery='sending'`,
        [job.id, job.lease_id, state, modelPayload],
      );
      if (userTranscript) {
        try {
          await pool.query(
            `update whatsapp_cloud.whatsapp_chat_history set content=$2 where id=$1`,
            [job.id, userTranscript],
          );
        } catch (error) {
          logger.warn?.("[assistant:transcript] No se pudo actualizar el texto de la nota de voz.", {
            code: error?.code,
          });
        }
      }
    },

    async defer(job) {
      await pool.query(
        `update whatsapp_cloud.whatsapp_chat_history set lease_until=now()+interval '1 second'
         where id=$1 and lease_id=$2 and state='generating'`,
        [job.id, job.lease_id],
      );
    },
  };
}

async function runAssistantJob({
  db,
  answer,
  send,
  sendLocation,
  typing,
  loadImage,
  loadAudio,
  decryptTenantKey,
  logger = console,
}) {
  const store = db.assistant;
  if (!store) return false;
  const job = await store.claim();
  if (!job) return false;
  if (job.state === "failed") return true;
  let state = "skipped";
  let result;
  try {
    const recipient = await store.recipient(job);
    if (recipient) {
      // La señal se envía mientras preparamos el texto y no se repite al reintentar el trabajo.
      const indicator =
        typing && job.attempts === 1
          ? Promise.resolve()
              .then(() => typing(job, recipient))
              .catch(() => {})
          : null;
      let tenantApiKey;
      if (recipient.ai_api_key_encrypted && decryptTenantKey) {
        try {
          tenantApiKey = decryptTenantKey(recipient.ai_api_key_encrypted);
        } catch (error) {
          logger.error?.("[assistant:tenant-key] No se pudo descifrar la llave del negocio.", {
            companyId: job.company_id,
            message: error instanceof Error ? error.message : String(error),
          });
        }
      }
      [result] = await Promise.all([
        store.context(job).then(({ mediaId, mediaType, ...context }) =>
          answer({
            ...context,
            tenantId: job.company_id,
            ...(tenantApiKey ? { tenantApiKey } : {}),
            loadImage:
              loadImage && mediaId && mediaType !== "audio"
                ? () => loadImage(job, recipient, mediaId)
                : undefined,
            loadAudio:
              loadAudio && mediaId && mediaType === "audio"
                ? () => loadAudio(job, recipient, mediaId)
                : undefined,
          }),
        ),
        indicator,
      ]);
      if (result.receipt && store.saveReceipt) {
        try {
          await store.saveReceipt(job, result.receipt);
        } catch (error) {
          logger.error?.("[assistant:receipt] No se pudo registrar el comprobante.", {
            companyId: job.company_id,
            code: error?.code,
            message: error instanceof Error ? error.message : String(error),
          });
        }
      }
      const reserved = await db.chat.reserveReply(
        job.company_id,
        recipient.owner_id,
        job.conversation_id,
        result.text,
        job.id,
        { job, reason: result.reason },
      );
      if (!reserved.skipped && !reserved.replayed) {
        await send(reserved, result.text);
        if (result.location && sendLocation) {
          try {
            await sendLocation(reserved, result.location);
          } catch (error) {
            logger.error?.("[assistant:location] No se pudo enviar el pin GPS.", {
              companyId: job.company_id,
              message: error instanceof Error ? error.message : String(error),
            });
          }
        }
        state = "sent";
      }
    }
  } catch (error) {
    if (error.code === "SLOW_DOWN") {
      await store.defer(job);
      return true;
    }
    if (!Number.isInteger(error.status)) throw error;
    state = error.code === "SEND_OUTCOME_UNKNOWN" ? "unknown" : "failed";
  }
  await store.finish(job, state, state === "sent" ? result : undefined);
  return true;
}

function startAssistantWorker(options) {
  let stopped = false;
  let notified = false;
  let timer;
  let active;
  async function tick() {
    let processed = false;
    try {
      processed = await runAssistantJob(options);
    } catch (error) {
      options.logger.error("[assistant] No se completó el trabajo; se revisará desde la cola.", {
        code: error?.code,
        message: error instanceof Error ? error.message : String(error),
        stack: error?.stack,
      });
    }
    active = null;
    if (!stopped) {
      const delay = processed || notified ? 0 : 1000;
      notified = false;
      timer = setTimeout(wake, delay);
      timer.unref();
    }
  }
  function wake() {
    if (stopped) return;
    if (active) {
      notified = true;
      return;
    }
    clearTimeout(timer);
    active = tick();
  }
  wake();
  return {
    wake,
    async stop() {
      stopped = true;
      clearTimeout(timer);
      await active;
    },
  };
}

async function sendTypingIndicator({ config, http, decryptToken, job, recipient }) {
  const token = decryptToken(recipient.whatsapp_token_oficial, config.encryptionKey);
  await http.post(
    `https://graph.facebook.com/${config.graphVersion}/${job.phone_id}/messages`,
    {
      messaging_product: "whatsapp",
      status: "read",
      message_id: job.message_id,
      typing_indicator: { type: "text" },
    },
    {
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(700),
      maxRedirects: 0,
      maxContentLength: 65536,
    },
  );
}

async function downloadMetaMedia({
  config,
  http,
  decryptToken,
  job,
  recipient,
  mediaId,
  allowedMimeTypes,
  maxBytes,
  timeoutMs,
  label,
}) {
  if (typeof mediaId !== "string" || !/^\d{5,40}$/.test(mediaId))
    throw new Error(`Identificador de ${label} inválido.`);
  const token = decryptToken(recipient.whatsapp_token_oficial, config.encryptionKey);
  const options = {
    headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(timeoutMs),
    maxRedirects: 0,
  };
  let media;
  try {
    ({ data: media } = await http.get(
      `https://graph.facebook.com/${config.graphVersion}/${mediaId}`,
      { ...options, params: { phone_number_id: job.phone_id }, maxContentLength: 65536 },
    ));
  } catch (error) {
    throw new Error(
      `No se pudo consultar el archivo de ${label} en Meta (${error.response?.status ?? error.code ?? "transporte"}).`,
    );
  }
  const url = typeof media?.url === "string" ? URL.parse(media.url) : null;
  const rawMime = typeof media?.mime_type === "string" ? media.mime_type : "";
  const baseMime = rawMime.split(";")[0].trim().toLowerCase();
  if (
    !url ||
    url.origin !== "https://lookaside.fbsbx.com" ||
    url.username ||
    url.password ||
    !url.pathname.startsWith("/whatsapp_business/attachments/") ||
    !allowedMimeTypes.includes(baseMime) ||
    (media.file_size != null && Number(media.file_size) > maxBytes)
  )
    throw new Error(`Meta devolvió un archivo de ${label} incompatible.`);
  let data;
  try {
    ({ data } = await http.get(url.href, {
      ...options,
      responseType: "arraybuffer",
      maxContentLength: maxBytes,
    }));
  } catch (error) {
    throw new Error(
      `No se pudo descargar el archivo de ${label} de Meta (${error.response?.status ?? error.code ?? "transporte"}).`,
    );
  }
  const buffer = Buffer.from(data);
  if (!buffer.length || buffer.length > maxBytes)
    throw new Error(`El archivo de ${label} de Meta supera el tamaño admitido o llegó vacío.`);
  return { mimeType: baseMime, data: buffer.toString("base64") };
}

function loadAssistantImage({ config, http, decryptToken, job, recipient, mediaId }) {
  return downloadMetaMedia({
    config,
    http,
    decryptToken,
    job,
    recipient,
    mediaId,
    allowedMimeTypes: ["image/jpeg", "image/png", "image/webp"],
    maxBytes: 5 * 1024 * 1024,
    timeoutMs: 4000,
    label: "imagen",
  });
}

function loadAssistantAudio({ config, http, decryptToken, job, recipient, mediaId }) {
  return downloadMetaMedia({
    config,
    http,
    decryptToken,
    job,
    recipient,
    mediaId,
    allowedMimeTypes: [
      "audio/ogg",
      "audio/opus",
      "audio/mpeg",
      "audio/mp3",
      "audio/mp4",
      "audio/m4a",
      "audio/x-m4a",
      "audio/aac",
      "audio/amr",
      "audio/wav",
      "audio/x-wav",
      "audio/flac",
      "audio/webm",
    ],
    maxBytes: 10 * 1024 * 1024,
    timeoutMs: 8000,
    label: "audio",
  });
}

async function sendLocationPin({ config, http, decryptToken, reserved, location }) {
  const { company, phone } = reserved;
  const token = decryptToken(company.whatsapp_token_oficial, config.encryptionKey);
  const payload = {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to: phone,
    type: "location",
    location: {
      latitude: location.latitude,
      longitude: location.longitude,
      ...(location.name ? { name: location.name } : {}),
      ...(location.address ? { address: location.address } : {}),
    },
  };
  await http.post(
    `https://graph.facebook.com/${config.graphVersion}/${company.whatsapp_phone_id}/messages`,
    payload,
    {
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      timeout: 12000,
      maxRedirects: 0,
      maxBodyLength: 16384,
      maxContentLength: 65536,
    },
  );
}

module.exports = {
  classifyAssistantAttachment,
  readAssistantConfig,
  createAssistantStore,
  createAssistantAnswer,
  runAssistantJob,
  sendTypingIndicator,
  sendLocationPin,
  loadAssistantImage,
  loadAssistantAudio,
  startAssistantWorker,
};
