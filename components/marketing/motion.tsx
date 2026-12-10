"use client";

import { useEffect, useRef, type ComponentProps, type ReactNode } from "react";
import {
  animate,
  motion,
  useInView,
  useMotionValue,
  useScroll,
  useSpring,
  useTransform,
  type Variants,
} from "framer-motion";
import { cn } from "@/lib/utils";

export const fadeUp: Variants = {
  hidden: { opacity: 0, y: 26, scale: 0.985 },
  visible: {
    opacity: 1,
    y: 0,
    scale: 1,
    transition: { duration: 0.65, ease: [0.22, 1, 0.36, 1] },
  },
};

export const stagger: Variants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.1 } },
};

// `amount: "some"` garantiza que el scroll trigger dispare siempre en laptops y pantallas PC de cualquier altura.
export const revealViewport = { once: true, amount: "some" as const, margin: "0px 0px -48px 0px" };

/** Barra fina de progreso de lectura con resplandor en la punta. */
export function ScrollProgress() {
  const { scrollYProgress } = useScroll();
  const scaleX = useSpring(scrollYProgress, { stiffness: 180, damping: 28, restDelta: 0.001 });
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 top-0 z-50 h-[2.5px] bg-transparent"
    >
      <motion.div
        style={{ scaleX }}
        className="h-full origin-left bg-gradient-to-r from-emerald-700 via-emerald-400 to-teal-300 shadow-[0_0_12px_rgba(16,185,129,0.7)]"
      />
    </div>
  );
}

/** Envoltorio de revelación al hacer scroll confiable en cualquier viewport de escritorio o móvil. */
export function ScrollReveal({
  children,
  className,
  delay = 0,
  y = 28,
}: {
  children: ReactNode;
  className?: string;
  delay?: number;
  y?: number;
}) {
  return (
    <motion.div
      initial={{ opacity: 0, y, scale: 0.985 }}
      whileInView={{ opacity: 1, y: 0, scale: 1 }}
      viewport={revealViewport}
      transition={{ duration: 0.65, delay, ease: [0.22, 1, 0.36, 1] }}
      className={className}
    >
      {children}
    </motion.div>
  );
}

/** Tarjeta con luz especular que sigue al cursor (spotlight) y entrada en cascada. */
export function SpotlightCard({
  className,
  children,
  ...props
}: ComponentProps<typeof motion.article>) {
  return (
    <motion.article
      variants={fadeUp}
      onPointerMove={(event) => {
        const rect = event.currentTarget.getBoundingClientRect();
        event.currentTarget.style.setProperty("--mx", `${event.clientX - rect.left}px`);
        event.currentTarget.style.setProperty("--my", `${event.clientY - rect.top}px`);
      }}
      className={cn("spotlight", className)}
      {...props}
    >
      {children}
    </motion.article>
  );
}

/** Contador que sube hasta su valor al entrar en pantalla. */
export function CountUp({
  value,
  pad = 2,
  prefix = "",
  suffix = "",
}: {
  value: number;
  pad?: number;
  prefix?: string;
  suffix?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, amount: "some" });
  useEffect(() => {
    const node = ref.current;
    if (!node || !inView) return;
    const controls = animate(0, value, {
      duration: 1.15,
      ease: [0.22, 1, 0.36, 1],
      onUpdate: (latest) => {
        node.textContent = `${prefix}${String(Math.round(latest)).padStart(pad, "0")}${suffix}`;
      },
    });
    return () => controls.stop();
  }, [inView, value, pad, prefix, suffix]);
  return (
    <span ref={ref} className="tabular-nums">
      {`${prefix}${String(value).padStart(pad, "0")}${suffix}`}
    </span>
  );
}

/**
 * Elevación 3D ligada al scroll real (ScrollTrigger):
 * la tarjeta parte con inclinación perspectiva sutil y se asienta plana conforme baja el scroll.
 */
export function ScrollTilt({ children, className }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start 0.95", "center 0.45"],
  });
  const smooth = useSpring(scrollYProgress, { stiffness: 120, damping: 24, mass: 0.6 });
  const rotateX = useTransform(smooth, [0, 1], [11, 0]);
  const scale = useTransform(smooth, [0, 1], [0.945, 1]);
  const y = useTransform(smooth, [0, 1], [34, 0]);

  return (
    <div ref={ref} className={cn("relative", className)} style={{ perspective: 1500 }}>
      <motion.div
        className="scroll-tilt-content"
        style={{ rotateX, scale, y, transformOrigin: "50% 0%" }}
      >
        {children}
      </motion.div>
    </div>
  );
}

