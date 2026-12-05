-- Actualiza las tarifas de Binance después de instalar reservation-assistant.sql.
insert into whatsapp_cloud.saas_knowledge_base (section_key, title, content, is_active)
values
  ('pago_binance', 'Binance', 'Binance ID: 516102184', true),
  ('tarifas_binance', 'Tarifas mensuales para Binance',
   'Plan Esencial: $599 MXN / $30 USDT al mes. Instalación gratis.' || chr(10) ||
   'Plan Pro con Agente de IA: $899 MXN / $45 USDT al mes. Instalación gratis.', true)
on conflict (section_key) do update
set title = excluded.title, content = excluded.content, is_active = excluded.is_active;
