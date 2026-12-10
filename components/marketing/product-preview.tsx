"use client";

import { useState } from "react";
import Link from "next/link";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  Clock3,
  MessageCircle,
  Plug,
  Users,
} from "lucide-react";
import { CountUp } from "@/components/marketing/motion";

const stats = [
  { value: 4, label: "Reservas de hoy", accent: "text-emerald-700" },
  { value: 18, label: "Esta semana", accent: "text-sky-700" },
  { value: 94, label: "Clientes activos", accent: "text-amber-700" },
];

type Appointment = {
  id: string;
  name: string;
  service: string;
  day: string;
  time: string;
  offset: number;
  confirmed: boolean;
  whatsappNote: string;
  tone: string;
  subTone: string;
};

const appointments: Appointment[] = [
  {
    id: "ana",
    name: "Ana García",
    service: "Consulta inicial",
    day: "Lun 19",
    time: "09:00 – 10:00",
    offset: 12,
    confirmed: true,
    whatsappNote: "Confirmó asistencia por WhatsApp hace 12 min",
    tone: "border-emerald-500 bg-emerald-50/95 text-emerald-900",
    subTone: "text-emerald-700",
  },
  {
    id: "luis",
    name: "Luis Pérez",
    service: "Corte y estilo",
    day: "Mar 20",
    time: "10:00 – 11:00",
    offset: 70,
    confirmed: true,
    whatsappNote: "Recordatorio automático programado 24 h antes",
    tone: "border-sky-500 bg-sky-50/95 text-sky-900",
    subTone: "text-sky-700",
  },
  {
    id: "maria",
    name: "María Torres",
    service: "Sesión de bienestar",
    day: "Mié 21",
    time: "11:00 – 12:00",
    offset: 128,
    confirmed: false,
    whatsappNote: "Agendada vía enlace público · aviso en cola",
    tone: "border-amber-500 bg-amber-50/95 text-amber-900",
    subTone: "text-amber-700",
  },
  {
    id: "carlos",
    name: "Carlos Ruiz",
    service: "Seguimiento",
    day: "Jue 22",
    time: "09:30 – 10:30",
    offset: 40,
    confirmed: true,
    whatsappNote: "Confirmada por Agente IA · sin intervención manual",
    tone: "border-emerald-500 bg-emerald-50/95 text-emerald-900",
    subTone: "text-emerald-700",
  },
  {
    id: "lucia",
    name: "Lucía Fernández",
    service: "Valoración",
    day: "Vie 23",
    time: "10:30 – 11:30",
    offset: 100,
    confirmed: true,
    whatsappNote: "Cliente recurrente · 4 visitas registradas",
    tone: "border-sky-500 bg-sky-50/95 text-sky-900",
    subTone: "text-sky-700",
  },
];

