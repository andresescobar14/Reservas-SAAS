-- Ejecutar en el editor SQL de Supabase después de reservation-assistant.sql.
-- Completar los destinos de cobro aprobados solo en el editor privado.
begin;

insert into whatsapp_cloud.saas_knowledge_base (section_key, title, content, is_active)
values (
  'metodos_de_pago',
  'Métodos de pago oficiales',
  'Pago Móvil en Venezuela (Banesco), transferencia bancaria en México (Banorte), PayPal y Binance.',
  true
)
on conflict (section_key) do update set
  title = excluded.title,
  content = excluded.content,
  is_active = excluded.is_active;

-- Sustituir los null por el texto que el titular apruebe para compartir por WhatsApp.
-- Mantener un null omite esa fila y conserva la configuración existente del método.
with approved_details(section_key, title, content) as (
  values
    ('pago_movil_ve', 'Pago Móvil (Venezuela)', null::text), -- Banco, teléfono y cédula aprobados
    ('pago_clabe_mx', 'Transferencia bancaria en México', null::text), -- Banco, titular y CLABE aprobados
    ('pago_paypal', 'PayPal', null::text), -- Enlace de cobro aprobado
    ('pago_binance', 'Binance', null::text) -- Identificador comercial aprobado
)
insert into whatsapp_cloud.saas_knowledge_base (section_key, title, content, is_active)
select section_key, title, btrim(content), true from approved_details
where nullif(btrim(content), '') is not null
on conflict (section_key) do update set
  title = excluded.title,
  content = excluded.content,
  is_active = excluded.is_active;

commit;
