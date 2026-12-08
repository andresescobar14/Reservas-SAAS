"use client";

import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  MessageCircle,
  Plug,
  Sparkles,
  Users,
} from "lucide-react";
import { CountUp } from "@/components/marketing/motion";

const stats = [
  { value: 4, label: "Reservas de hoy", accent: "text-emerald-700" },
  { value: 18, label: "Esta semana", accent: "text-sky-700" },
  { value: 94, label: "Clientes activos", accent: "text-violet-700" },
];

const appointments = [
  {
    name: "Ana García",
    service: "Consulta inicial",
    time: "09:00 – 10:00",
    offset: 12,
    tone: "border-emerald-500 bg-emerald-50/95 text-emerald-900",
    subTone: "text-emerald-700",
  },
  {
    name: "Luis Pérez",
    service: "Corte y estilo",
    time: "10:00 – 11:00",
    offset: 70,
    tone: "border-sky-400 bg-sky-50/95 text-sky-800",
    subTone: "text-sky-700",
  },
  {
    name: "María Torres",
    service: "Sesión de bienestar",
    time: "11:00 – 12:00",
    offset: 128,
    tone: "border-violet-400 bg-violet-50/95 text-violet-800",
    subTone: "text-violet-700",
  },
  {
    name: "Carlos Ruiz",
    service: "Seguimiento",
    time: "09:30 – 10:30",
    offset: 40,
    tone: "border-emerald-500 bg-emerald-50/95 text-emerald-900",
    subTone: "text-emerald-700",
  },
  {
    name: "Lucía Fernández",
    service: "Valoración",
    time: "10:30 – 11:30",
    offset: 100,
    tone: "border-sky-400 bg-sky-50/95 text-sky-800",
    subTone: "text-sky-700",
  },
];

