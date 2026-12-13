export type DailyReportConfig = {
  ownerNumber: string;
  reportHour: string;
  timezone: string;
  templateName: string;
  templateLanguage: string;
  adminSecret: string;
};

export type DailyReportMetrics = {
  uniqueClients: number;
  assistantReplies: number;
  receiptCount: number;
  totalsByCurrency: Record<string, number>;
  handoffs: number;
};

export type DailyReportTarget = {
  company_id: string;
  whatsapp_phone_id: string;
  whatsapp_token_oficial: string;
  timezone?: string | null;
  owner_whatsapp_number?: string | null;
  daily_report_hour?: string | null;
  daily_report_template_name?: string | null;
};

type QueryResult<T = Record<string, unknown>> = { rows: T[]; rowCount?: number };
type Queryable = { query: <T = Record<string, unknown>>(sql: string, params?: unknown[]) => Promise<QueryResult<T>> };
type HttpClient = {
  post: (
    url: string,
    body: unknown,
    options?: Record<string, unknown>,
  ) => Promise<{ data?: { messages?: { id?: string }[] } }>;
};
type Logger = Partial<Pick<Console, "info" | "warn" | "error" | "log">>;

const hourPattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const templatePattern = /^[a-z0-9_]{1,512}$/;
const phonePattern = /^[1-9][0-9]{6,14}$/;
const activeHandoffFilter =
  "human_mode and coalesce(reason,'') not in ('provider_unavailable','knowledge_unavailable','needs_review')";

function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

export function readDailyReportConfig(env: NodeJS.ProcessEnv = process.env): DailyReportConfig {
  const rawPhone = (env.OWNER_WHATSAPP_NUMBER ?? "").replace(/[^\d]/g, "");
  const ownerNumber = phonePattern.test(rawPhone) ? rawPhone : "";
  const rawHour = env.DAILY_REPORT_HOUR?.trim() ?? "";
  const reportHour = hourPattern.test(rawHour) ? rawHour : "21:00";
  const rawTz = env.BUSINESS_TIMEZONE?.trim() ?? "";
  const timezone = rawTz && isValidTimeZone(rawTz) ? rawTz : "America/Caracas";
  const rawTemplate = env.DAILY_REPORT_TEMPLATE_NAME?.trim() ?? "";
  const templateName = templatePattern.test(rawTemplate) ? rawTemplate : "";
  const templateLanguage = env.WHATSAPP_TEMPLATE_LANGUAGE?.trim() || "es_MX";
  const adminSecret = env.ADMIN_API_SECRET?.trim() || env.CRON_SECRET?.trim() || "";
  return { ownerNumber, reportHour, timezone, templateName, templateLanguage, adminSecret };
}

export function localClock(now: Date, timezone: string): { date: string; time: string } {
  const tz = isValidTimeZone(timezone) ? timezone : "America/Caracas";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const pick = (type: string) => parts.find((part) => part.type === type)?.value ?? "00";
  const hour = pick("hour") === "24" ? "00" : pick("hour");
  return {
    date: `${pick("year")}-${pick("month")}-${pick("day")}`,
    time: `${hour}:${pick("minute")}`,
  };
}

