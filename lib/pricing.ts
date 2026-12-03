// Importes de presentación. La activación del plan depende de un pago validado en backend.
export const pricing = {
  currency: "MXN",
  period: "mes",
} as const;

const essentialFeatures = [
  "Agenda y directorio de clientes",
  "Confirmaciones y recordatorios por WhatsApp",
  "Hasta 600 citas con avisos y 1,200 mensajes automáticos al mes",
] as const;

export const commercialPlans = [
  {
    id: "esencial",
    name: "Esencial",
    monthlyAmount: 599,
    features: essentialFeatures,
  },
  {
    id: "pro",
    name: "Pro con Agente de IA",
    monthlyAmount: 899,
    features: [
      "Todo lo de Esencial",
      "Asistente configurado con los precios, servicios y horarios de tu negocio",
      "Respuestas a las preguntas frecuentes de tus clientes por WhatsApp",
    ],
  },
] as const;