/** Desplazamiento parallax suave ligado al progreso de scroll de su contenedor. */
export function ScrollParallax({
  children,
  className,
  offset = 32,
}: {
  children: ReactNode;
  className?: string;
  offset?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start end", "end start"],
  });
  const smooth = useSpring(scrollYProgress, { stiffness: 110, damping: 26 });
  const y = useTransform(smooth, [0, 1], [offset, -offset]);
  return (
    <div ref={ref} className={cn("relative", className)}>
      <motion.div style={{ y }}>{children}</motion.div>
    </div>
  );
}

/** Línea de progreso horizontal que se dibuja al hacer scroll en la sección de pasos. */
export function ScrollTimelineTrack({ targetRef }: { targetRef: React.RefObject<HTMLElement | null> }) {
  const { scrollYProgress } = useScroll({
    target: targetRef,
    offset: ["start 0.8", "end 0.55"],
  });
  const scaleX = useSpring(scrollYProgress, { stiffness: 130, damping: 26 });
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute top-14 right-[16%] left-[16%] hidden h-[2px] overflow-hidden rounded-full bg-slate-200/80 md:block"
    >
      <motion.div
        style={{ scaleX }}
        className="h-full origin-left bg-gradient-to-r from-emerald-600 via-emerald-400 to-teal-300 shadow-[0_0_12px_rgba(16,185,129,0.55)]"
      />
    </div>
  );
}

/** Atrae sutilmente un botón hacia el cursor en PC para una respuesta táctil premium. */
export function MagneticWrap({
  children,
  className,
  strength = 0.18,
}: {
  children: ReactNode;
  className?: string;
  strength?: number;
}) {
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const springX = useSpring(x, { stiffness: 260, damping: 20, mass: 0.4 });
  const springY = useSpring(y, { stiffness: 260, damping: 20, mass: 0.4 });

  return (
    <motion.div
      style={{ x: springX, y: springY }}
      onPointerMove={(event) => {
        if (event.pointerType !== "mouse") return;
        const rect = event.currentTarget.getBoundingClientRect();
        const offsetX = (event.clientX - (rect.left + rect.width / 2)) * strength;
        const offsetY = (event.clientY - (rect.top + rect.height / 2)) * strength;
        x.set(offsetX);
        y.set(offsetY);
      }}
      onPointerLeave={() => {
        x.set(0);
        y.set(0);
      }}
      className={cn("inline-flex", className)}
    >
      {children}
    </motion.div>
  );
}

// Posiciones deterministas (evita diferencias entre servidor y cliente).
const stars = Array.from({ length: 46 }, (_, index) => {
  const seed = (index * 9301 + 49297) % 233280;
  const a = seed / 233280;
  const b = ((seed * 7 + 13) % 233280) / 233280;
  return {
    left: `${(a * 100).toFixed(2)}%`,
    top: `${(b * 100).toFixed(2)}%`,
    size: index % 7 === 0 ? 3 : index % 3 === 0 ? 2 : 1.5,
    delay: `${((index * 0.37) % 5).toFixed(2)}s`,
    duration: `${(3 + (index % 5)).toString()}s`,
  };
});

/** Campo de estrellas titilantes; `tone` ajusta el contraste para fondos claros u oscuros. */
export function StarField({ tone = "light" }: { tone?: "light" | "dark" }) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
      {stars.map((star, index) => (
        <span
          key={index}
          className={cn("star", tone === "dark" ? "star-dark" : "star-light")}
          style={{
            left: star.left,
            top: star.top,
            width: star.size,
            height: star.size,
            animationDelay: star.delay,
            animationDuration: star.duration,
          }}
        />
      ))}
    </div>
  );
}

/** Halo ambiental que sigue al cursor dentro de la portada. */
export function CursorGlow() {
  return (
    <div
      aria-hidden="true"
      className="cursor-glow"
      ref={(node) => {
        const host = node?.parentElement;
        if (!node || !host) return;
        const move = (event: PointerEvent) => {
          const rect = host.getBoundingClientRect();
          node.style.setProperty("--gx", `${event.clientX - rect.left}px`);
          node.style.setProperty("--gy", `${event.clientY - rect.top}px`);
        };
        host.addEventListener("pointermove", move);
        return () => host.removeEventListener("pointermove", move);
      }}
    />
  );
}
