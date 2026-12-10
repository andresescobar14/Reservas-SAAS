"use client";

import { useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import {
  BellRing,
  Bot,
  CalendarCheck2,
  CheckCheck,
  Clock3,
  MessageCircle,
  RotateCcw,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { ScrollReveal } from "@/components/marketing/motion";

type ScenarioId = "ai" | "confirmation" | "reminder";

type ChatMessage = {
  from: "client" | "business";
  text: string;
  time: string;
  buttons?: { label: string; botReply: string }[];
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
        text: "¡Hola! Sí, el servicio de *Corte y barba* cuesta *$280* y dura 45 min. Mañana tenemos espacio a las *16:00* y *17:30*.",
        time: "21:14",
      },
      {
        from: "business",
        text: "Puedes apartar tu horario sin crear cuenta aquí:\nreservas.codesc/barberia-norte",
        time: "21:14",
        buttons: [
          {
            label: "Apartar 16:00",
            botReply: "¡Listo! Tu horario de las *16:00* quedó apartado. Te enviaremos recordatorio 24 h antes.",
          },
          {
            label: "Ver ubicación",
            botReply: "Estamos en Av. Reforma 245, local 4 (estacionamiento gratis). ¡Te esperamos!",
          },
        ],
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
        buttons: [
          {
            label: "Confirmar cita",
            botReply: "Perfecto, tu asistencia quedó confirmada en la agenda. ¡Te esperamos el miércoles!",
          },
          {
            label: "Cambiar horario",
            botReply: "Sin problema. Elige otro horario disponible aquí: reservas.codesc/estudio-bienestar",
          },
        ],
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
        buttons: [
          {
            label: "Sí, asistiré",
            botReply: "¡Excelente, Carlos! Tu asistencia quedó confirmada. Nos vemos mañana a las 09:30.",
          },
          {
            label: "Reprogramar",
            botReply: "Claro, liberamos tu espacio. Aquí tienes los próximos horarios disponibles esta semana.",
          },
        ],
      },
    ],
  },
];

