import Link from "next/link";
import { Check, CreditCard, LockKeyhole } from "lucide-react";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { requireCompany } from "@/lib/tenant";
import { hasActiveSubscription, trialDaysRemaining } from "@/lib/subscription";
import { signOut } from "@/app/actions/auth";
import { pricing } from "@/lib/pricing";
import { ownerBookingPath } from "@/lib/public-booking";

export default async function SubscriptionPage() {
  const { company } = await requireCompany();
  const active = hasActiveSubscription(company);
  const checkouts = {
    PRO: process.env.BILLING_ESSENTIAL_CHECKOUT_URL,
    PREMIUM: process.env.BILLING_PRO_CHECKOUT_URL,
  };
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col items-center justify-center px-6 py-16 text-center">
      <Brand />
      <span className="mt-12 flex size-16 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-700">
        {active ? <CreditCard size={27} /> : <LockKeyhole size={27} />}
      </span>
      <h1 className="mt-7 text-3xl font-medium tracking-tight">
        {active ? "Tu espacio sigue creciendo." : "Sigamos haciendo espacio."}
      </h1>
      <p className="mt-4 text-base leading-7 text-slate-500">
        {active
          ? company.internal_owner_access
            ? `${company.name} tiene acceso interno de propietario, sin vencimiento de prueba ni cuota de mensajes del SaaS.`
            : company.subscription_status === "trial"
              ? `A ${company.name} le quedan ${trialDaysRemaining(company.trial_ends_at)} días de prueba.`
              : `${company.name} tiene una suscripción activa.`
          : "Tu prueba ha terminado o tu suscripción requiere atención. Activa tu plan para volver a gestionar tus reservas."}
      </p>
      {company.internal_owner_access ? (
        <section className="pricing-glow mt-7 w-full max-w-lg rounded-2xl px-6 py-7">
          <h2 className="text-xl font-medium">Cuenta del propietario</h2>
          <p className="mt-3 text-4xl font-medium text-slate-900">Sin límite interno</p>
          <p className="mt-3 text-base leading-7 text-slate-600">
            Las tarifas y los límites de Meta siguen aplicándose al uso de WhatsApp.
          </p>
        </section>
      ) : (
        <div className="mt-7 grid w-full gap-5 text-left md:grid-cols-2">
          {pricing.plans.map((plan) => {
            const checkout = checkouts[plan.id];
            const validCheckout =
              checkout && URL.canParse(checkout) && new URL(checkout).protocol === "https:";
            return (
              <section
                key={plan.id}
                className="flex flex-col rounded-2xl border border-slate-200 p-6"
              >
                <h2 className="text-xl font-medium">{plan.name}</h2>
                <p className="mt-3 text-4xl font-medium text-slate-900">
                  ${plan.priceMXN}
                  <span className="ml-2 text-base font-normal text-slate-600">
                    {pricing.currency}/{pricing.period}
                  </span>
                </p>
                <p className="mt-2 font-medium text-emerald-700">{pricing.installation}</p>
                <ul className="my-6 space-y-3">
                  {plan.features.map((feature) => (
                    <li
                      key={feature}
                      className="flex items-start gap-3 text-sm leading-6 text-slate-600"
                    >
                      <Check
                        size={16}
                        aria-hidden="true"
                        className="mt-1 shrink-0 text-emerald-600"
                      />
                      {feature}
                    </li>
                  ))}
                </ul>
                <Button asChild className="mt-auto h-11 w-full">
                  {validCheckout ? (
                    <a href={checkout} aria-label={`Continuar al pago de ${plan.name}`}>
                      Continuar al pago
                    </a>
                  ) : (
                    <Link
                      href={ownerBookingPath}
                      aria-label={`Reservar una demostración de ${plan.name}`}
                    >
                      Reservar una demostración
                    </Link>
                  )}
                </Button>
              </section>
            );
          })}
        </div>
      )}
      {active && (
        <Link href="/dashboard/calendario" className="mt-6 text-sm font-medium text-emerald-700">
          Volver a mi agenda
        </Link>
      )}
      {!active && (
        <Link
          href="/dashboard/whatsapp"
          className="mt-6 text-base font-medium text-emerald-700 underline underline-offset-4"
        >
          Configurar mi WhatsApp
        </Link>
      )}
      <form action={signOut}>
        <Button variant="link" className="mt-5 text-xs text-slate-400">
          Cerrar sesión
        </Button>
      </form>
    </main>
  );
}
