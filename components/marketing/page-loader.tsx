"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { CalendarCheck2 } from "lucide-react";
import { brand } from "@/lib/brand";

interface PageLoaderProps {
  durationMs?: number;
  onComplete?: () => void;
}

/**
 * Pantalla de carga editorial de 1 segundo al entrar a la página.
 * Se sincroniza con la coreografía de entrada del hero mediante `onComplete`.
 */
export function PageLoader({ durationMs = 1000, onComplete }: PageLoaderProps) {
  const [visible, setVisible] = useState(true);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    const start = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const elapsed = now - start;
      const ratio = Math.min(elapsed / durationMs, 1);
      // Curva cúbica suave para que acelere al inicio y asiente limpio en 100%.
      const eased = 1 - Math.pow(1 - ratio, 3);
      setProgress(Math.round(eased * 100));

      if (ratio < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        setVisible(false);
        onComplete?.();
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [durationMs, onComplete]);

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          key="page-loader"
          role="status"
          aria-live="polite"
          aria-label={`Cargando ${brand.name}`}
          initial={{ y: "0%", opacity: 1 }}
          exit={{
            y: "-100%",
            transition: { duration: 0.58, ease: [0.76, 0, 0.24, 1] },
          }}
          className="page-loader-surface fixed inset-0 z-[100] flex flex-col items-center justify-center px-6"
        >
          <div className="relative flex w-full max-w-xs flex-col items-center">
            <motion.div
              initial={{ scale: 0.86, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
              className="flex items-center gap-3"
            >
              <span className="flex size-11 items-center justify-center rounded-xl bg-primary text-pure shadow-[0_12px_32px_-8px_rgba(16,185,129,0.55)]">
                <CalendarCheck2 size={22} strokeWidth={2.1} aria-hidden="true" />
              </span>
              <div className="text-left leading-none">
                <p className="text-xl font-semibold tracking-tight text-slate-900">
                  {brand.product}
                </p>
                <p className="mt-1 font-mono text-[11px] tracking-[0.18em] text-emerald-700 uppercase">
                  {brand.company}
                </p>
              </div>
            </motion.div>

            <div className="mt-8 w-full">
              <div className="mb-2.5 flex items-center justify-between font-mono text-[11px] tracking-[0.14em] text-slate-500 uppercase">
                <span>Preparando agenda</span>
                <span className="tabular-nums font-medium text-emerald-700">
                  {String(progress).padStart(2, "0")}%
                </span>
              </div>
              <div className="h-[2px] w-full overflow-hidden rounded-full bg-slate-200/80">
                <div
                  className="h-full origin-left bg-gradient-to-r from-emerald-600 via-emerald-400 to-teal-300 transition-[width] duration-75 ease-out"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