export function WhatsAppShowcase() {
  const [selectedId, setSelectedId] = useState<ScenarioId>("ai");
  const [typing, setTyping] = useState(false);
  const [extraReplies, setExtraReplies] = useState<ChatMessage[]>([]);
  const timerRef = useRef<number | null>(null);

  const current = scenarios.find((item) => item.id === selectedId) ?? scenarios[0];

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  function selectScenario(id: ScenarioId) {
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    setSelectedId(id);
    setExtraReplies([]);
    setTyping(true);
    timerRef.current = window.setTimeout(() => {
      setTyping(false);
      timerRef.current = null;
    }, 480);
  }

  function handleQuickReply(label: string, botReply: string) {
    if (typing) return;
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    const nowTime = current.messages.at(-1)?.time ?? "14:04";
    setExtraReplies([{ from: "client", text: label, time: nowTime }]);
    setTyping(true);
    timerRef.current = window.setTimeout(() => {
      setTyping(false);
      setExtraReplies([
        { from: "client", text: label, time: nowTime },
        { from: "business", text: botReply, time: nowTime },
      ]);
      timerRef.current = null;
    }, 520);
  }

  const allMessages = [...current.messages, ...extraReplies];

  return (
    <section
      id="whatsapp-ia"
      aria-labelledby="whatsapp-ia-title"
      className="relative mx-auto max-w-[1200px] scroll-mt-14 px-5 py-24 sm:px-8 lg:py-32"
    >
      <div className="aurora-divider absolute inset-x-8 top-0" aria-hidden="true" />
      <ScrollReveal className="mx-auto max-w-2xl text-center">
        <p className="eyebrow">WHATSAPP CLOUD API + AGENTE IA</p>
        <h2 id="whatsapp-ia-title" className="landing-heading mt-4 text-slate-900">
          Atiende, confirma y recuerda.
          <br />
          <span className="editorial-italic text-emerald-700">Incluso mientras descansas.</span>
        </h2>
        <p className="mt-6 text-lg leading-8 text-slate-600">
          Conectado a la API oficial de WhatsApp Cloud de Meta. Prueba los botones dentro del chat
          para ver cómo responde a tus clientes en segundos.
        </p>
      </ScrollReveal>

      <div className="mt-14 grid items-stretch gap-8 lg:mt-16 lg:grid-cols-[1fr_1.05fr]">
        <div
          className="flex flex-col justify-center gap-3.5"
          role="tablist"
          aria-label="Flujos de WhatsApp"
        >
          {scenarios.map(({ id, Icon, badge, title, description }) => {
            const active = id === selectedId;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => selectScenario(id)}
                className={`group relative overflow-hidden rounded-2xl border p-6 text-left transition-all duration-200 ${
                  active
                    ? "rim-card border-emerald-400/70 shadow-md"
                    : "border-slate-200/80 bg-white/70 hover:border-emerald-300/70 hover:bg-white"
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="wa-tab-bar"
                    transition={{ type: "spring", stiffness: 380, damping: 32 }}
                    className="absolute inset-y-3 left-0 w-[3px] rounded-r-full bg-primary"
                  />
                )}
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
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50 px-2.5 py-0.5 font-mono text-[10px] font-medium tracking-wider text-emerald-800 uppercase">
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

        <ScrollReveal
          delay={0.1}
          className="landing-preview-frame flex flex-col rounded-2xl p-2.5 sm:p-3.5"
        >
          <div className="flex flex-1 flex-col overflow-hidden rounded-xl border border-slate-200/80 bg-white">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200/80 bg-white px-4 py-3.5 sm:px-5">
              <div className="flex items-center gap-3">
                <div className="relative flex size-10 items-center justify-center rounded-full bg-primary text-pure shadow-sm">
                  <MessageCircle size={19} strokeWidth={2} aria-hidden="true" />
                  <span className="absolute right-0 bottom-0 size-2.5 rounded-full border-2 border-white bg-emerald-400" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-slate-900">Reservas · Tu Negocio</p>
                  <p className="text-xs text-emerald-700">
                    {typing ? "Escribiendo respuesta..." : "Cuenta oficial · En línea"}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {extraReplies.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setExtraReplies([])}
                    title="Reiniciar conversación"
                    className="inline-flex items-center gap-1 rounded-full border border-slate-200/80 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600 transition-colors hover:border-emerald-300 hover:text-emerald-700"
                  >
                    <RotateCcw size={11} aria-hidden="true" />
                    Reiniciar
                  </button>
                )}
                <span className="hidden items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50 px-3 py-1 font-mono text-[10px] font-medium text-emerald-800 sm:inline-flex">
                  {current.badge}
                </span>
              </div>
            </div>

            <div className="wa-chat-surface flex min-h-[380px] flex-1 flex-col justify-between p-4 sm:p-5">
              <AnimatePresence mode="wait">
                <motion.div
                  key={current.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
                  className="space-y-3"
                >
                  {allMessages.map((message, index) => {
                    const isBusiness = message.from === "business";
                    const showButtons = message.buttons && extraReplies.length === 0;
                    return (
                      <motion.div
                        key={`${current.id}-${index}-${message.text.slice(0, 14)}`}
                        initial={{ opacity: 0, y: 10, scale: 0.98 }}
                        animate={{ opacity: 1, y: 0, scale: 1 }}
                        transition={{ delay: Math.min(index * 0.08, 0.32), duration: 0.32 }}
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
                          <div className="mt-1 flex items-center justify-end gap-1 font-mono text-[10px] opacity-70">
                            <span>{message.time}</span>
                            {isBusiness && <CheckCheck size={13} aria-hidden="true" />}
                          </div>
                        </div>
                        {showButtons && (
                          <div className="mt-2 flex flex-wrap justify-end gap-1.5">
                            {message.buttons?.map(({ label, botReply }) => (
                              <button
                                key={label}
                                type="button"
                                onClick={() => handleQuickReply(label, botReply)}
                                className="rounded-lg border border-emerald-400/60 bg-white px-3 py-1.5 text-xs font-medium text-emerald-800 shadow-xs transition-all hover:-translate-y-0.5 hover:border-emerald-500 hover:bg-emerald-50"
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        )}
                      </motion.div>
                    );
                  })}

                  {typing && (
                    <motion.div
                      initial={{ opacity: 0, y: 6 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="flex justify-end"
                    >
                      <div className="wa-bubble-out inline-flex items-center gap-1.5 rounded-2xl rounded-tr-sm px-4 py-3">
                        <span className="typing-dot size-1.5 rounded-full bg-emerald-600" />
                        <span className="typing-dot size-1.5 rounded-full bg-emerald-600 [animation-delay:150ms]" />
                        <span className="typing-dot size-1.5 rounded-full bg-emerald-600 [animation-delay:300ms]" />
                      </div>
                    </motion.div>
                  )}
                </motion.div>
              </AnimatePresence>

              <div className="mt-5 flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white/95 px-3.5 py-2.5 text-xs backdrop-blur">
                <span className="flex items-center gap-2 font-medium text-slate-700">
                  <span className="size-2 rounded-full bg-emerald-500" />
                  {current.syncStatus}
                </span>
                <span className="font-mono text-[11px] text-emerald-700">WhatsApp Cloud</span>
              </div>
            </div>
          </div>
        </ScrollReveal>
      </div>
    </section>
  );
}
