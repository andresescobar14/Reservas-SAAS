"use client";

import { useCallback, useRef, useState } from "react";
import Link from "next/link";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import {
  ArrowUpRight,
  Bot,
  CalendarDays,
  Check,
  CheckCheck,
  CircleCheck,
  CreditCard,
  Globe2,
  Lock,
  MessageCircle,
  Play,
  Plus,
  ShieldCheck,
  Sparkles,
  Users,
  Zap,
} from "lucide-react";
import { Brand } from "@/components/brand";
import { PageLoader } from "@/components/marketing/page-loader";
import { ProductPreview } from "@/components/marketing/product-preview";
import { WhatsAppShowcase } from "@/components/marketing/whatsapp-showcase";
import { ImpactCalculator } from "@/components/marketing/impact-calculator";
import {
  CursorGlow,
  MagneticWrap,
  ScrollProgress,
  ScrollReveal,
  ScrollTilt,
  ScrollTimelineTrack,
  SpotlightCard,
  fadeUp,
  revealViewport,
  stagger,
} from "@/components/marketing/motion";
import { SiteHeader } from "@/components/marketing/site-header";
import { Button } from "@/components/ui/button";
import { commercialPlans } from "@/lib/pricing";
import { ownerBookingPath } from "@/lib/public-booking";

const proofMetrics = [
  { value: "24/7", label: "Atención con Agente IA", detail: "Respuestas y citas sin horarios" },
  { value: "< 45 s", label: "Reserva sin registro", detail: "Enlace web directo para clientes" },
  { value: "$0", label: "Instalación gratuita", detail: "Acompañamiento desde el día uno" },
  { value: "100%", label: "API oficial de Meta", detail: "WhatsApp Cloud seguro y verificado" },
];

const features = [
  {
    Icon: CalendarDays,
    title: "Agenda visual en tiempo real",
    text: "Mira tu semana o tu mes con disponibilidad inteligente. Evita cruces de horarios y organiza cada cita sin perderte entre chats.",
    label: "Calendario + enlace /reservar/tu-negocio",
    span: "lg:col-span-3",
    micro: (
      <div className="mt-5 flex flex-wrap gap-2 text-xs">
        <span className="rounded-full border border-emerald-200/80 bg-emerald-50 px-2.5 py-1 font-medium text-emerald-800">
          Sin crear cuenta
        </span>
        <span className="rounded-full border border-slate-200/80 bg-slate-100 px-2.5 py-1 text-slate-600">
          Celular y PC
        </span>
      </div>
    ),
  },
  {
    Icon: MessageCircle,
    title: "Confirmación y recordatorios por WhatsApp",
    text: "Envía confirmaciones inmediatas y recordatorios puntuales desde el número conectado de tu negocio para reducir ausencias.",
    label: "WhatsApp Cloud API oficial",
    span: "lg:col-span-3",
    micro: (
      <div className="mt-5 inline-flex items-center gap-2 rounded-xl border border-emerald-200/80 bg-emerald-50/80 px-3 py-1.5 text-xs font-medium text-emerald-800">
        <CheckCheck size={14} aria-hidden="true" />
        Hasta 1,200 mensajes automáticos / mes
      </div>
    ),
  },
  {
    Icon: Users,
    title: "Directorio e historial de clientes",
    text: "Guarda el teléfono, historial de visitas y preferencias de cada persona para ofrecer una atención cercana en cada regreso.",
    label: "Continuidad en cada visita",
    span: "lg:col-span-2",
  },
  {
    Icon: Bot,
    title: "Agente de IA comercial y de soporte",
    text: "Entrenado con tus precios, servicios y horarios para responder dudas frecuentes y guiar a tus clientes a reservar 24/7.",
    label: "Disponible en Plan Pro",
    span: "lg:col-span-2",
  },
  {
    Icon: ShieldCheck,
    title: "Espacio privado y aislado por negocio",
    text: "Tus citas, clientes y credenciales permanecen cifradas y separadas exclusivamente dentro de tu espacio de trabajo.",
    label: "Seguridad y aislamiento multi-tenant",
    span: "lg:col-span-2",
    micro: (
      <div className="mt-5 inline-flex items-center gap-1.5 text-xs text-slate-500">
        <Lock size={13} className="text-emerald-600" aria-hidden="true" />
        Cifrado autenticado AES-256-GCM
      </div>
    ),
  },
];

