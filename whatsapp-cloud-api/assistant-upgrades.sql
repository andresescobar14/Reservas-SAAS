-- Migración idempotente para comprobantes validados, llave por negocio y control del reporte diario.
begin;

alter table whatsapp_cloud.companies
  add column if not exists ai_api_key_encrypted text,
  add column if not exists owner_whatsapp_number text,
  add column if not exists daily_report_hour text,
  add column if not exists daily_report_template_name text;

create table if not exists whatsapp_cloud.payment_receipts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references whatsapp_cloud.companies(company_id) on delete cascade,
  phone_id text not null,
  conversation_id uuid not null,
  phone_number text not null check (phone_number ~ '^[a-f0-9]{64}$'),
  message_id text not null check (message_id like 'wamid.%'),
  tier smallint not null check (tier in (1, 2)),
  method text,
  amount numeric(18, 2) not null check (amount > 0),
  currency text not null default 'USD',
  reference text not null,
  receipt_date text,
  plan text,
  model text,
  created_at timestamptz not null default now(),
  unique (company_id, phone_id, message_id),
  foreign key (company_id, conversation_id)
    references whatsapp_cloud.chat_conversations(company_id, id) on delete cascade
);

create index if not exists payment_receipts_company_created_idx
  on whatsapp_cloud.payment_receipts(company_id, created_at desc);

create table if not exists whatsapp_cloud.daily_report_runs (
  company_id uuid not null references whatsapp_cloud.companies(company_id) on delete cascade,
  report_date date not null,
  status text not null check (status in ('sending', 'sent', 'failed')),
  meta_message_id text,
  metrics jsonb not null default '{}'::jsonb,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (company_id, report_date)
);

alter table whatsapp_cloud.payment_receipts enable row level security;
alter table whatsapp_cloud.daily_report_runs enable row level security;

revoke all on whatsapp_cloud.payment_receipts, whatsapp_cloud.daily_report_runs
  from public, anon, authenticated;

grant select, insert, update on whatsapp_cloud.payment_receipts, whatsapp_cloud.daily_report_runs
  to reserva_whatsapp;
grant update(content) on whatsapp_cloud.whatsapp_chat_history to reserva_whatsapp;

drop policy if exists assistant_receipts_runtime on whatsapp_cloud.payment_receipts;
create policy assistant_receipts_runtime on whatsapp_cloud.payment_receipts
  for all to reserva_whatsapp using (true) with check (true);

drop policy if exists daily_report_runs_runtime on whatsapp_cloud.daily_report_runs;
create policy daily_report_runs_runtime on whatsapp_cloud.daily_report_runs
  for all to reserva_whatsapp using (true) with check (true);

commit;
