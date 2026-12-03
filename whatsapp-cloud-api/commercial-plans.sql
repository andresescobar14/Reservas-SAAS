-- PostgreSQL 17+. Ejecutar después de publicar el backend con el catálogo actualizado.
begin;

alter table whatsapp_cloud.companies
  alter column limite_mensajes set expression as (
    case plan_actual when 'TRIAL' then 35 when 'PRO' then 1200 when 'PREMIUM' then 2500 end
  ),
  alter column precio_mxn set expression as (
    case plan_actual when 'TRIAL' then 0 when 'PRO' then 599 when 'PREMIUM' then 899 end
  );

commit;