const industries = [
  "Clínicas",
  "Barberías",
  "Spas",
  "Salones de belleza",
  "Consultorios",
  "Talleres",
  "Consultorías",
  "Canchas deportivas",
  "Profesionales independientes",
];

const steps = [
  {
    number: "01",
    Icon: CalendarDays,
    title: "Prueba el flujo real",
    text: "Agenda una demostración de 30 minutos sin tarjeta y vive la misma experiencia que tendrán tus clientes.",
  },
  {
    number: "02",
    Icon: Zap,
    title: "Activamos tu espacio gratis",
    text: "Configuramos tu enlace personalizado, horarios y conexión con la API oficial de WhatsApp sin costo de instalación.",
  },
  {
    number: "03",
    Icon: MessageCircle,
    title: "Recibe citas en piloto automático",
    text: "Tus clientes reservan solos desde el navegador y reciben confirmación, recordatorio y atención por WhatsApp.",
  },
];

type CurrencyView = "mxn" | "usd" | "usdt" | "bcv";

const currencyTabs: { id: CurrencyView; label: string; hint: string }[] = [
  { id: "mxn", label: "MXN", hint: "Transferencia CLABE (México)" },
  { id: "usd", label: "USD", hint: "Referencia internacional · PayPal" },
  { id: "usdt", label: "USDT", hint: "Tarifa fija por Binance" },
  { id: "bcv", label: "Pago Móvil", hint: "Bolívares a tasa oficial BCV del día" },
];

const planMeta: Record<
  string,
  { usdRef: number; badge?: string; subtitle: string; featured?: boolean }
> = {
  esencial: {
    usdRef: 30,
    subtitle: "Ideal para ordenar tu agenda y automatizar recordatorios por WhatsApp.",
  },
  pro: {
    usdRef: 45,
    badge: "Más popular",
    subtitle: "Todo lo de Esencial más tu propio Agente de IA atendiendo y agendando 24/7.",
    featured: true,
  },
};

const paymentMethods = [
  { name: "Pago Móvil (VE)", detail: "Conversión a tasa oficial BCV" },
  { name: "Transferencia CLABE (MX)", detail: "Banorte / SPEI" },
  { name: "PayPal", detail: "Pago internacional" },
  { name: "Binance", detail: "Tarifas fijas en USDT" },
];

const questions = [
  {
    question: "¿Qué incluye la demostración gratuita?",
    answer:
      "Una sesión de 30 minutos que puedes agendar sin cuenta ni tarjeta. Si autorizas WhatsApp, también probarás en vivo la confirmación y el recordatorio automático.",
  },
  {
    question: "¿Los recordatorios de WhatsApp ya están disponibles?",
    answer:
      "Sí. Funcionan sobre la API oficial de WhatsApp Cloud de Meta con plantillas aprobadas, horario respetuoso (08:00 a 20:00) y autorización del cliente.",
  },
  {
    question: "¿Qué diferencia hay entre el Plan Esencial y el Plan Pro con Agente de IA?",
    answer:
      "El Plan Esencial ($599 MXN/mes) incluye agenda web personalizada, directorio de clientes y hasta 600 citas con confirmaciones y recordatorios automáticos. El Plan Pro ($899 MXN/mes) añade un Agente de IA entrenado con tus precios, servicios y horarios que atiende y ayuda a agendar 24/7 por WhatsApp.",
  },
  {
    question: "¿La instalación tiene costo o existe contrato forzoso?",
    answer:
      "La instalación es completamente gratuita en ambos planes y no manejamos contratos forzosos ni plazos mínimos. Cada pago cubre un mes de servicio.",
  },
  {
    question: "¿Qué métodos de pago aceptan?",
    answer:
      "Aceptamos Pago Móvil en Venezuela (calculado a la tasa oficial BCV del día), transferencia bancaria CLABE en México, PayPal y Binance (USDT).",
  },
];