const amountFormatter = new Intl.NumberFormat("es-VE", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export function formatTotalsSummary(totalsByCurrency: Record<string, number>): string {
  const ordered = ["USD", "VES", "MXN"];
  const extras = Object.keys(totalsByCurrency)
    .filter((currency) => !ordered.includes(currency) && totalsByCurrency[currency] > 0)
    .sort();
  const currencies = [...ordered, ...extras];
  const entries = currencies
    .filter((currency) => (totalsByCurrency[currency] ?? 0) > 0)
    .map((currency) => `${amountFormatter.format(totalsByCurrency[currency])} ${currency}`);
  return entries.length ? entries.join(" | ") : "Sin comprobantes registrados";
}

export function formatDailyReportMessage(metrics: DailyReportMetrics, dateLabel: string): string {
  const totals = formatTotalsSummary(metrics.totalsByCurrency);
  return [
    `*Resumen diario (${dateLabel})*`,
    `• *Clientes únicos atendidos:* ${metrics.uniqueClients}`,
    `• *Mensajes respondidos por el asistente:* ${metrics.assistantReplies}`,
    `• *Comprobantes validados:* ${metrics.receiptCount} (${totals})`,
    `• *Derivaciones a atención humana:* ${metrics.handoffs}`,
  ].join("\n");
}

export function buildDailyReportPayload({
  to,
  metrics,
  dateLabel,
  templateName,
  templateLanguage,
}: {
  to: string;
  metrics: DailyReportMetrics;
  dateLabel: string;
  templateName?: string;
  templateLanguage?: string;
}) {
  if (templateName && templatePattern.test(templateName)) {
    return {
      messaging_product: "whatsapp",
      recipient_type: "individual",
      to,
      type: "template",
      template: {
        name: templateName,
        language: { code: templateLanguage || "es_MX" },
        components: [
          {
            type: "body",
            parameters: [
              { type: "text", text: dateLabel },
              { type: "text", text: String(metrics.uniqueClients) },
              { type: "text", text: String(metrics.assistantReplies) },
              {
                type: "text",
                text: `${metrics.receiptCount} (${formatTotalsSummary(metrics.totalsByCurrency)})`,
              },
              { type: "text", text: String(metrics.handoffs) },
            ],
          },
        ],
      },
    };
  }
  return {
    messaging_product: "whatsapp",
    recipient_type: "individual",
    to,
    type: "text",
    text: { preview_url: false, body: formatDailyReportMessage(metrics, dateLabel) },
  };
}

function isWindowError(error: unknown): boolean {
  const err = error as {
    response?: { data?: { error?: { code?: number; message?: string } } };
  };
  const code = err?.response?.data?.error?.code;
  const message = err?.response?.data?.error?.message ?? "";
  return code === 131047 || /re-engagement|24[- ]?hour/i.test(message);
}

export function createDailyReportService({
  pool,
  config,
  http,
  decryptToken,
  logger = console,
  now = () => new Date(),
}: {
  pool: Queryable;
  config: {
    graphVersion: string;
    encryptionKey: string;
    assistant?: { companyId: string } | null;
    dailyReport: DailyReportConfig;
  };
  http: HttpClient;
  decryptToken: (ciphertext: string, key: string) => string;
  logger?: Logger;
  now?: () => Date;
}) {
  async function listTargets(companyId?: string): Promise<DailyReportTarget[]> {
    const fallbackCompanyId = config.assistant?.companyId ?? null;
    const { rows } = await pool.query<DailyReportTarget>(
      `select company_id,whatsapp_phone_id,whatsapp_token_oficial,timezone,
              owner_whatsapp_number,daily_report_hour,daily_report_template_name
       from whatsapp_cloud.companies
       where connection_state='CONNECTED' and status_pago='ACTIVO'
         and whatsapp_token_oficial is not null
         and whatsapp_phone_id is not null
         and (token_expires_at is null or token_expires_at>now())
         and ($1::uuid is null or company_id=$1::uuid)
         and (owner_whatsapp_number is not null or ($2::uuid is not null and company_id=$2::uuid))`,
      [companyId ?? null, fallbackCompanyId],
    );
    return rows;
  }

  async function collectMetrics(
    companyId: string,
    windowStart: Date,
    windowEnd: Date,
  ): Promise<DailyReportMetrics> {
    const [chatRes, receiptsRes, handoffRes] = await Promise.all([
      pool.query<{ unique_clients: string; assistant_replies: string }>(
        `select
           count(distinct phone_number) filter (where role='user') as unique_clients,
           count(*) filter (where role='model' and state='sent') as assistant_replies
         from whatsapp_cloud.whatsapp_chat_history
         where company_id=$1 and created_at>=$2 and created_at<$3`,
        [companyId, windowStart.toISOString(), windowEnd.toISOString()],
      ),
      pool.query<{ currency: string; total_count: string; total_amount: string }>(
        `select upper(coalesce(currency,'USD')) as currency,
                count(*) as total_count,
                coalesce(sum(amount),0) as total_amount
         from whatsapp_cloud.payment_receipts
         where company_id=$1 and created_at>=$2 and created_at<$3
         group by upper(coalesce(currency,'USD'))`,
        [companyId, windowStart.toISOString(), windowEnd.toISOString()],
      ),
      pool.query<{ handoffs: string }>(
        `select count(*) as handoffs
         from whatsapp_cloud.whatsapp_handoff
         where company_id=$1 and ${activeHandoffFilter}
           and updated_at>=$2 and updated_at<$3`,
        [companyId, windowStart.toISOString(), windowEnd.toISOString()],
      ),
    ]);

    const totalsByCurrency: Record<string, number> = { USD: 0, VES: 0, MXN: 0 };
    let receiptCount = 0;
    for (const row of receiptsRes.rows) {
      const count = Number(row.total_count) || 0;
      const amount = Number(row.total_amount) || 0;
      receiptCount += count;
      totalsByCurrency[row.currency] = (totalsByCurrency[row.currency] ?? 0) + amount;
    }

    return {
      uniqueClients: Number(chatRes.rows[0]?.unique_clients) || 0,
      assistantReplies: Number(chatRes.rows[0]?.assistant_replies) || 0,
      receiptCount,
      totalsByCurrency,
      handoffs: Number(handoffRes.rows[0]?.handoffs) || 0,
    };
  }

  async function sendForTarget(
    target: DailyReportTarget,
    options: { force?: boolean; currentTime?: Date } = {},
  ) {
    const current = options.currentTime ?? now();
    const rawOwner = (target.owner_whatsapp_number || config.dailyReport.ownerNumber || "").replace(
      /[^\d]/g,
      "",
    );
    if (!phonePattern.test(rawOwner)) {
      return { companyId: target.company_id, status: "skipped", reason: "missing_owner_number" };
    }
    const tz =
      target.timezone && isValidTimeZone(target.timezone)
        ? target.timezone
        : config.dailyReport.timezone;
    const reportHour =
      target.daily_report_hour && hourPattern.test(target.daily_report_hour)
        ? target.daily_report_hour
        : config.dailyReport.reportHour;
    const clock = localClock(current, tz);

    if (!options.force) {
      if (clock.time < reportHour) {
        return { companyId: target.company_id, status: "skipped", reason: "before_scheduled_hour" };
      }
      const claimed = await pool.query<{ company_id: string }>(
        `insert into whatsapp_cloud.daily_report_runs(company_id,report_date,status)
         values($1,$2,'sending')
         on conflict(company_id,report_date) do nothing
         returning company_id`,
        [target.company_id, clock.date],
      );
      if (!claimed.rows.length) {
        return { companyId: target.company_id, status: "skipped", reason: "already_sent" };
      }
    } else {
      await pool.query(
        `insert into whatsapp_cloud.daily_report_runs(company_id,report_date,status)
         values($1,$2,'sending')
         on conflict(company_id,report_date) do update set status='sending',updated_at=now()`,
        [target.company_id, clock.date],
      );
    }

    const windowStart = new Date(current.getTime() - 24 * 60 * 60 * 1000);
    const metrics = await collectMetrics(target.company_id, windowStart, current);
    const templateName =
      target.daily_report_template_name?.trim() || config.dailyReport.templateName || "";
    const payload = buildDailyReportPayload({
      to: rawOwner,
      metrics,
      dateLabel: clock.date,
      templateName: templateName || undefined,
      templateLanguage: config.dailyReport.templateLanguage,
    });

    const token = decryptToken(target.whatsapp_token_oficial, config.encryptionKey);
    try {
      const response = await http.post(
        `https://graph.facebook.com/${config.graphVersion}/${target.whatsapp_phone_id}/messages`,
        payload,
        {
          headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          signal: AbortSignal.timeout(10_000),
          maxRedirects: 0,
        },
      );
      const messageId = response?.data?.messages?.[0]?.id ?? null;
      await pool.query(
        `update whatsapp_cloud.daily_report_runs
         set status='sent',meta_message_id=$3,metrics=$4::jsonb,sent_at=now(),updated_at=now()
         where company_id=$1 and report_date=$2`,
        [target.company_id, clock.date, messageId, JSON.stringify(metrics)],
      );
      logger.info?.("[daily-report] Reporte diario enviado.", {
        companyId: target.company_id,
        reportDate: clock.date,
        usedTemplate: Boolean(templateName),
        messageId,
      });
      return {
        companyId: target.company_id,
        status: "sent",
        reportDate: clock.date,
        usedTemplate: Boolean(templateName),
        messageId,
        metrics,
      };
    } catch (error) {
      const windowClosed = !templateName && isWindowError(error);
      const errDetail = error as { response?: { status?: number; data?: { error?: { code?: number } } } };
      logger.error?.(
        windowClosed
          ? "[daily-report] No se pudo enviar por texto fuera de la ventana de 24 horas; configura DAILY_REPORT_TEMPLATE_NAME."
          : "[daily-report] Error al enviar el reporte diario.",
        {
          companyId: target.company_id,
          reportDate: clock.date,
          httpStatus: errDetail?.response?.status,
          metaCode: errDetail?.response?.data?.error?.code,
        },
      );
      await pool.query(
        `update whatsapp_cloud.daily_report_runs
         set status='failed',metrics=$3::jsonb,updated_at=now()
         where company_id=$1 and report_date=$2`,
        [target.company_id, clock.date, JSON.stringify(metrics)],
      );
      return {
        companyId: target.company_id,
        status: "failed",
        reason: windowClosed ? "outside_24h_window" : "send_failed",
        reportDate: clock.date,
        metrics,
      };
    }
  }

  async function runTick(options: { companyId?: string; force?: boolean; currentTime?: Date } = {}) {
    const targets = await listTargets(options.companyId);
    const results = [];
    for (const target of targets) {
      results.push(await sendForTarget(target, options));
    }
    return results;
  }

  function startScheduler(intervalMs = 60_000) {
    let stopped = false;
    let active: Promise<unknown> | null = null;
    const run = () => {
      if (stopped || active) return;
      active = runTick()
        .catch((error) => {
          logger.error?.("[daily-report] Error en el planificador.", {
            message: error instanceof Error ? error.message : String(error),
          });
        })
        .finally(() => {
          active = null;
        });
    };
    const timer = setInterval(run, intervalMs);
    timer.unref();
    return async () => {
      stopped = true;
      clearInterval(timer);
      await active;
    };
  }

  return { listTargets, collectMetrics, sendForTarget, runTick, startScheduler };
}