export function ProductPreview() {
  return (
    <Link
      href="/demo"
      aria-label="Explorar la demo interactiva del calendario"
      className="product-preview group block text-left"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/80 bg-white px-4 py-3 text-xs text-slate-500 sm:px-6">
        <div className="flex items-center gap-3">
          <div className="hidden items-center gap-1.5 sm:flex" aria-hidden="true">
            <span className="size-2.5 rounded-full bg-slate-300" />
            <span className="size-2.5 rounded-full bg-slate-300" />
            <span className="size-2.5 rounded-full bg-slate-300" />
          </div>
          <div className="flex items-center gap-2 rounded-full border border-slate-200/80 bg-slate-100/80 px-3 py-1 font-mono text-[11px] text-slate-600">
            <span className="pulse-dot size-1.5 rounded-full bg-emerald-500" />
            reservas.codesc/agenda
          </div>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800 md:inline-flex">
            <Sparkles size={12} aria-hidden="true" />
            WhatsApp Cloud activo
          </span>
          <span className="flex items-center gap-1.5 font-medium text-primary transition-transform group-hover:translate-x-0.5">
            Explorar demo
            <ArrowUpRight size={14} />
          </span>
        </div>
      </div>

      <div className="grid sm:grid-cols-[176px_1fr] lg:grid-cols-[200px_1fr]">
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
              <p className="text-[11px] text-slate-400">Plan Pro · IA</p>
            </div>
          </div>
          <p className="mt-7 mb-2.5 text-[11px] font-medium tracking-[0.12em] text-slate-400">
            TU NEGOCIO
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
                  <span className="ml-auto rounded-full bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800">
                    {badge}
                  </span>
                )}
              </div>
            ))}
          </div>
          <div className="mt-auto pt-10">
            <div className="rounded-xl border border-emerald-200/70 bg-emerald-50/70 p-3.5 text-xs leading-5 text-emerald-900">
              <div className="mb-1.5 flex items-center gap-1.5 font-medium text-emerald-800">
                <Check size={14} />
                Avisos activos
              </div>
              Confirmación al agendar y recordatorio automático por WhatsApp.
            </div>
          </div>
        </aside>

        <div className="relative min-w-0 bg-slate-50/80 p-4 sm:p-6 lg:p-7">
          <div className="mb-5 flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] font-medium tracking-[0.14em] text-emerald-700">
                PANEL EN TIEMPO REAL
              </p>
              <p className="mt-1 text-xl font-medium tracking-tight text-slate-900 sm:text-2xl">
                Tu agenda, de un vistazo.
              </p>
            </div>
            <span className="hidden items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-xs font-medium text-pure shadow-sm md:flex">
              + Nueva reserva
            </span>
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
                  <span className={`hidden text-[11px] font-medium sm:inline ${accent}`}>
                    Al día
                  </span>
                </div>
              </div>
            ))}
          </div>

          <div className="overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-xs">
            <div className="flex items-center justify-between border-b border-slate-200/70 px-4 py-3">
              <span className="text-sm font-medium text-slate-800">19 – 25 octubre</span>
              <div aria-hidden="true" className="flex items-center gap-2.5 text-xs text-slate-500">
                <ChevronLeft size={14} />
                <ChevronRight size={14} />
                <span className="rounded-md border border-emerald-200/70 bg-emerald-50 px-2.5 py-1 font-medium text-emerald-800">
                  Semana
                </span>
              </div>
            </div>
            <div className="grid grid-cols-[36px_1fr] p-3 sm:grid-cols-[44px_1fr]">
              <div className="space-y-[43px] pt-10 text-[10px] font-medium text-slate-400 sm:text-xs">
                {["09:00", "10:00", "11:00", "12:00"].map((time) => (
                  <div key={time}>{time}</div>
                ))}
              </div>
              <div className="min-w-0">
                <div className="grid grid-cols-3 pb-3 text-center text-xs font-medium text-slate-500 lg:grid-cols-5">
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
                <div className="preview-calendar-grid grid h-[238px] grid-cols-3 gap-1.5 lg:grid-cols-5">
                  {appointments.map((appointment, index) => (
                    <motion.div
                      key={appointment.name}
                      initial={{ opacity: 0, y: 14, scale: 0.94 }}
                      whileInView={{ opacity: 1, y: 0, scale: 1 }}
                      viewport={{ once: true, amount: 0.4 }}
                      transition={{
                        duration: 0.5,
                        delay: 0.45 + index * 0.14,
                        ease: [0.22, 1, 0.36, 1],
                      }}
                      style={{ marginTop: appointment.offset }}
                      className={`${index > 2 ? "hidden lg:block" : ""} h-[84px] rounded-lg border-l-[3px] px-2.5 py-2 transition-shadow hover:shadow-md ${appointment.tone}`}
                    >
                      <p className="truncate text-xs font-semibold">{appointment.name}</p>
                      <p className={`mt-0.5 truncate text-[10px] sm:text-xs ${appointment.subTone}`}>
                        {appointment.service}
                      </p>
                      <p className={`mt-2 text-[9px] font-medium sm:text-[11px] ${appointment.subTone}`}>
                        {appointment.time}
                      </p>
                    </motion.div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <p className="mt-3 text-right text-xs text-slate-500">
            Haz clic para probar la demo interactiva completa
          </p>

          <motion.div
            aria-hidden="true"
            initial={{ opacity: 0, y: 16, scale: 0.96 }}
            whileInView={{ opacity: 1, y: 0, scale: 1 }}
            viewport={{ once: true, amount: 0.6 }}
            transition={{ delay: 1.5, duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
            className="chip-float float-soft absolute right-4 bottom-12 hidden items-center gap-3 rounded-xl px-4 py-3 text-xs md:flex"
          >
            <span className="flex size-7 items-center justify-center rounded-full bg-primary text-pure">
              <CheckCheck size={14} />
            </span>
            <div>
              <p className="font-medium text-slate-900">Recordatorio enviado por WhatsApp</p>
              <p className="text-[11px] text-slate-500">Ana García confirmó su cita de las 09:00</p>
            </div>
          </motion.div>
        </div>
      </div>
    </Link>
  );
}
