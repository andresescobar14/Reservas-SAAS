"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { ArrowUpRight } from "lucide-react";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { ThemeToggle } from "@/components/theme-toggle";
import { ownerBookingPath } from "@/lib/public-booking";

const links = [
  { id: "whatsapp-ia", label: "WhatsApp IA" },
  { id: "funcionalidades", label: "Producto" },
  { id: "como-funciona", label: "Cómo funciona" },
  { id: "precios", label: "Precios" },
] as const;

export function SiteHeader() {
  const [scrolled, setScrolled] = useState(false);
  const [active, setActive] = useState<string>("");

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 24);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) if (entry.isIntersecting) setActive(entry.target.id);
      },
      { rootMargin: "-40% 0px -52% 0px" },
    );
    for (const { id } of links) {
      const node = document.getElementById(id);
      if (node) observer.observe(node);
    }
    return () => {
      window.removeEventListener("scroll", onScroll);
      observer.disconnect();
    };
  }, []);

  return (
    <header className="sticky top-0 z-40 mx-auto max-w-[1200px] px-4 pt-3.5 sm:px-8 sm:pt-5">
      <motion.nav
        aria-label="Navegación principal"
        data-scrolled={scrolled}
        initial={{ opacity: 0, y: -16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        className="site-nav"
      >
        <div
          className={`flex items-center justify-between gap-2 px-3.5 transition-[min-height] duration-300 sm:gap-4 sm:px-6 ${
            scrolled ? "min-h-14" : "min-h-16"
          }`}
        >
          <Brand />
          <div className="hidden items-center gap-1 text-sm font-medium text-slate-600 lg:flex">
            {links.map(({ id, label }) => (
              <Link
                key={id}
                href={`/#${id}`}
                className="relative rounded-full px-3.5 py-2 transition-colors hover:text-slate-900"
              >
                {active === id && (
                  <motion.span
                    layoutId="nav-active"
                    className="absolute inset-0 rounded-full border border-emerald-200/80 bg-emerald-50"
                    transition={{ type: "spring", stiffness: 380, damping: 32 }}
                  />
                )}
                <span className={`relative ${active === id ? "text-emerald-800" : ""}`}>
                  {label}
                </span>
              </Link>
            ))}
            <Link
              href="/demo"
              className="relative rounded-full px-3.5 py-2 transition-colors hover:text-slate-900"
            >
              Demo
            </Link>
          </div>
          <div className="flex items-center gap-2 sm:gap-3.5">
            <ThemeToggle />
            <Link
              href="/login"
              className="hidden rounded-full px-3 py-2 text-sm font-medium text-slate-600 transition-colors hover:text-slate-900 sm:block"
            >
              Iniciar sesión
            </Link>
            <Button
              asChild
              className="landing-cta h-10 gap-1.5 rounded-full bg-emerald-600 px-3.5 text-sm font-medium text-white shadow-md shadow-emerald-500/20 hover:bg-emerald-700 sm:px-4"
            >
              <Link href={ownerBookingPath}>
                Reservar ahora
                <ArrowUpRight size={15} className="hidden sm:inline" aria-hidden="true" />
              </Link>
            </Button>
          </div>
        </div>
        <div className="flex items-center justify-center gap-5 border-t border-slate-200/70 px-4 py-2.5 text-xs font-medium text-slate-600 sm:text-sm lg:hidden">
          <Link href="/#whatsapp-ia" className="transition-colors hover:text-primary">
            WhatsApp IA
          </Link>
          <Link href="/#funcionalidades" className="transition-colors hover:text-primary">
            Producto
          </Link>
          <Link href="/#precios" className="transition-colors hover:text-primary">
            Precios
          </Link>
          <Link href="/demo" className="transition-colors hover:text-primary">
            Demo
          </Link>
          <Link href="/login" className="transition-colors hover:text-primary sm:hidden">
            Acceder
          </Link>
        </div>
      </motion.nav>
    </header>
  );
}
