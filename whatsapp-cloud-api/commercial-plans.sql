-- Actualiza los planes de instalaciones existentes en PostgreSQL 17.
begin;

alter table whatsapp_cloud.companies
  alter column limite_mensajes set expression as (
    case plan_actual when 'TRIAL' then 35 when 'PRO' then 1200 when 'PREMIUM' then 1200 end
  ),
  alter column precio_mxn set expression as (
    case plan_actual when 'TRIAL' then 0 when 'PRO' then 599 when 'PREMIUM' then 899 end
  );

create index if not exists cloud_outbox_appointment_quota on whatsapp_cloud.outbox(company_id,period,reservation_id)
  where state <> 'failed';

commit;
