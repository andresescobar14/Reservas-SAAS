import commercialPlans from "../whatsapp-cloud-api/commercial-plans.json";

const counts = new Intl.NumberFormat("es-MX");

export const pricing = {
  currency: "MXN",
  period: "mes",
  installation: "Instalación gratis",
  plans: (["PRO", "PREMIUM"] as const).map((id) => {
    const plan = commercialPlans[id];
    return {
      id,
      ...plan,
      features: [
        "Panel web para agendar y gestionar citas",
        "Confirmación automática por WhatsApp al agendar",
        "Recordatorio automático por WhatsApp 24 h o 1 h antes",
        `Hasta ${counts.format(plan.appointmentLimit)} citas con avisos y ${counts.format(plan.limit)} mensajes automáticos al mes`,
        ...(id === "PREMIUM"
          ? [
              "Agente de IA para atender por WhatsApp 24/7 con tus precios, servicios, horarios y preguntas frecuentes",
            ]
          : []),
      ],
    };
  }),
} as const;