export default function HomePage() {
  const [heroReady, setHeroReady] = useState(false);
  const [currency, setCurrency] = useState<CurrencyView>("mxn");
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const stepsRef = useRef<HTMLDivElement>(null);

  const handleLoaderComplete = useCallback(() => {
    setHeroReady(true);
  }, []);

  const activeCurrencyMeta = currencyTabs.find((tab) => tab.id === currency) ?? currencyTabs[0];

  return (
    <MotionConfig reducedMotion="never">
      <PageLoader durationMs={1000} onComplete={handleLoaderComplete} />

      <div className="premium-landing relative overflow-x-clip bg-slate-50 text-slate-900">
        <a href="#contenido" className="landing-skip-link">
          Ir al contenido
        </a>
        <ScrollProgress />
        <SiteHeader />

        <main id="contenido">
          <section
            aria-labelledby="hero-title"
            className="premium-hero relative px-5 pt-16 pb-20 text-center sm:px-8 lg:pt-24 lg:pb-28"
          >
            <div aria-hidden="true" className="arch-guides" />
            <CursorGlow />
            <div
              aria-hidden="true"
              className="aurora-blob top-6 left-[8%] h-80 w-80 bg-emerald-400/30"
            />
            <div
              aria-hidden="true"
              className="aurora-blob top-48 right-[6%] h-96 w-96 bg-teal-400/20 [animation-delay:-6s]"
            />

            <div className="relative mx-auto max-w-[1200px]">
              <motion.p
                initial={{ opacity: 0, y: 12 }}
                animate={heroReady ? { opacity: 1, y: 0 } : { opacity: 0, y: 12 }}
                transition={{ duration: 0.55, ease: [0.22, 1, 0.36, 1] }}
                className="mx-auto inline-flex items-center gap-3 font-mono text-[11px] font-medium tracking-[0.18em] text-emerald-700 uppercase sm:text-xs"
              >
                <span className="h-px w-6 bg-emerald-500/70" aria-hidden="true" />
                Agenda web · WhatsApp Cloud API · Atención 24/7
                <span className="h-px w-6 bg-emerald-500/70" aria-hidden="true" />
              </motion.p>

              <motion.h1
                id="hero-title"
                initial={{ opacity: 0, y: 24, filter: "blur(8px)" }}
                animate={
                  heroReady
                    ? { opacity: 1, y: 0, filter: "blur(0px)" }
                    : { opacity: 0, y: 24, filter: "blur(8px)" }
                }
                transition={{ duration: 0.7, delay: 0.08, ease: [0.22, 1, 0.36, 1] }}
                className="mx-auto mt-6 max-w-4xl text-[clamp(2.65rem,6.2vw,4.85rem)] leading-[1.05] font-medium tracking-[-0.04em] text-slate-900"
              >
                Tu agenda en orden.
                <br />
                <span className="editorial-italic text-emerald-700">Tu tiempo de vuelta.</span>
              </motion.h1>

              <motion.div
                initial={{ opacity: 0, y: 20 }}
                animate={heroReady ? { opacity: 1, y: 0 } : { opacity: 0, y: 20 }}
                transition={{ duration: 0.65, delay: 0.18, ease: [0.22, 1, 0.36, 1] }}
              >
                <p className="mx-auto mt-6 max-w-[640px] text-lg leading-8 text-slate-600 sm:text-xl sm:leading-9">
                  Recibe reservas desde tu propio enlace web, automatiza recordatorios por WhatsApp
                  y atiende a tus clientes las 24 horas con un Agente de IA.
                </p>

                <div className="mt-9 flex flex-col items-stretch justify-center gap-3.5 sm:flex-row sm:items-center">
                  <MagneticWrap className="w-full sm:w-auto">
                    <Button
                      asChild
                      className="landing-cta h-13 w-full gap-2 bg-emerald-600 px-7 text-base font-medium text-white shadow-lg shadow-emerald-500/25 hover:bg-emerald-700 sm:w-auto"
                    >
                      <Link href={ownerBookingPath}>
                        <CalendarDays size={18} aria-hidden="true" />
                        Reservar demostración
                      </Link>
                    </Button>
                  </MagneticWrap>
                  <MagneticWrap className="w-full sm:w-auto" strength={0.14}>
                    <Button
                      asChild
                      variant="outline"
                      className="landing-secondary h-13 w-full gap-2 border-slate-300 bg-white/85 px-6 text-base font-medium text-slate-800 backdrop-blur sm:w-auto"
                    >
                      <Link href="/demo">
                        <Play size={16} className="text-emerald-600" aria-hidden="true" />
                        Explorar demo interactiva
                      </Link>
                    </Button>
                  </MagneticWrap>
                </div>

                <div className="mt-6 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-slate-600">
                  {[
                    "Demostración de 30 min sin tarjeta",
                    "Instalación gratuita",
                    "Sin contratos forzosos",
                  ].map((item) => (
                    <span key={item} className="inline-flex items-center gap-1.5">
                      <Check
                        size={16}
                        strokeWidth={2}
                        className="text-emerald-600"
                        aria-hidden="true"
                      />
                      {item}
                    </span>
                  ))}
                </div>
              </motion.div>

              <motion.div
                initial={{ opacity: 0, y: 36 }}
                animate={heroReady ? { opacity: 1, y: 0 } : { opacity: 0, y: 36 }}
                transition={{ duration: 0.8, delay: 0.28, ease: [0.22, 1, 0.36, 1] }}
                className="mx-auto mt-14 max-w-[1120px] sm:mt-18"
              >
                <ScrollTilt>
                  <div className="landing-preview-frame relative rounded-2xl p-2 shadow-2xl shadow-emerald-900/10 sm:p-3.5">
                    <ProductPreview />
                  </div>
                </ScrollTilt>
              </motion.div>

              <motion.div
                variants={stagger}
                initial="hidden"
                whileInView="visible"
                viewport={revealViewport}
                className="mx-auto mt-14 grid max-w-[1120px] grid-cols-2 gap-3.5 sm:gap-4 lg:grid-cols-4"
              >
                {proofMetrics.map(({ value, label, detail }) => (
                  <motion.div
                    key={label}
                    variants={fadeUp}
                    className="rim-card rounded-2xl px-5 py-5 text-left transition-colors hover:border-emerald-300/70"
                  >
                    <p className="font-mono text-3xl font-semibold tracking-tight tabular-nums text-emerald-700 sm:text-4xl">
                      {value}
                    </p>
                    <p className="mt-2 text-sm font-medium text-slate-900">{label}</p>
                    <p className="mt-1 text-xs leading-5 text-slate-500">{detail}</p>
                  </motion.div>
                ))}
              </motion.div>

              <div className="mx-auto mt-14 max-w-4xl">
                <p className="font-mono text-[11px] font-medium tracking-[0.18em] text-slate-500 uppercase">
                  Diseñado para negocios de servicios
                </p>
                <div className="marquee mt-5">
                  <ul className="marquee-track text-sm font-medium text-slate-600 sm:text-base">
                    {[...industries, ...industries].map((industry, index) => (
                      <li
                        key={`${industry}-${index}`}
                        aria-hidden={index >= industries.length ? true : undefined}
                        className="flex items-center gap-12 whitespace-nowrap"
                      >
                        {industry}
                        <span className="size-1.5 rounded-full bg-emerald-400" aria-hidden="true" />
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
          </section>

          <WhatsAppShowcase />

          <section
            id="funcionalidades"
            aria-labelledby="features-title"
            className="relative mx-auto max-w-[1200px] scroll-mt-14 px-5 py-24 sm:px-8 lg:py-32"
          >
            <div className="aurora-divider absolute inset-x-8 top-0" aria-hidden="true" />
            <ScrollReveal className="mx-auto max-w-2xl text-center">
              <p className="eyebrow">MENOS PESTAÑAS. MÁS CLARIDAD.</p>
              <h2 id="features-title" className="landing-heading mt-4 text-slate-900">
                Todo lo esencial.
                <br />
                <span className="editorial-italic text-emerald-700">
                  Justo donde lo necesitas.
                </span>
              </h2>
              <p className="mt-6 text-lg leading-8 text-slate-600">
                Una plataforma rápida y profesional para controlar reservas, clientes y mensajería
                desde tu celular o computadora.
              </p>
            </ScrollReveal>
            <motion.div
              variants={stagger}
              initial="hidden"
              whileInView="visible"
              viewport={revealViewport}
              className="mt-14 grid gap-4 sm:grid-cols-2 lg:mt-16 lg:grid-cols-6"
            >
              {features.map(({ Icon, title, text, label, span, micro }) => (
                <SpotlightCard
                  key={title}
                  className={`landing-feature group flex flex-col rounded-2xl border border-slate-200 bg-white p-7 shadow-sm transition-all hover:-translate-y-1 hover:shadow-md sm:p-8 ${span}`}
                >
                  <div className="mb-6 flex size-12 items-center justify-center rounded-2xl border border-emerald-200/70 bg-emerald-50 text-emerald-600 transition-all duration-300 group-hover:scale-110 group-hover:-rotate-6 group-hover:bg-primary group-hover:text-pure">
                    <Icon size={24} strokeWidth={1.6} aria-hidden="true" />
                  </div>
                  <h3 className="text-xl leading-7 font-medium tracking-[-0.02em] text-slate-900">
                    {title}
                  </h3>
                  <p className="mt-3 text-base leading-7 text-slate-600">{text}</p>
                  {micro}
                  <p className="mt-auto pt-6 font-mono text-[11px] font-medium tracking-wide text-emerald-700">
                    {label}
                  </p>
                </SpotlightCard>
              ))}
            </motion.div>
          </section>

          <ImpactCalculator />

          <section
            id="como-funciona"
            aria-labelledby="steps-title"
            className="relative mx-auto max-w-[1200px] scroll-mt-14 px-5 py-24 sm:px-8 lg:py-32"
          >
            <div className="aurora-divider absolute inset-x-8 top-0" aria-hidden="true" />
            <ScrollReveal className="mx-auto max-w-2xl text-center">
              <p className="eyebrow">UN COMIENZO SENCILLO</p>
              <h2 id="steps-title" className="landing-heading mt-4 text-slate-900">
                Del primer clic
                <br />
                <span className="editorial-italic text-emerald-700">a tu próxima cita.</span>
              </h2>
              <p className="mt-6 text-lg leading-8 text-slate-600">
                Sin configuraciones complejas. Te acompañamos para dejar tu agenda y tu WhatsApp
                funcionando desde el primer día.
              </p>
            </ScrollReveal>
            <motion.div
              ref={stepsRef}
              variants={stagger}
              initial="hidden"
              whileInView="visible"
              viewport={revealViewport}
              className="relative mt-14 grid gap-6 md:grid-cols-3 lg:mt-16"
            >
              <ScrollTimelineTrack targetRef={stepsRef} />
              {steps.map(({ number, Icon, title, text }) => (
                <SpotlightCard
                  key={number}
                  className="landing-feature group relative rounded-2xl border border-slate-200 bg-white p-8 shadow-sm transition-all hover:-translate-y-1 hover:shadow-md"
                >
                  <div className="flex items-center justify-between">
                    <span className="flex size-12 items-center justify-center rounded-full border border-emerald-200 bg-emerald-50 font-mono text-sm font-semibold text-emerald-700 transition-colors duration-300 group-hover:bg-primary group-hover:text-pure">
                      {number}
                    </span>
                    <Icon
                      size={20}
                      strokeWidth={1.6}
                      className="text-slate-400 transition-colors group-hover:text-emerald-600"
                      aria-hidden="true"
                    />
                  </div>
                  <h3 className="mt-7 text-xl font-medium tracking-[-0.02em] text-slate-900">
                    {title}
                  </h3>
                  <p className="mt-3.5 text-base leading-7 text-slate-600">{text}</p>
                </SpotlightCard>
              ))}
            </motion.div>
          </section>

          <section
            id="precios"
            aria-labelledby="pricing-title"
            className="relative scroll-mt-14 px-5 py-24 sm:px-8 lg:py-32"
          >
            <div className="aurora-divider absolute inset-x-8 top-0" aria-hidden="true" />
            <div className="mx-auto max-w-[1040px]">
              <ScrollReveal className="mx-auto max-w-2xl text-center">
                <p className="eyebrow">PRECIOS TRANSPARENTES</p>
                <h2 id="pricing-title" className="landing-heading mt-4 text-slate-900">
                  Un pequeño cambio.
                  <br />
                  <span className="editorial-italic text-emerald-700">Mucho más tiempo.</span>
                </h2>
                <p className="mt-6 text-lg leading-8 text-slate-600">
                  Ambos planes incluyen instalación gratuita y pago mensual sin contratos forzosos.
                </p>

                {/* Selector interactivo de moneda y medio de pago */}
                <div className="mt-8 inline-flex flex-col items-center gap-2.5">
                  <div
                    role="tablist"
                    aria-label="Moneda de visualización de precios"
                    className="inline-flex flex-wrap items-center justify-center gap-1 rounded-full border border-slate-200/80 bg-white/90 p-1 shadow-xs backdrop-blur"
                  >
                    {currencyTabs.map((tab) => {
                      const active = tab.id === currency;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setCurrency(tab.id)}
                          className={`relative rounded-full px-4 py-1.5 text-xs font-medium transition-colors sm:text-sm ${
                            active ? "text-emerald-800" : "text-slate-500 hover:text-slate-900"
                          }`}
                        >
                          {active && (
                            <motion.span
                              layoutId="currency-pill"
                              transition={{ type: "spring", stiffness: 420, damping: 32 }}
                              className="absolute inset-0 rounded-full border border-emerald-200/80 bg-emerald-50"
                            />
                          )}
                          <span className="relative">{tab.label}</span>
                        </button>
                      );
                    })}
                  </div>
                  <p className="font-mono text-[11px] text-slate-500">{activeCurrencyMeta.hint}</p>
                </div>
              </ScrollReveal>

              <motion.div
                variants={stagger}
                initial="hidden"
                whileInView="visible"
                viewport={revealViewport}
                className="mx-auto mt-12 grid max-w-xl gap-6 md:max-w-none md:grid-cols-2 lg:mt-14"
              >
                {commercialPlans.map((plan) => {
                  const meta = planMeta[plan.id] ?? { usdRef: 30, subtitle: "" };
                  const featured = Boolean(meta.featured);

                  const displayPrice =
                    currency === "mxn"
                      ? { main: `$${plan.monthlyAmount}`, unit: "MXN / mes", secondary: `Ref. $${meta.usdRef} USD` }
                      : currency === "usd"
                        ? { main: `$${meta.usdRef}`, unit: "USD / mes", secondary: `$${plan.monthlyAmount} MXN` }
                        : currency === "usdt"
                          ? { main: `$${meta.usdRef}`, unit: "USDT / mes", secondary: "Binance Pay / ID" }
                          : { main: `$${meta.usdRef}`, unit: "USD a tasa BCV", secondary: "Pago Móvil Venezuela" };

                  return (
                    <motion.article
                      key={plan.id}
                      variants={fadeUp}
                      aria-labelledby={`${plan.id}-plan-title`}
                      className={`relative flex flex-col rounded-2xl p-8 md:p-10 ${
                        featured
                          ? "landing-pro beam border-2 border-primary bg-white"
                          : "landing-trial border border-slate-200 bg-white shadow-sm"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <h3
                            id={`${plan.id}-plan-title`}
                            className="text-2xl font-medium tracking-tight text-slate-900"
                          >
                            Plan {plan.name}
                          </h3>
                          <p className="mt-2 text-sm leading-6 text-slate-600">{meta.subtitle}</p>
                        </div>
                        {meta.badge && (
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary px-3 py-1 text-xs font-semibold text-pure shadow-sm">
                            <Sparkles size={12} aria-hidden="true" />
                            {meta.badge}
                          </span>
                        )}
                      </div>

                      <div className="mt-7 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
                        <AnimatePresence mode="wait">
                          <motion.span
                            key={`${plan.id}-${currency}`}
                            initial={{ opacity: 0, y: 10 }}
                            animate={{ opacity: 1, y: 0 }}
                            exit={{ opacity: 0, y: -10 }}
                            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                            className="text-[54px] leading-none font-semibold tracking-[-0.05em] tabular-nums text-slate-900 sm:text-[60px]"
                          >
                            {displayPrice.main}
                          </motion.span>
                        </AnimatePresence>
                        <span className="text-base text-slate-500">{displayPrice.unit}</span>
                        <span className="ml-auto rounded-full border border-emerald-200/80 bg-emerald-50 px-2.5 py-1 font-mono text-[11px] font-medium text-emerald-800">
                          {displayPrice.secondary}
                        </span>
                      </div>
                      <p className="mt-3 text-xs font-medium text-emerald-700">
                        ✓ Instalación gratuita · Sin permanencia mínima
                      </p>

                      <div className="my-7 h-px bg-slate-200/80" aria-hidden="true" />

                      <ul className="space-y-4" aria-label={`Funciones del plan ${plan.name}`}>
                        {plan.features.map((feature) => (
                          <li
                            key={feature}
                            className="flex items-start gap-3 text-base leading-6 text-slate-700"
                          >
                            <CircleCheck
                              size={18}
                              strokeWidth={1.7}
                              className="mt-0.5 shrink-0 text-emerald-600"
                              aria-hidden="true"
                            />
                            {feature}
                          </li>
                        ))}
                      </ul>

                      <div className="mt-auto pt-9">
                        <Button
                          asChild
                          variant={featured ? "default" : "outline"}
                          className={
                            featured
                              ? "landing-cta h-12 w-full text-base font-medium"
                              : "landing-secondary h-12 w-full border-slate-300 bg-white text-base font-medium text-slate-900"
                          }
                        >
                          <Link href={ownerBookingPath}>
                            Reservar demostración
                            <ArrowUpRight size={17} aria-hidden="true" />
                          </Link>
                        </Button>
                      </div>
                    </motion.article>
                  );
                })}
              </motion.div>

              <ScrollReveal className="rim-card mt-8 rounded-2xl p-6 sm:p-7">
                <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex items-center gap-3">
                    <span className="flex size-10 shrink-0 items-center justify-center rounded-xl border border-emerald-200/70 bg-emerald-50 text-emerald-700">
                      <CreditCard size={19} aria-hidden="true" />
                    </span>
                    <div>
                      <p className="text-sm font-medium text-slate-900">
                        Métodos de pago flexibles en Latinoamérica
                      </p>
                      <p className="text-xs text-slate-500">
                        Activa tu plan mensual con el medio que prefieras
                      </p>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-2.5 sm:flex sm:flex-wrap">
                    {paymentMethods.map(({ name, detail }) => (
                      <div
                        key={name}
                        className="rounded-xl border border-slate-200/80 bg-slate-50 px-3 py-2 text-left"
                      >
                        <p className="text-xs font-medium text-slate-800">{name}</p>
                        <p className="text-[11px] text-slate-500">{detail}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </ScrollReveal>

              <ScrollReveal className="mx-auto mt-24 max-w-[820px]">
                <p className="eyebrow text-center">PREGUNTAS FRECUENTES</p>
                <h3 className="mt-3 mb-8 text-center text-3xl font-medium tracking-tight text-slate-900">
                  Antes de empezar
                </h3>
                <div className="space-y-3">
                  {questions.map(({ question, answer }, index) => {
                    const isOpen = openFaq === index;
                    return (
                      <div
                        key={question}
                        className={`rim-card overflow-hidden rounded-2xl transition-colors ${
                          isOpen ? "border-emerald-300/70" : ""
                        }`}
                      >
                        <button
                          type="button"
                          aria-expanded={isOpen}
                          onClick={() => setOpenFaq(isOpen ? null : index)}
                          className="flex w-full items-center justify-between gap-5 px-6 py-5 text-left text-base font-medium text-slate-900 sm:text-lg"
                        >
                          <span>{question}</span>
                          <motion.span
                            animate={{ rotate: isOpen ? 45 : 0 }}
                            transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                            className="flex size-8 shrink-0 items-center justify-center rounded-full border border-emerald-200/80 bg-emerald-50 text-emerald-700"
                          >
                            <Plus size={17} strokeWidth={1.8} aria-hidden="true" />
                          </motion.span>
                        </button>
                        <AnimatePresence initial={false}>
                          {isOpen && (
                            <motion.div
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: "auto", opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              transition={{ duration: 0.28, ease: [0.22, 1, 0.36, 1] }}
                            >
                              <p className="max-w-2xl px-6 pb-5 text-sm leading-7 text-slate-600 sm:text-base sm:leading-8">
                                {answer}
                              </p>
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    );
                  })}
                </div>
              </ScrollReveal>
            </div>
          </section>

          <section
            aria-labelledby="closing-title"
            className="px-5 py-20 text-center sm:px-8 lg:py-28"
          >
            <ScrollReveal>
              <div className="void-panel relative mx-auto max-w-[1136px] overflow-hidden rounded-3xl px-6 py-20 sm:px-12 sm:py-24">
                <div aria-hidden="true" className="aurora-divider absolute inset-x-0 top-0" />
                <p className="relative font-mono text-[11px] font-medium tracking-[0.18em] text-emerald-300 uppercase">
                  Instalación gratuita incluida · Sin contratos
                </p>
                <h2 id="closing-title" className="landing-heading relative mx-auto mt-5 max-w-2xl">
                  Haz espacio para{" "}
                  <span className="editorial-italic text-emerald-300">lo que viene.</span>
                </h2>
                <p className="relative mx-auto mt-5 max-w-xl text-base leading-8 text-emerald-100/80 sm:text-lg">
                  Elige un horario y prueba el mismo proceso de reserva y avisos por WhatsApp que
                  usarán tus clientes.
                </p>
                <div className="relative mt-9 flex flex-col items-center justify-center gap-3.5 sm:flex-row">
                  <MagneticWrap>
                    <Button
                      asChild
                      className="landing-cta h-12 px-7 text-base font-medium shadow-[0_0_40px_#10b98166]"
                    >
                      <Link href={ownerBookingPath}>
                        Reservar ahora
                        <ArrowUpRight size={18} aria-hidden="true" />
                      </Link>
                    </Button>
                  </MagneticWrap>
                  <Button
                    asChild
                    variant="outline"
                    className="h-12 border-emerald-400/30 bg-white/5 px-6 text-base text-emerald-50 backdrop-blur hover:border-emerald-300/60 hover:bg-emerald-500/15 hover:text-white"
                  >
                    <Link href="/demo">Explorar demo interactiva</Link>
                  </Button>
                </div>
              </div>
            </ScrollReveal>
          </section>
        </main>

        <footer className="border-t border-slate-200/80 bg-white/70 px-5 pt-14 pb-10 backdrop-blur sm:px-8">
          <div className="mx-auto max-w-[1136px]">
            <div className="grid gap-10 pb-10 md:grid-cols-[1.4fr_1fr_1fr]">
              <div>
                <Brand />
                <p className="mt-4 max-w-sm text-sm leading-6 text-slate-600">
                  Plataforma de agendamiento web y automatización comercial por WhatsApp Cloud API
                  para negocios de servicios.
                </p>
                <div className="mt-5 inline-flex items-center gap-2 rounded-full border border-emerald-200/80 bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">
                  <span className="size-2 rounded-full bg-emerald-500" aria-hidden="true" />
                  Operativo · WhatsApp Cloud API
                </div>
              </div>

              <div>
                <p className="text-xs font-semibold tracking-[0.14em] text-slate-500 uppercase">
                  Producto
                </p>
                <ul className="mt-4 space-y-2.5 text-sm text-slate-600">
                  <li>
                    <a href="#whatsapp-ia" className="transition-colors hover:text-primary">
                      WhatsApp + CodescIA
                    </a>
                  </li>
                  <li>
                    <a href="#funcionalidades" className="transition-colors hover:text-primary">
                      Funcionalidades
                    </a>
                  </li>
                  <li>
                    <a href="#impacto" className="transition-colors hover:text-primary">
                      Simulador de impacto
                    </a>
                  </li>
                  <li>
                    <a href="#precios" className="transition-colors hover:text-primary">
                      Planes y precios
                    </a>
                  </li>
                  <li>
                    <Link href="/demo" className="transition-colors hover:text-primary">
                      Demo interactiva
                    </Link>
                  </li>
                </ul>
              </div>

              <div>
                <p className="text-xs font-semibold tracking-[0.14em] text-slate-500 uppercase">
                  Cuenta y legal
                </p>
                <ul className="mt-4 space-y-2.5 text-sm text-slate-600">
                  <li>
                    <Link href={ownerBookingPath} className="transition-colors hover:text-primary">
                      Agendar demostración
                    </Link>
                  </li>
                  <li>
                    <Link href="/login" className="transition-colors hover:text-primary">
                      Iniciar sesión
                      <ArrowUpRight size={13} className="ml-1 inline" aria-hidden="true" />
                    </Link>
                  </li>
                  <li>
                    <Link href="/privacidad" className="transition-colors hover:text-primary">
                      Privacidad
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/eliminacion-de-datos"
                      className="transition-colors hover:text-primary"
                    >
                      Eliminación de datos
                    </Link>
                  </li>
                </ul>
              </div>
            </div>

            <div className="flex flex-col items-center justify-between gap-3 border-t border-slate-200/80 pt-6 text-xs text-slate-500 sm:flex-row">
              <p>Menos pendientes. Más posibilidades.</p>
              <p className="inline-flex items-center gap-1.5">
                <Globe2 size={13} className="text-emerald-600" aria-hidden="true" />
                Reservas - Codesc · CodescIA · Agenda web y WhatsApp Cloud
              </p>
            </div>
          </div>
        </footer>
      </div>
    </MotionConfig>
  );
}