export function ProductPreview() {
  const [selectedId, setSelectedId] = useState<string>("ana");
  const [filterMode, setFilterMode] = useState<"all" | "confirmed">("all");

  const activeAppointment =
    appointments.find((item) => item.id === selectedId) ?? appointments[0];

  return (
    <div className="product-preview group text-left">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white px-4 py-3 text-xs text-slate-500 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="hidden items-center gap-1.5 sm:flex" aria-hidden="true">
            <span className="size-2.5 rounded-full bg-slate-300" />
            <span className="size-2.5 rounded-full bg-slate-300" />
            <span className="size-2.5 rounded-full bg-slate-300" />
          </div>
          <div className="flex items-center gap-2 rounded-full border border-slate-200/80 bg-slate-100/80 px-3 py-1 font-mono text-[11px] text-slate-600">
            <span className="size-1.5 rounded-full bg-emerald-500" />
            reservas.codesc/agenda
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800 md:inline-flex">
            <MessageCircle size={12} aria-hidden="true" />
            WhatsApp Cloud · En vivo
          </span>
          <Link
            href="/demo"
            className="flex items-center gap-1.5 font-medium text-primary transition-transform hover:translate-x-0.5"
          >
            Abrir demo completa
            <ArrowUpRight size={14} />
          </Link>
        </div>
      </div>

      <div className="grid sm:grid-cols-[176px_1fr] lg:grid-cols-[204px_1fr]">
        <aside
          aria-hidden="true"
          className="hidden border-r border-slate-200/80 bg-white p-5 sm:flex sm:flex-col"
        >
          <div className="flex items-center gap-2.5 text-sm font-medium text-slate-800">
            <span className="flex size-8 items-center justify-center rounded-lg border border-emerald-200/80 bg-emerald-50 text-xs font-semibold text-emerald-700">
              EB
            </span>
            <div className="min-w-0">
              <p className="truncate leading-tight">Estudio Bienestar</p>
              <p className="font-mono text-[10px] tracking-wider text-slate-400 uppercase">
                Plan Pro · IA
              </p>
            </div>
          </div>
          <p className="mt-7 mb-2.5 font-mono text-[10px] font-medium tracking-[0.14em] text-slate-400 uppercase">
            Tu negocio
          </p>
          <div className="space-y-1.5">
            {[
              { Icon: CalendarDays, label: "Calendario", active: true },
              { Icon: Users, label: "Clientes", active: false },
              { Icon: MessageCircle, label: "WhatsApp", active: false, badge: "24/7" },
              { Icon: Plug, label: "Integraciones", active: false },
            ].map(({ Icon, label, active, badge }) => (
              <div
                key={label}
                className={`flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm font-medium ${
                  active
                    ? "border border-emerald-200/70 bg-emerald-50 text-emerald-800"
                    : "text-slate-500"
                }`}
              >
                <Icon size={16} strokeWidth={1.6} />
                <span>{label}</span>
                {badge && (
                  <span className="ml-auto rounded-full bg-emerald-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-800">
                    {badge}
                  </span>
                )}
              </div>
            ))}
          </div>
          <div className="mt-auto pt-8">
            <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/70 p-3.5 text-xs leading-5 text-emerald-900">
              <div className="mb-1.5 flex items-center gap-1.5 font-medium text-emerald-800">
                <Check size={14} />
                Agente IA activo
              </div>
              Confirma, recuerda y atiende consultas 24/7 por WhatsApp.
            </div>
          </div>
        </aside>

        <div className="relative min-w-0 bg-slate-50/80 p-4 sm:p-6 lg:p-7">
          <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="font-mono text-[10px] font-medium tracking-[0.16em] text-emerald-700 uppercase">
                Panel interactivo · Haz clic en una cita
              </p>
              <p className="mt-1 text-xl font-medium tracking-tight text-slate-900 sm:text-2xl">
                Tu agenda, de un vistazo.
              </p>
            </div>
            <Link
              href="/demo"
              className="hidden items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-medium text-pure shadow-sm transition-transform hover:-translate-y-0.5 md:inline-flex"
            >
              + Probar nueva reserva
            </Link>
          </div>

          <div className="mb-5 grid grid-cols-3 gap-3">
            {stats.map(({ value, label, accent }) => (
              <div
                key={label}
                className="rounded-xl border border-slate-200/80 bg-white px-3.5 py-3 shadow-xs sm:px-4"
              >
                <p className="text-xs text-slate-500">{label}</p>
                <div className="mt-1.5 flex items-baseline justify-between gap-2">
                  <p className="text-2xl font-semibold tracking-tight text-slate-900">
                    <CountUp value={value} />
                  </p>
                  <span className={`hidden font-mono text-[10px] font-medium sm:inline ${accent}`}>
                    Al día
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/70 px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-slate-800">19 – 25 octubre</span>
                <div aria-hidden="true" className="hidden items-center gap-1 text-slate-400 sm:flex">
                  <ChevronLeft size={14} />
                  <ChevronRight size={14} />
                </div>
              </div>
              <div
                role="tablist"
                aria-label="Filtrar vista de citas"
                className="inline-flex rounded-lg border border-slate-200/80 bg-slate-100/70 p-0.5 text-[11px] font-medium"
              >
                {(
                  [
                    { id: "all", label: "Semana" },
                    { id: "confirmed", label: "Confirmadas" },
                  ] as const
                ).map(({ id, label }) => {
                  const isActive = filterMode === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      aria-selected={isActive}
                      onClick={() => setFilterMode(id)}
                      className={`relative rounded-md px-2.5 py-1 transition-colors ${
                        isActive ? "text-emerald-800" : "text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="preview-filter"
                          transition={{ type: "spring", stiffness: 450, damping: 32 }}
                          className="absolute inset-0 rounded-md border border-emerald-200/80 bg-white shadow-xs"
                        />
                      )}
                      <span className="relative">{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-[36px_1fr] p-3 sm:grid-cols-[44px_1fr]">
              <div className="space-y-[43px] pt-10 font-mono text-[10px] font-medium text-slate-400">
                {["09:00", "10:00", "11:00", "12:00"].map((time) => (
                  <div key={time}>{time}</div>
                ))}
              </div>
              <div className="min-w-0">
                <div className="grid grid-cols-3 pb-3 text-center font-mono text-[11px] font-medium text-slate-500 lg:grid-cols-5">
                  {["LUN 19", "MAR 20", "MIÉ 21", "JUE 22", "VIE 23"].map((day, index) => (
                    <span
                      key={day}
                      className={`${index > 2 ? "hidden lg:block" : ""} ${
                        index === 2
                          ? "mx-auto rounded-full bg-emerald-50 px-2 py-0.5 font-semibold text-emerald-700"
                          : ""
                      }`}
                    >
                      {day}
                    </span>
                  ))}
                </div>

                <div className="preview-calendar-grid relative grid h-[238px] grid-cols-3 gap-1.5 lg:grid-cols-5">
                  {/* Línea de hora actual animada */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-x-0 top-[88px] z-10 flex items-center"
                  >
                    <span className="size-2 -translate-x-1 rounded-full bg-emerald-500 shadow-[0_0_8px_rgba(16,185,129,0.85)]" />
                    <span className="h-[1.5px] flex-1 bg-gradient-to-r from-emerald-500/80 via-emerald-400/40 to-transparent" />
                  </div>

                  {appointments.map((appointment, index) => {
                    const selected = appointment.id === activeAppointment.id;
                    const dimmed = filterMode === "confirmed" && !appointment.confirmed;
                    return (
                      <motion.button
                        key={appointment.id}
                        type="button"
                        onClick={() => setSelectedId(appointment.id)}
                        initial={{ opacity: 0, y: 14, scale: 0.95 }}
                        whileInView={{ opacity: dimmed ? 0.28 : 1, y: 0, scale: 1 }}
                        animate={{ opacity: dimmed ? 0.28 : 1, scale: selected ? 1.02 : 1 }}
                        viewport={{ once: true, amount: "some" }}
                        transition={{
                          duration: 0.45,
                          delay: 0.12 + index * 0.08,
                          ease: [0.22, 1, 0.36, 1],
                        }}
                        style={{ marginTop: appointment.offset }}
                        className={`${index > 2 ? "hidden lg:block" : ""} relative h-[84px] rounded-lg border-l-[3px] px-2.5 py-2 text-left transition-shadow ${appointment.tone} ${
                          selected
                            ? "z-20 ring-2 ring-emerald-500/60 shadow-md"
                            : "hover:shadow-md"
                        }`}
                      >
                        <p className="truncate text-xs font-semibold">{appointment.name}</p>
                        <p
                          className={`mt-0.5 truncate text-[10px] sm:text-xs ${appointment.subTone}`}
                        >
                          {appointment.service}
                        </p>
                        <p
                          className={`mt-2 font-mono text-[9px] font-medium sm:text-[10px] ${appointment.subTone}`}
                        >
                          {appointment.time}
                        </p>
                      </motion.button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* Barra de detalle en vivo — integrada sin solaparse jamás con el calendario */}
          <div className="mt-4 overflow-hidden rounded-xl border border-slate-200/80 bg-white px-4 py-3 shadow-xs">
            <AnimatePresence mode="wait">
              <motion.div
                key={activeAppointment.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
                className="flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-center gap-3">
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
                    {activeAppointment.confirmed ? (
                      <CheckCheck size={15} aria-hidden="true" />
                    ) : (
                      <Clock3 size={15} aria-hidden="true" />
                    )}
                  </span>
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-slate-900">
                      {activeAppointment.name} · {activeAppointment.service} ({activeAppointment.day}
                      , {activeAppointment.time})
                    </p>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      {activeAppointment.whatsappNote}
                    </p>
                  </div>
                </div>
                <Link
                  href="/demo"
                  className="inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-200/80 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800 transition-colors hover:bg-emerald-100"
                >
                  Probar en la demo
                  <ArrowUpRight size={12} aria-hidden="true" />
                </Link>
              </motion.div>
            </AnimatePresence>
          </div>
        </div>
      </div>
    </div>
  );
}
