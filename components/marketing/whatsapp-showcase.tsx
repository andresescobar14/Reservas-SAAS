"use client";

import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  BellRing,
  Bot,
  CalendarCheck2,
  CheckCheck,
  Clock3,
  MessageCircle,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { fadeUp, revealViewport } from "@/components/marketing/motion";

type ScenarioId = "ai" | "confirmation" | "reminder";

type ChatMessage = {
  from: "client" | "business";
  text: string;
  time: string;
  buttons?: string[];
};

const scenarios: {
  id: ScenarioId;
  Icon: typeof Bot;
  badge: string;
  title: string;
  description: string;
  syncStatus: string;
  messages: ChatMessage[];
}[] = [
  {
    id: "ai",
    Icon: Bot,
    badge: "Plan Pro · IA 24/7",
    title: "Agente de IA entrenado con tu negocio",
    description:
      "Responde precios, servicios, ubicación y horarios a cualquier hora, y guía al cliente directo a tu enlace de reservas.",
    syncStatus: "Atención automática activa · < 3 s",
    messages: [
      {
        from: "client",
        text: "Hola, ¿tienen espacio mañana en la tarde para corte y barba? ¿Cuánto cuesta?",
        time: "21:14",
      },
      {
        from: "business",
        text: "¡Hola! Sí, el servicio de *Corte y barba* cuesta *$280* y dura 45 min. Mañana tenemos disponibilidad a las *16:00* y *17:30*.",
        time: "21:14",
      },
      {
        from: "business",
        text: "Puedes apartar tu horario sin crear cuenta aquí:\nreservas.codesc/barberia-norte",
        time: "21:14",
      },
      {
        from: "client",
        text: "¡Genial, ya reservé a las 16:00!",
        time: "21:15",
      },
    ],
  },
  {
    id: "confirmation",
    Icon: CalendarCheck2,
    badge: "Al instante",
    title: "Confirmación automática al reservar",
    description:
      "En cuanto el cliente elige su horario desde tu enlace web, recibe la confirmación oficial por WhatsApp.",
    syncStatus: "Sincronizado con tu calendario",
    messages: [
      {
        from: "business",
        text: "¡Hola, Ana! Tu cita en *Estudio Bienestar* quedó registrada para el *miércoles 21 a las 10:00*.",
        time: "14:02",
        buttons: ["Confirmar cita", "Cambiar horario"],
      },
      {
        from: "client",
        text: "Confirmar cita",
        time: "14:03",
      },
      {
        from: "business",
        text: "Perfecto, tu asistencia quedó confirmada en agenda. ¡Te esperamos!",
        time: "14:03",
      },
    ],
  },
  {
    id: "reminder",
    Icon: BellRing,
    badge: "Menos inasistencias",
    title: "Recordatorios antes de cada cita",
    description:
      "Envía avisos puntuales en horario respetuoso (08:00 a 20:00) para reducir ausencias sin escribir manualmente.",
    syncStatus: "Enviado automáticamente 24 h antes",
    messages: [
      {
        from: "business",
        text: "Hola, Carlos. Te recordamos tu cita de *Seguimiento* mañana a las *09:30*. ¿Confirmas tu asistencia?",
        time: "09:30",
        buttons: ["Sí, asistiré", "Reprogramar"],
      },
      {
        from: "client",
        text: "Sí, asistiré",
        time: "09:34",
      },
      {
        from: "business",
        text: "¡Excelente! Nos vemos mañana a las 09:30.",
        time: "09:34",
      },
    ],
  },
];

