"use client";

import { useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowUpRight, Bot, Clock, MessageCircle, TrendingDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollReveal, MagneticWrap } from "@/components/marketing/motion";
import { ownerBookingPath } from "@/lib/public-booking";

export function ImpactCalculator() {
  const [weeklyAppointments, setWeeklyAppointments] = useState(45);
  const [enableAiAgent, setEnableAiAgent] = useState(true);

  const monthlyAppointments = weeklyAppointments * 4;
  // Cada cita gestionada por chat manual (confirmar, recordar, reprogramar) suele tomar ~6 min; con Agente IA se ahorran ~4 min extra por consulta.
  const minutesSavedPerAppointment = enableAiAgent ? 10 : 6;
  const hoursSavedPerMonth = Math.round((monthlyAppointments * minutesSavedPerAppointment) / 60);
  const automatedMessages = Math.min(monthlyAppointments * 2, 1200);
  const capacityPct = Math.min(Math.round((monthlyAppointments / 600) * 100), 100);
  const noShowReductionPct = enableAiAgent ? 42 : 35;

  const recommendedPlan = enableAiAgent
    ? { name: "Plan Pro con Agente de IA", priceMxn: 899, priceUsd: 45 }
    : { name: "Plan Esencial", priceMxn: 599, priceUsd: 30 };

  return (
    <section
      id="impacto"
      aria-labelledby="impact-title"
      className="relative mx-auto max-w-[1200px] scroll-mt-14 px-5 py-24 sm:px-8 lg:py-32"
    >
      <div className="aurora-divider absolute inset-x-8 top-0" aria-hidden="true" />

      <div className="grid items-start gap-10 lg:grid-cols-[0.95fr_1.05fr] lg:gap-14">
        <ScrollReveal className="lg:sticky lg:top-28">
          <p className="eyebrow">SIMULADOR DE IMPACTO REAL</p>
          <h2 id="impact-title" className="landing-heading mt-4 text-slate-900">
            Mide las horas que
            <br />
            <span className="editorial-italic text-emerald-700">recuperas cada mes.</span>
          </h2>
          <p className="mt-5 max-w-lg text-base leading-8 text-slate-600 sm:text-lg">
            Ajusta el volumen de citas de tu negocio y estima cuánto tiempo de atención manual
            liberas al automatizar confirmaciones, recordatorios y respuestas por WhatsApp.
          </p>

          <div className="mt-8 rounded-2xl border border-slate-200/80 bg-white/80 p-6 shadow-xs backdrop-blur">
            <div className="flex items-center justify-between gap-4">
              <label
                htmlFor="weekly-appointments-range"
                className="text-sm font-medium text-slate-800"
              >
                Citas semanales estimadas
              </label>
              <span className="rounded-lg border border-emerald-200/80 bg-emerald-50 px-3 py-1 font-mono text-sm font-semibold tabular-nums text-emerald-800">
                {weeklyAppointments} / sem
              </span>
            </div>

            <div className="mt-5">
              <input
                id="weekly-appointments-range"
                type="range"
                min={10}
                max={150}
                step={5}
                value={weeklyAppointments}
                onChange={(event) => setWeeklyAppointments(Number(event.target.value))}
                className="roi-slider w-full"
              />
              <div className="mt-2 flex justify-between font-mono text-[11px] text-slate-400">
                <span>10 citas</span>
                <span>75 citas</span>
                <span>150 citas</span>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-between gap-4 border-t border-slate-200/70 pt-5">
              <div className="flex items-start gap-3">
                <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg border border-emerald-200/70 bg-emerald-50 text-emerald-700">
                  <Bot size={18} strokeWidth={1.7} aria-hidden="true" />
                </span>
                <div>
                  <p className="text-sm font-medium text-slate-900">Incluir Agente de IA 24/7</p>
                  <p className="text-xs leading-5 text-slate-500">
                    Responde precios, horarios y dudas frecuentes sin intervención manual
                  </p>
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={enableAiAgent}
                aria-label="Activar Agente de IA 24/7 en la simulación"
                onClick={() => setEnableAiAgent((prev) => !prev)}
                className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors ${
                  enableAiAgent
                    ? "border-emerald-500 bg-primary"
                    : "border-slate-300 bg-slate-200"
                }`}
              >
                <motion.span
                  layout
                  transition={{ type: "spring", stiffness: 500, damping: 32 }}
                  className={`block size-5 rounded-full bg-white shadow-sm ${
                    enableAiAgent ? "translate-x-6" : "translate-x-1"
                  }`}
                />
              </button>
            </div>
          </div>
        </ScrollReveal>

        <ScrollReveal delay={0.12}>
          <div className="editorial-panel relative overflow-hidden rounded-3xl p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200/70 pb-5">
              <div>
                <p className="font-mono text-[11px] tracking-[0.14em] text-slate-500 uppercase">
                  Proyección mensual
                </p>
                <p className="mt-1 text-lg font-medium text-slate-900">
                  {monthlyAppointments} citas gestionadas al mes
                </p>
              </div>
              <span className="rounded-full border border-emerald-200/80 bg-emerald-50 px-3 py-1 font-mono text-xs font-medium text-emerald-800">
                {enableAiAgent ? "Modo Pro + IA" : "Modo Esencial"}
              </span>
            </div>

            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              <div className="rim-card rounded-2xl p-5">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Tiempo libre ganado</span>
                  <Clock size={15} className="text-emerald-600" aria-hidden="true" />
                </div>
                <motion.p
                  key={hoursSavedPerMonth}
                  initial={{ opacity: 0.4, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22 }}
                  className="mt-3 text-4xl font-semibold tracking-tight tabular-nums text-slate-900"
                >
                  {hoursSavedPerMonth} h
                </motion.p>
                <p className="mt-1.5 text-xs leading-5 text-slate-500">
                  Horas de chat y coordinación manual que dejas de hacer al mes.
                </p>
              </div>

              <div className="rim-card rounded-2xl p-5">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span>Menos inasistencias</span>
                  <TrendingDown size={15} className="text-emerald-600" aria-hidden="true" />
                </div>
                <motion.p
                  key={noShowReductionPct}
                  initial={{ opacity: 0.4, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.22 }}
                  className="mt-3 text-4xl font-semibold tracking-tight tabular-nums text-emerald-700"
                >
                  −{noShowReductionPct}%
                </motion.p>
                <p className="mt-1.5 text-xs leading-5 text-slate-500">
                  Reducción típica al confirmar y recordar por WhatsApp a tiempo.
                </p>
              </div>
            </div>

            <div className="mt-5 rounded-2xl border border-slate-200/80 bg-slate-50/70 p-5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                  <MessageCircle size={14} className="text-emerald-600" aria-hidden="true" />
                  Capacidad mensual cubierta
                </span>
                <span className="font-mono tabular-nums text-emerald-700">
                  {automatedMessages.toLocaleString("es-MX")} / 1,200 avisos
                </span>
              </div>
              <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
                <motion.div
                  animate={{ width: `${capacityPct}%` }}
                  transition={{ type: "spring", stiffness: 160, damping: 24 }}
                  className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-teal-400"
                />
              </div>
              <p className="mt-2.5 text-xs text-slate-500">
                Cubierto dentro del límite incluido de 600 citas con avisos y 1,200 mensajes
                automáticos al mes.
              </p>
            </div>

            <div className="mt-6 flex flex-col items-start justify-between gap-4 border-t border-slate-200/70 pt-6 sm:flex-row sm:items-center">
              <div>
                <p className="text-xs font-medium text-slate-500">Recomendado para tu volumen</p>
                <p className="mt-1 text-base font-semibold text-slate-900">
                  {recommendedPlan.name}{" "}
                  <span className="font-mono text-sm font-medium text-emerald-700">
                    · ${recommendedPlan.priceMxn} MXN/mes
                  </span>
                </p>
                <p className="text-xs text-slate-500">
                  Ref. ${recommendedPlan.priceUsd} USD · Instalación gratuita
                </p>
              </div>
              <MagneticWrap>
                <Button asChild className="landing-cta h-11 gap-1.5 px-5 text-sm font-medium">
                  <Link href={ownerBookingPath}>
                    Probar en vivo
                    <ArrowUpRight size={15} aria-hidden="true" />
                  </Link>
                </Button>
              </MagneticWrap>
            </div>
          </div>
        </ScrollReveal>
      </div>
    </section>
  );
}
