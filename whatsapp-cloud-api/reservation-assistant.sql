-- Instalación del asistente para bases nuevas. La información comercial se administra en Supabase.
begin;

create table if not exists whatsapp_cloud.saas_knowledge_base (
  section_key text primary key,
  title text not null check (length(title) between 1 and 160),
  content text not null check (length(content) between 1 and 4000),
  is_active boolean not null default true
);

create table if not exists whatsapp_cloud.whatsapp_chat_history (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null,
  phone_id text not null,
  conversation_id uuid not null,
  phone_number text not null check (phone_number ~ '^[a-f0-9]{64}$'),
  role text not null check (role in ('user', 'model')),
  content text not null check (content like 'v1.%'),
  message_id text not null check (message_id like 'wamid.%'),
  created_at timestamptz not null default clock_timestamp(),
  received_at timestamptz not null,
  state text not null check (state in ('pending', 'generating', 'sending', 'sent', 'skipped', 'failed', 'unknown')),
  lease_id uuid,
  lease_until timestamptz,
  attempts integer not null default 0,
  unique (company_id, phone_id, message_id),
  foreign key (company_id, conversation_id) references whatsapp_cloud.chat_conversations(company_id, id) on delete cascade
);

create index if not exists assistant_jobs_ready
  on whatsapp_cloud.whatsapp_chat_history(company_id, phone_id, created_at, id)
  where state in ('pending', 'generating', 'sending');

create table if not exists whatsapp_cloud.whatsapp_handoff (
  company_id uuid not null references whatsapp_cloud.companies(company_id) on delete cascade,
  phone_id text not null,
  phone_number text not null check (phone_number ~ '^[a-f0-9]{64}$'),
  human_mode boolean not null default false,
  reason text,
  updated_at timestamptz not null default now(),
  primary key (company_id, phone_id, phone_number)
);

alter table whatsapp_cloud.saas_knowledge_base enable row level security;
alter table whatsapp_cloud.whatsapp_chat_history enable row level security;
alter table whatsapp_cloud.whatsapp_handoff enable row level security;
revoke all on whatsapp_cloud.saas_knowledge_base, whatsapp_cloud.whatsapp_chat_history, whatsapp_cloud.whatsapp_handoff from public, anon, authenticated;
grant select on whatsapp_cloud.saas_knowledge_base to reserva_whatsapp;
grant select, insert, update on whatsapp_cloud.whatsapp_chat_history, whatsapp_cloud.whatsapp_handoff to reserva_whatsapp;

drop policy if exists assistant_runtime on whatsapp_cloud.saas_knowledge_base;
create policy assistant_runtime on whatsapp_cloud.saas_knowledge_base for select to reserva_whatsapp using (true);
drop policy if exists assistant_runtime on whatsapp_cloud.whatsapp_chat_history;
create policy assistant_runtime on whatsapp_cloud.whatsapp_chat_history for all to reserva_whatsapp using (true) with check (true);
drop policy if exists assistant_runtime on whatsapp_cloud.whatsapp_handoff;
create policy assistant_runtime on whatsapp_cloud.whatsapp_handoff for all to reserva_whatsapp using (true) with check (true);

commit;