export function WhatsAppShowcase() {
  const [selectedId, setSelectedId] = useState<ScenarioId>("ai");
  const current = scenarios.find((item) => item.id === selectedId) ?? scenarios[0];

  return (
    <section
      id="whatsapp-ia"
      aria-labelledby="whatsapp-ia-title"
      className="relative mx-auto max-w-[1200px] scroll-mt-10 px-5 py-24 sm:px-8 lg:py-32"
    >
      <div className="aurora-divider absolute inset-x-8 top-0" aria-hidden="true" />
      <motion.div
        variants={fadeUp}
        initial="hidden"
        whileInView="visible"
        viewport={revealViewport}
        className="mx-auto max-w-2xl text-center"
      >
        <p className="eyebrow">WHATSAPP CLOUD API + AGENTE IA</p>
        <h2 id="whatsapp-ia-title" className="landing-heading mt-4">
          Atiende, confirma y recuerda.
          <br />
          <span className="landing-accent-text">Incluso mientras descansas.</span>
        </h2>
        <p className="mt-6 text-lg leading-8 text-slate-600">
          Conectado a la API oficial de WhatsApp Cloud de Meta. Tus clientes reciben respuestas
          claras y avisos a tiempo desde el número de tu negocio.
        </p>
      </motion.div>

      <div className="mt-14 grid items-stretch gap-8 lg:mt-16 lg:grid-cols-[1fr_1.05fr]">
        <div className="flex flex-col justify-center gap-3.5" role="tablist" aria-label="Flujos de WhatsApp">
          {scenarios.map(({ id, Icon, badge, title, description }) => {
            const active = id === selectedId;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setSelectedId(id)}
                className={`group relative rounded-2xl border p-6 text-left transition-all duration-200 ${
                  active
                    ? "rim-card border-emerald-400/70 shadow-md"
                    : "border-slate-200/80 bg-white/70 hover:border-emerald-300/70 hover:bg-white"
                }`}
              >
                <div className="flex items-start gap-4">
                  <span
                    className={`flex size-11 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                      active
                        ? "border-emerald-400/40 bg-primary text-pure shadow-sm"
                        : "border-emerald-200/70 bg-emerald-50 text-emerald-700 group-hover:bg-emerald-100"
                    }`}
                  >
                    <Icon size={21} strokeWidth={1.7} aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-800">
                      {badge}
                    </span>
                    <h3 className="mt-2.5 text-lg font-medium tracking-tight text-slate-900">
                      {title}
                    </h3>
                    <p className="mt-1.5 text-sm leading-6 text-slate-600">{description}</p>
                  </div>
                </div>
              </button>
            );
          })}

          <div className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2 px-2 text-xs font-medium text-slate-500">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck size={15} className="text-emerald-600" aria-hidden="true" />
              API oficial de Meta
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Clock3 size={15} className="text-emerald-600" aria-hidden="true" />
              Respuestas 24/7 sin pausas
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Sparkles size={15} className="text-emerald-600" aria-hidden="true" />
              Derivación a humano cuando la pidan
            </span>
          </div>
        </div>

        <motion.div
          variants={fadeUp}
          initial="hidden"
          whileInView="visible"
          viewport={revealViewport}
          className="landing-preview-frame flex flex-col rounded-2xl p-2.5 sm:p-3.5"
        >
          <div className="flex flex-1 flex-col overflow-hidden rounded-xl border border-slate-200/80 bg-white">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 bg-white px-4 py-3.5 sm:px-5">
              <div className="flex items-center gap-3">
                <div className="relative flex size-10 items-center justify-center rounded-full bg-primary text-pure shadow-sm">
                  <MessageCircle size={19} strokeWidth={2} aria-hidden="true" />
                  <span className="pulse-dot absolute right-0 bottom-0 size-2.5 rounded-full border-2 border-white bg-emerald-400" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900">Reservas · Tu Negocio</p>
                  <p className="text-xs text-emerald-700">Cuenta oficial · En línea</p>
                </div>
              </div>
              <span className="hidden items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50 px-3 py-1 text-[11px] font-medium text-emerald-800 sm:inline-flex">
                <Sparkles size={12} aria-hidden="true" />
                {current.badge}
              </span>
            </div>

            <div className="wa-chat-surface flex flex-1 flex-col justify-between p-4 sm:p-5">
              <AnimatePresence mode="wait">
                <motion.div
                  key={current.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                  className="space-y-3"
                >
                  {current.messages.map((message, index) => {
                    const isBusiness = message.from === "business";
                    return (
                      <motion.div
                        key={`${current.id}-${index}`}
                        initial={{ opacity: 0, y: 8, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        transition={{ delay: index * 0.08, duration: 0.3 }}
                        className={`flex flex-col ${isBusiness ? "items-end" : "items-start"}`}
                      >
                        <div
                          className={`max-w-[86%] rounded-2xl px-3.5 py-2.5 text-sm leading-6 shadow-xs ${
                            isBusiness
                              ? "wa-bubble-out rounded-tr-sm"
                              : "wa-bubble-in rounded-tl-sm"
                          }`}
                        >
                          <p className="whitespace-pre-line">{message.text}</p>
                          <div className="mt-1 flex items-center justify-end gap-1 text-[10px] opacity-70">
                            <span>{message.time}</span>
                            {isBusiness && <CheckCheck size={13} aria-hidden="true" />}
                          </div>
                        </div>
                        {message.buttons && (
                          <div className="mt-1.5 flex flex-wrap justify-end gap-1.5">
                            {message.buttons.map((label) => (
                              <span
                                key={label}
                                className="rounded-lg border border-emerald-300/60 bg-white px-3 py-1 text-xs font-medium text-emerald-700 shadow-xs"
                              >
                                {label}
                              </span>
                            ))}
                          </div>
                        )}
                      </motion.div>
                    );
                  })}
                </motion.div>
              </AnimatePresence>

              <div className="mt-5 flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white/95 px-3.5 py-2.5 text-xs backdrop-blur">
                <span className="flex items-center gap-2 font-medium text-slate-700">
                  <span className="size-2 rounded-full bg-emerald-500" />
                  {current.syncStatus}
                </span>
                <span className="font-mono text-[11px] text-emerald-700">API v26</span>
              </div>
            </div>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
