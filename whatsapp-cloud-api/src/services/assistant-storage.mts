import { randomUUID } from "node:crypto";

interface Queryable {
  query<Row = never>(statement: string, params?: readonly unknown[]): Promise<{ rows: Row[] }>;
}

export interface AssistantScope {
  companyId: string;
  phoneId: string;
  businessPhone: string;
}

export interface AssistantJob {
  id: string;
  conversation_id: string;
  phone_number: string;
  message_id: string;
  received_at: Date | string;
  created_at: Date | string;
  content: string;
  lease_id: string;
}

export interface KnowledgeSection {
  section_key: string;
  title: string;
  content: string;
}

interface HistoryRow {
  role: "user" | "model";
  content: string;
}

interface IncomingText {
  phoneId: string;
  phone: string | null;
  messageId: string;
  sentAt: string;
  body: string;
  sourceType: string | null;
}

export type JobResult = "sent" | "skipped" | "failed" | "unknown";

export function createAssistantStorage({
  pool,
  tx,
  scope,
  encode,
  decode,
}: {
  pool: Queryable;
  tx: <T>(run: (client: Queryable) => Promise<T>) => Promise<T>;
  scope: AssistantScope;
  encode: (text: string) => string;
  decode: (text: string) => string;
}) {
  const { companyId, phoneId, businessPhone } = scope;
  const account = [companyId, phoneId];

  return {
    async health() {
      await pool.query(`select k.section_key, h.id, m.human_mode
        from whatsapp_cloud.saas_knowledge_base k
        cross join whatsapp_cloud.whatsapp_chat_history h
        cross join whatsapp_cloud.whatsapp_handoff m limit 0`);
    },

    async ownerForSender(): Promise<string | undefined> {
      const { rows } = await pool.query<{ owner_id: string }>(
        `select c.owner_id
        from whatsapp_cloud.companies w join public.companies c on c.id=w.company_id
        where w.company_id=$1 and w.whatsapp_phone_id=$2 and w.connection_state='CONNECTED'
          and regexp_replace(w.display_phone, '[^0-9]', '', 'g')=$3`,
        [...account, businessPhone],
      );
      return rows[0]?.owner_id;
    },

    async enqueue(
      client: Queryable,
      event: IncomingText,
      conversation: {
        id: string;
        company_id: string;
        peer_hash: string;
      },
    ): Promise<boolean> {
      const text = event.body.trim();
      if (
        event.sourceType !== "text" ||
        !event.phone ||
        event.phone === businessPhone ||
        !text ||
        event.phoneId !== phoneId ||
        conversation.company_id !== companyId ||
        Date.parse(event.sentAt) <= Date.now() - 86_400_000
      )
        return false;

      const result = await client.query<{ id: string }>(
        `insert into whatsapp_cloud.whatsapp_chat_history
        (company_id, phone_id, phone_number, conversation_id, role, content, message_id, received_at, state)
        select $1, $2, $3, $4, 'user', $5, $6, $7, 'pending'
        where not exists (select 1 from whatsapp_cloud.whatsapp_handoff
          where company_id=$1 and phone_id=$2 and phone_number=$3 and human_mode)
        on conflict (company_id, phone_id, message_id) do nothing returning id`,
        [
          ...account,
          conversation.peer_hash,
          conversation.id,
          encode(text),
          event.messageId,
          event.sentAt,
        ],
      );
      return result.rows.length > 0;
    },

    async claim(): Promise<AssistantJob | undefined> {
      return tx(async (client) => {
        await client.query(
          `update whatsapp_cloud.whatsapp_chat_history
          set state=case when state='sending' then 'unknown'
            when received_at<=now()-interval '24 hours' then 'skipped' else 'failed' end,
            lease_id=null,lease_until=null
          where company_id=$1 and phone_id=$2 and
            ((state='sending' and lease_until<=now()) or
            (state='generating' and lease_until<=now() and (attempts>=3 or received_at<=now()-interval '24 hours')) or
            (state='pending' and received_at<=now()-interval '24 hours'))`,
          account,
        );
        const { rows } = await client.query<AssistantJob>(
          `with next_job as (
          select h.id from whatsapp_cloud.whatsapp_chat_history h
          where h.company_id=$1 and h.phone_id=$2 and h.received_at>now()-interval '24 hours'
            and (h.state='pending' or (h.state='generating' and h.lease_until<=now()))
            and not exists (select 1 from whatsapp_cloud.whatsapp_chat_history p
              where p.company_id=h.company_id and p.phone_id=h.phone_id and p.phone_number=h.phone_number
                and p.state in ('pending','generating','sending') and (p.created_at,p.id)<(h.created_at,h.id))
          order by h.created_at,h.id limit 1 for update of h skip locked
        ) update whatsapp_cloud.whatsapp_chat_history h
          set state='generating',lease_id=$3,lease_until=now()+interval '30 seconds',attempts=h.attempts+1
          from next_job where h.id=next_job.id returning h.*`,
          [...account, randomUUID()],
        );
        return rows[0];
      });
    },

    async inHumanMode(job: AssistantJob): Promise<boolean> {
      const { rows } = await pool.query<{ human_mode: boolean }>(
        `select human_mode
        from whatsapp_cloud.whatsapp_handoff where company_id=$1 and phone_id=$2 and phone_number=$3`,
        [...account, job.phone_number],
      );
      return rows[0]?.human_mode === true;
    },

    async context(job: AssistantJob) {
      const [knowledge, history] = await Promise.all([
        pool.query<KnowledgeSection>(`select section_key,title,content
          from whatsapp_cloud.saas_knowledge_base where is_active order by section_key`),
        pool.query<HistoryRow>(
          `select role,content from whatsapp_cloud.whatsapp_chat_history
          where company_id=$1 and phone_id=$2 and phone_number=$3 and
            ((role='model' and state='sent') or (role='user' and (created_at,id)<($4::timestamptz,$5::uuid)))
          order by created_at desc,id desc limit 5`,
          [...account, job.phone_number, job.created_at, job.id],
        ),
      ]);
      return {
        knowledge: knowledge.rows,
        history: [...history.rows.reverse(), { role: "user" as const, content: job.content }].map(
          ({ role, content }) => ({ role, content: decode(content) }),
        ),
      };
    },

    async beginSend(job: AssistantJob, handoff: boolean): Promise<boolean> {
      return tx(async (client) => {
        const { rows } = await client.query(
          `update whatsapp_cloud.whatsapp_chat_history h
          set state='sending', lease_until=now()+interval '45 seconds'
          where h.id=$1 and h.lease_id=$2 and h.company_id=$3 and h.phone_id=$4
            and h.state='generating' and h.lease_until>now() and h.received_at>now()-interval '24 hours'
            and not exists (select 1 from whatsapp_cloud.whatsapp_handoff m
              where m.company_id=h.company_id and m.phone_id=h.phone_id and m.phone_number=h.phone_number
                and m.human_mode) returning id`,
          [job.id, job.lease_id, ...account],
        );
        if (!rows.length) return false;
        if (handoff)
          await client.query(
            `insert into whatsapp_cloud.whatsapp_handoff
          (company_id, phone_id, phone_number, human_mode, reason)
          values($1,$2,$3,true,'customer-request') on conflict(company_id,phone_id,phone_number)
          do update set human_mode=true,reason=excluded.reason,updated_at=now()`,
            [...account, job.phone_number],
          );
        return true;
      });
    },

    async finish(job: AssistantJob, state: JobResult, reply?: { text: string; messageId: string }) {
      await tx(async (client) => {
        const { rows } = await client.query(
          `update whatsapp_cloud.whatsapp_chat_history
          set state=$3,lease_id=null,lease_until=null where id=$1 and lease_id=$2
          and company_id=$4 and phone_id=$5 and state in ('generating','sending') returning id`,
          [job.id, job.lease_id, state, ...account],
        );
        if (rows.length && state === "sent" && reply)
          await client.query(
            `insert into
          whatsapp_cloud.whatsapp_chat_history
          (company_id,phone_id,phone_number,conversation_id,role,content,message_id,received_at,state)
          values($1,$2,$3,$4,'model',$5,$6,now(),'sent')
          on conflict (company_id,phone_id,message_id) do nothing`,
            [
              ...account,
              job.phone_number,
              job.conversation_id,
              encode(reply.text),
              reply.messageId,
            ],
          );
      });
    },
  };
}

export type AssistantStorage = ReturnType<typeof createAssistantStorage>;
