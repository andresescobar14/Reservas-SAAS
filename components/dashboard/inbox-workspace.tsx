"use client";

import Link from "next/link";
import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import {
  AlertCircle,
  ArrowDown,
  ArrowLeft,
  ArrowUpRight,
  Bot,
  CalendarDays,
  Check,
  CheckCheck,
  ChevronDown,
  Clock3,
  Copy,
  FileText,
  Image as ImageIcon,
  Info,
  LoaderCircle,
  LockKeyhole,
  MessageCircle,
  MessagesSquare,
  Mic,
  PanelRightClose,
  PanelRightOpen,
  Receipt,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  UserCheck,
  UserRound,
  X,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { createClient } from "@/lib/supabase/client";
import { cn } from "@/lib/utils";
import {
  createPreviewConversations,
  filterConversations,
  formatRemainingWindow,
  latestInboundAt,
  previewReply,
  serviceWindow,
  type InboxConversation,
  type InboxFilter,
  type InboxMessage,
} from "@/lib/inbox";

type Thread = {
  messages: InboxMessage[];
  lastInboundAt: string | null;
  humanMode?: boolean;
  appointment: InboxConversation["appointment"];
  hasMore: boolean;
  nextCursor: string | null;
};

type List = {
  conversations: InboxConversation[];
  connected: boolean;
  hasMore: boolean;
  nextCursor: string | null;
  phoneId: string | null;
};

const deliveryLabel: Record<string, string> = {
  simulated: "Simulado",
  sending: "Enviando",
  accepted: "Aceptado por Meta",
  delivered: "Entregado",
  read: "Leído",
  failed: "Falló",
  unknown: "Por comprobar",
  received: "Recibido",
};

const templates = [
  {
    name: "reserva_confirmacion",
    title: "Confirmación de reserva",
    description: "Confirma una reserva recién creada.",
  },
  {
    name: "recordatorio_cita",
    title: "Recordatorio de cita",
    description: "Recuerda la fecha y hora de una reserva.",
  },
] as const;

const quickReplies = [
  {
    label: "Saludo rápido",
    text: "¡Hola! Con mucho gusto te ayudo por aquí. ¿Qué necesitas revisar?",
  },
  {
    label: "Confirmar cita",
    text: "¡Listo! Tu cita quedó confirmada. Te esperamos puntualmente.",
  },
  {
    label: "Pedir comprobante",
    text: "Cuando realices el pago, por favor envíame la captura del comprobante por este mismo chat para validarlo.",
  },
  {
    label: "Reprogramar",
    text: "Claro, podemos cambiar tu cita sin problema. ¿Qué día y horario te viene mejor?",
  },
] as const;

const avatarTones = [
  "bg-emerald-50 text-emerald-800 ring-emerald-200/70",
  "bg-teal-50 text-teal-800 ring-teal-200/70",
  "bg-sky-50 text-sky-800 ring-sky-200/70",
  "bg-amber-50 text-amber-800 ring-amber-200/70",
] as const;

function Avatar({
  name,
  size = "md",
  online = false,
}: {
  name: string;
  size?: "sm" | "md" | "lg";
  online?: boolean;
}) {
  const hash = [...name].reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
  const tone = avatarTones[hash % avatarTones.length];
  const initials =
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || "")
      .join("") || "?";
  return (
    <span className="relative inline-flex shrink-0">
      <span
        aria-hidden="true"
        className={cn(
          "flex items-center justify-center rounded-full font-semibold tracking-tight ring-1",
          tone,
          size === "sm" && "size-9 text-xs",
          size === "md" && "size-11 text-sm",
          size === "lg" && "size-16 text-lg",
        )}
      >
        {initials}
      </span>
      {online && (
        <span
          aria-hidden="true"
          className="absolute right-0 bottom-0 size-2.5 rounded-full bg-emerald-500 ring-2 ring-card"
        />
      )}
    </span>
  );
}

function formatTime(value: string, timezone: string) {
  return new Intl.DateTimeFormat("es", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: timezone,
  }).format(new Date(value));
}

function dayKey(value: string, timezone: string) {
  return new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: timezone,
  }).format(new Date(value));
}

function formatDayLabel(value: string, now: number, timezone: string) {
  const key = dayKey(value, timezone);
  const todayKey = dayKey(new Date(now).toISOString(), timezone);
  const yesterdayKey = dayKey(new Date(now - 86_400_000).toISOString(), timezone);
  if (key === todayKey) return "Hoy";
  if (key === yesterdayKey) return "Ayer";
  return new Intl.DateTimeFormat("es", {
    weekday: "long",
    day: "numeric",
    month: "short",
    timeZone: timezone,
  }).format(new Date(value));
}

function formatListTimestamp(value: string, now: number, timezone: string) {
  const key = dayKey(value, timezone);
  const todayKey = dayKey(new Date(now).toISOString(), timezone);
  const yesterdayKey = dayKey(new Date(now - 86_400_000).toISOString(), timezone);
  if (key === todayKey) return formatTime(value, timezone);
  if (key === yesterdayKey) return "Ayer";
  return new Intl.DateTimeFormat("es", {
    day: "numeric",
    month: "short",
    timeZone: timezone,
  }).format(new Date(value));
}

function appointmentDate(value: string, timezone: string) {
  return new Intl.DateTimeFormat("es", {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: timezone,
  }).format(new Date(value));
}

// Renderiza *negritas* de WhatsApp de forma segura sin HTML crudo.
function formatWhatsAppInline(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  const regex = /\*([^*\n]+)\*/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    if (match.index > lastIndex) parts.push(text.slice(lastIndex, match.index));
    parts.push(
      <strong key={match.index} className="font-semibold">
        {match[1]}
      </strong>,
    );
    lastIndex = match.index + match[0].length;
  }
  if (lastIndex < text.length) parts.push(text.slice(lastIndex));
  return parts;
}

function renderMessageBody(body: string) {
  if (body.startsWith("[Nota de voz]: ")) {
    const transcript = body.slice("[Nota de voz]: ".length);
    return (
      <div className="space-y-1.5">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/12 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
          <Mic size={11} /> Nota de voz transcrita
        </span>
        <p className="whitespace-pre-wrap break-words text-[15px] leading-[1.6] [overflow-wrap:anywhere]">
          {formatWhatsAppInline(transcript)}
        </p>
      </div>
    );
  }
  if (body === "[Comprobante de pago adjunto]") {
    return (
      <span className="inline-flex items-center gap-2 rounded-lg bg-muted/80 px-3 py-1.5 text-sm font-medium">
        <Receipt size={15} className="text-emerald-700" /> Comprobante de pago adjunto
      </span>
    );
  }
  if (body === "[Imagen o documento adjunto]") {
    return (
      <span className="inline-flex items-center gap-2 rounded-lg bg-muted/80 px-3 py-1.5 text-sm font-medium">
        <ImageIcon size={15} className="text-emerald-700" /> Imagen o documento adjunto
      </span>
    );
  }
  return (
    <p className="whitespace-pre-wrap break-words text-[15px] leading-[1.6] [overflow-wrap:anywhere]">
      {formatWhatsAppInline(body)}
    </p>
  );
}

function mergeMessages(previous: InboxMessage[], incoming: InboxMessage[]) {
  return [...new Map([...previous, ...incoming].map((m) => [m.id, m])).values()].sort(
    (a, b) => Date.parse(a.sentAt) - Date.parse(b.sentAt),
  );
}

export function InboxWorkspace({
  companyName,
  companyId,
  apiUrl,
  timezone,
  referenceTime,
  demo = false,
}: {
  companyName: string;
  companyId?: string;
  apiUrl?: string;
  timezone: string;
  referenceTime: string;
  demo?: boolean;
}) {
  const [preview, setPreview] = useState(demo);
  const [examples, setExamples] = useState(() => createPreviewConversations(referenceTime));
  const [live, setLive] = useState<InboxConversation[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(demo ? "preview-ana" : null);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [now, setNow] = useState(Date.parse(referenceTime));
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(!demo);
  const [hasLoaded, setHasLoaded] = useState(demo);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [resumingAssistant, setResumingAssistant] = useState(false);
  const [connected, setConnected] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [mobileChat, setMobileChat] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [desktopInfoOpen, setDesktopInfoOpen] = useState(true);
  const [quickRepliesOpen, setQuickRepliesOpen] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [templateOpen, setTemplateOpen] = useState(false);
  const [templateIndex, setTemplateIndex] = useState(0);
  const [templateError, setTemplateError] = useState("");
  const [approved, setApproved] = useState<[boolean, boolean]>([false, false]);
  const [listPage, setListPage] = useState<{ hasMore: boolean; nextCursor: string | null }>({
    hasMore: false,
    nextCursor: null,
  });
  const [threadPages, setThreadPages] = useState<
    Record<string, { hasMore: boolean; nextCursor: string | null }>
  >({});
  const [loadingMore, setLoadingMore] = useState(false);

  const numberRef = useRef<string | null>(null);
  const olderLoaded = useRef(false);
  const threadsExpanded = useRef(new Set<string>());
  const messageScroll = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const requestKeys = useRef(new Map<string, string>());
  const nearBottomRef = useRef(true);
  const skipNextAutoScroll = useRef(false);
  const previousSelectedId = useRef<string | null>(selectedId);

  const conversations = preview ? examples : live;
  const selected = conversations.find((c) => c.id === selectedId) || null;
  const windowState = serviceWindow(selected?.lastInboundAt || null, now);
  const visible = useMemo(
    () => filterConversations(conversations, query, filter, now),
    [conversations, query, filter, now],
  );
  const unreadTotal = useMemo(
    () => conversations.reduce((sum, c) => sum + c.unread, 0),
    [conversations],
  );
  const humanTotal = useMemo(
    () => conversations.filter((c) => c.humanMode).length,
    [conversations],
  );
  const closedTotal = useMemo(
    () => conversations.filter((c) => !serviceWindow(c.lastInboundAt, now).open).length,
    [conversations, now],
  );
  const draft = selected ? drafts[selected.id] || "" : "";

  // Ajusta la altura del cuadro de texto automáticamente al contenido.
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [draft, selectedId]);

  const api = useCallback(
    async <T,>(path: string, body?: unknown, signal?: AbortSignal, key?: string): Promise<T> => {
      if (!apiUrl || !companyId)
        throw new Error("La conexión de WhatsApp todavía no está configurada para esta bandeja.");
      const {
        data: { session },
      } = await createClient().auth.getSession();
      if (!session) throw new Error("Tu sesión expiró. Inicia sesión de nuevo.");
      const response = await fetch(`${apiUrl}/api/whatsapp/${path}`, {
        method: body ? "POST" : "GET",
        cache: "no-store",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          ...(body ? { "Content-Type": "application/json" } : {}),
          ...(key ? { "Idempotency-Key": key } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: signal
          ? AbortSignal.any([signal, AbortSignal.timeout(20000)])
          : AbortSignal.timeout(20000),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok)
        throw new Error(data.message || "No pudimos actualizar la bandeja. Inténtalo de nuevo.");
      return data as T;
    },
    [apiUrl, companyId],
  );

  const loadList = useCallback(
    async (signal?: AbortSignal) => {
      const result = await api<List>(`inbox/${companyId}`, undefined, signal);
      if (signal?.aborted) return;
      const currentMs = Date.now();
      setNow(currentMs);
      setConnected(result.connected);
      setHasLoaded(true);
      setLastSyncedAt(new Date(currentMs).toISOString());
      const sameNumber = numberRef.current === result.phoneId;
      numberRef.current = result.phoneId;
      if (!sameNumber) olderLoaded.current = false;
      if (!olderLoaded.current)
        setListPage({ hasMore: result.hasMore, nextCursor: result.nextCursor });
      setLive((previous) => [
        ...result.conversations.map((c) => {
          const old = previous.find((item) => item.id === c.id);
          return old
            ? {
                ...c,
                messages: mergeMessages(old.messages, c.messages),
                lastInboundAt: latestInboundAt(old.lastInboundAt, c.lastInboundAt),
                appointment: old.appointment,
              }
            : c;
        }),
        ...(sameNumber
          ? previous.filter((c) => !result.conversations.some((row) => row.id === c.id))
          : []),
      ]);
      setSelectedId((previous) =>
        previous && sameNumber ? previous : result.conversations[0]?.id || null,
      );
      setError("");
      setBusy(false);
    },
    [api, companyId],
  );

  useEffect(() => {
    if (preview) return;
    const controller = new AbortController();
    const load = () => {
      if (document.visibilityState !== "hidden")
        void loadList(controller.signal).catch((e) => {
          if (!controller.signal.aborted) {
            setError(e instanceof Error ? e.message : "No se pudo conectar con WhatsApp.");
            setConnected(false);
            setHasLoaded(true);
            setBusy(false);
          }
        });
    };
    load();
    const timer = setInterval(load, 15000);
    document.addEventListener("visibilitychange", load);
    void api<{ checks: { template: boolean; confirmationTemplate: boolean } }>(
      `status/${companyId}`,
      undefined,
      controller.signal,
    )
      .then((result) => {
        if (!controller.signal.aborted)
          setApproved([result.checks.confirmationTemplate, result.checks.template]);
      })
      .catch(() => {});
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [preview, loadList, api, companyId]);

  useEffect(() => {
    if (preview || !selectedId) return;
    const controller = new AbortController();
    const id = selectedId;
    const load = () => {
      if (document.visibilityState !== "hidden")
        void api<Thread>(`inbox/${companyId}/${id}`, undefined, controller.signal)
          .then(async (result) => {
            if (controller.signal.aborted) return;
            const currentMs = Date.now();
            setNow(currentMs);
            setLastSyncedAt(new Date(currentMs).toISOString());
            setLive((previous) =>
              previous.map((c) =>
                c.id === id
                  ? {
                      ...c,
                      messages: mergeMessages(c.messages, result.messages),
                      lastInboundAt: latestInboundAt(c.lastInboundAt, result.lastInboundAt),
                      humanMode:
                        typeof result.humanMode === "boolean" ? result.humanMode : c.humanMode,
                      appointment: result.appointment,
                      unread: 0,
                    }
                  : c,
              ),
            );
            const last = result.messages.at(-1);
            if (!threadsExpanded.current.has(id))
              setThreadPages((previous) => ({
                ...previous,
                [id]: { hasMore: result.hasMore, nextCursor: result.nextCursor },
              }));
            if (last)
              await api(`inbox/${companyId}/${id}/read`, { messageId: last.id }, controller.signal);
          })
          .catch((e) => {
            if (!controller.signal.aborted)
              setError(e instanceof Error ? e.message : "No se pudo cargar la conversación.");
          });
    };
    load();
    const timer = setInterval(load, 10000);
    document.addEventListener("visibilitychange", load);
    return () => {
      controller.abort();
      clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [preview, selectedId, api, companyId]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (preview || !templateOpen) return;
    const controller = new AbortController();
    void api<{ checks: { template: boolean; confirmationTemplate: boolean } }>(
      `status/${companyId}`,
      undefined,
      controller.signal,
    )
      .then((result) => {
        if (!controller.signal.aborted)
          setApproved([result.checks.confirmationTemplate, result.checks.template]);
      })
      .catch(() => {});
    return () => controller.abort();
  }, [api, companyId, preview, templateOpen]);

  const scrollToBottom = useCallback((smooth = false) => {
    const el = messageScroll.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
    nearBottomRef.current = true;
    setShowScrollBottom(false);
  }, []);

  // Solo hace auto-scroll al cambiar de chat o al llegar un mensaje nuevo si ya estabas abajo.
  useEffect(() => {
    const switched = previousSelectedId.current !== selectedId;
    previousSelectedId.current = selectedId;
    if (skipNextAutoScroll.current) {
      skipNextAutoScroll.current = false;
      return;
    }
    const el = messageScroll.current;
    if (!el) return;
    if (switched || nearBottomRef.current) {
      el.scrollTop = el.scrollHeight;
      nearBottomRef.current = true;
    }
  }, [selectedId, selected?.messages.length]);

  function handleMessageScroll() {
    const el = messageScroll.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const near = distanceFromBottom < 120;
    nearBottomRef.current = near;
    setShowScrollBottom(!near);
  }

  function select(c: InboxConversation) {
    setSelectedId(c.id);
    setMobileChat(true);
    setNotice("");
    setError("");
    setShowScrollBottom(false);
    nearBottomRef.current = true;
    if (preview)
      setExamples((previous) =>
        previous.map((item) => (item.id === c.id ? { ...item, unread: 0 } : item)),
      );
  }

  function switchMode() {
    setPreview(!preview);
    setSelectedId(preview ? null : "preview-ana");
    setMobileChat(false);
    setQuery("");
    setFilter("all");
    setError("");
    setNotice("");
    setBusy(preview);
    setHasLoaded(!preview);
  }

  async function copyPhone(phone: string) {
    try {
      await navigator.clipboard.writeText(phone);
      setCopiedPhone(true);
      setTimeout(() => setCopiedPhone(false), 1800);
    } catch {
      // Sin permiso de portapapeles en contextos restringidos.
    }
  }

  async function send(event?: FormEvent) {
    event?.preventDefault();
    if (!selected || sending || !draft.trim() || !windowState.open) return;
    setSending(true);
    setNotice("");
    setError("");
    nearBottomRef.current = true;
    try {
      if (preview) {
        const changed = previewReply(selected, draft, now);
        setExamples((previous) =>
          previous.map((c) => (c.id === selected.id ? { ...changed, humanMode: true } : c)),
        );
        setNotice("Respuesta simulada. No se envió ningún WhatsApp.");
      } else {
        const fingerprint = JSON.stringify([selected.id, selected.lastInboundAt, draft.trim()]);
        if (!requestKeys.current.has(fingerprint))
          requestKeys.current.set(fingerprint, crypto.randomUUID());
        const result = await api<{ message: InboxMessage }>(
          `inbox/${companyId}/${selected.id}/reply`,
          { text: draft.trim() },
          undefined,
          requestKeys.current.get(fingerprint),
        );
        setLive((previous) =>
          previous.map((c) =>
            c.id === selected.id
              ? {
                  ...c,
                  humanMode: true,
                  messages: mergeMessages(c.messages, [result.message]),
                }
              : c,
          ),
        );
        if (!["accepted", "delivered", "read"].includes(result.message.delivery || ""))
          throw new Error(
            "El envío está fallido o pendiente de comprobar. Revisa su estado antes de repetirlo.",
          );
        setNotice("Mensaje enviado y aceptado por Meta.");
      }
      setDrafts((previous) => ({ ...previous, [selected.id]: "" }));
      setQuickRepliesOpen(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo enviar el mensaje.");
    } finally {
      setSending(false);
    }
  }

  async function resumeAssistant() {
    if (!selected?.humanMode || resumingAssistant) return;
    setResumingAssistant(true);
    setError("");
    setNotice("");
    try {
      if (preview) {
        setExamples((previous) =>
          previous.map((c) => (c.id === selected.id ? { ...c, humanMode: false } : c)),
        );
        setNotice("Asistente IA reactivado en esta conversación de ejemplo.");
      } else {
        await api(`inbox/${companyId}/${selected.id}/resume-assistant`, {});
        setLive((previous) =>
          previous.map((c) => (c.id === selected.id ? { ...c, humanMode: false } : c)),
        );
        setNotice("El asistente IA responderá a partir del siguiente mensaje del cliente.");
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "No se pudo reanudar el asistente.");
    } finally {
      setResumingAssistant(false);
    }
  }

  async function loadOlderMessages() {
    if (!selected || loadingMore) return;
    const cursor = threadPages[selected.id]?.nextCursor;
    if (!cursor) return;
    const scrollEl = messageScroll.current;
    const previousHeight = scrollEl?.scrollHeight ?? 0;
    const previousTop = scrollEl?.scrollTop ?? 0;
    setLoadingMore(true);
    try {
      const result = await api<Thread>(
        `inbox/${companyId}/${selected.id}?before=${encodeURIComponent(cursor)}`,
      );
      threadsExpanded.current.add(selected.id);
      skipNextAutoScroll.current = true;
      setLive((previous) =>
        previous.map((c) =>
          c.id === selected.id
            ? {
                ...c,
                messages: mergeMessages(result.messages, c.messages),
              }
            : c,
        ),
      );
      setThreadPages((previous) => ({
        ...previous,
        [selected.id]: { hasMore: result.hasMore, nextCursor: result.nextCursor },
      }));
      requestAnimationFrame(() => {
        if (scrollEl) {
          const delta = scrollEl.scrollHeight - previousHeight;
          scrollEl.scrollTop = previousTop + delta;
        }
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pudimos cargar más mensajes.");
    } finally {
      setLoadingMore(false);
    }
  }

  async function sendTemplate() {
    if (
      preview ||
      sending ||
      !connected ||
      !selected?.appointment?.reservationId ||
      !approved[templateIndex]
    )
      return;
    setSending(true);
    setTemplateError("");
    setNotice("");
    try {
      const appointment = selected.appointment;
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).formatToParts(new Date(appointment.startsAt));
      const part = (name: string) => parts.find((p) => p.type === name)?.value || "";
      const body = {
        companyId,
        phone: selected.phone.replace(/\D/g, ""),
        patientName: appointment.patientName || selected.name,
        date: `${part("year")}-${part("month")}-${part("day")}`,
        time: `${part("hour")}:${part("minute")}`,
        reservationId: appointment.reservationId,
        notificationKind: templateIndex === 0 ? "confirmation" : "reminder",
      };
      const fingerprint = JSON.stringify(["template", body]);
      if (!requestKeys.current.has(fingerprint))
        requestKeys.current.set(fingerprint, crypto.randomUUID());
      await api("send", body, undefined, requestKeys.current.get(fingerprint));
      setTemplateOpen(false);
      setNotice("Meta aceptó la plantilla. Este envío cuenta en tu cuota de mensajes automáticos.");
      const thread = await api<Thread>(`inbox/${companyId}/${selected.id}`);
      setLive((previous) =>
        previous.map((c) =>
          c.id === selected.id
            ? { ...c, messages: mergeMessages(c.messages, thread.messages) }
            : c,
        ),
      );
    } catch (e) {
      setTemplateError(e instanceof Error ? e.message : "No se pudo enviar la plantilla.");
    } finally {
      setSending(false);
    }
  }

  async function loadMoreConversations() {
    if (!listPage.nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const result = await api<List>(
        `inbox/${companyId}?before=${encodeURIComponent(listPage.nextCursor)}`,
      );
      olderLoaded.current = true;
      setLive((previous) => [
        ...previous,
        ...result.conversations.filter((c) => !previous.some((p) => p.id === c.id)),
      ]);
      setListPage({ hasMore: result.hasMore, nextCursor: result.nextCursor });
    } catch (e) {
      setError(e instanceof Error ? e.message : "No pudimos cargar más conversaciones.");
    } finally {
      setLoadingMore(false);
    }
  }

  const cleanDigits = selected?.phone.replace(/\D/g, "") || "";

  const detailContent = selected && (
    <div className="flex flex-col">
      <div className="flex flex-col items-center border-b border-border px-5 py-6 text-center">
        <Avatar name={selected.name} size="lg" online={windowState.open} />
        <h2 className="mt-3.5 text-base font-semibold tracking-tight">{selected.name}</h2>
        <button
          type="button"
          onClick={() => void copyPhone(selected.phone)}
          title="Copiar teléfono"
          className="mt-1 inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <span>{selected.phone}</span>
          {copiedPhone ? (
            <Check size={13} className="text-emerald-600" />
          ) : (
            <Copy size={12} className="opacity-65" />
          )}
        </button>
        <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
          <span className="rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
            {preview ? "Contacto de ejemplo" : "Cliente WhatsApp"}
          </span>
          {cleanDigits.length >= 7 && !preview && (
            <a
              href={`https://wa.me/${cleanDigits}`}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-1 text-[11px] font-medium text-emerald-800 transition-colors hover:bg-emerald-100"
            >
              WhatsApp <ArrowUpRight size={11} />
            </a>
          )}
        </div>
      </div>

      <div className="space-y-5 p-5">
        {/* Estado del asistente IA / Atención humana */}
        <div className="rounded-xl border border-border bg-background/70 p-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 whitespace-nowrap text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              {selected.humanMode ? (
                <UserCheck size={14} className="shrink-0 text-amber-600" />
              ) : (
                <Bot size={14} className="shrink-0 text-emerald-600" />
              )}
              Asistente IA
            </h3>
            <span
              className={cn(
                "shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-medium",
                selected.humanMode
                  ? "bg-amber-50 text-amber-800"
                  : "bg-emerald-50 text-emerald-800",
              )}
            >
              {selected.humanMode ? "En pausa" : "IA activa"}
            </span>
          </div>
          <p className="mt-2.5 text-xs leading-5 text-muted-foreground">
            {selected.humanMode
              ? "El asistente automático está pausado en esta conversación para que respondas personalmente."
              : "El asistente responde automáticamente. Si envías un mensaje manual, tomarás el control del chat."}
          </p>
          {selected.humanMode && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={resumingAssistant}
              onClick={() => void resumeAssistant()}
              className="mt-3 h-8 w-full gap-1.5 text-xs"
            >
              {resumingAssistant ? (
                <LoaderCircle size={13} className="animate-spin" />
              ) : (
                <Bot size={13} />
              )}
              {resumingAssistant ? "Reanudando…" : "Reanudar asistente IA"}
            </Button>
          )}
        </div>

        {/* Próxima reserva */}
        <div>
          <h3 className="flex items-center gap-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
            <CalendarDays size={14} className="text-emerald-600" /> Próxima reserva
          </h3>
          {selected.appointment ? (
            <div className="mt-2.5 rounded-xl border border-border bg-background/70 p-4">
              <p className="text-sm font-medium leading-5">{selected.appointment.service}</p>
              <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
                {appointmentDate(selected.appointment.startsAt, timezone)}
              </p>
              <span
                className={cn(
                  "mt-3 inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-medium",
                  selected.appointment.response === "confirmed"
                    ? "bg-emerald-50 text-emerald-800"
                    : selected.appointment.response === "reschedule_requested"
                      ? "bg-amber-50 text-amber-800"
                      : "bg-muted text-muted-foreground",
                )}
              >
                {selected.appointment.response === "confirmed"
                  ? "Confirmada por el cliente"
                  : selected.appointment.response === "reschedule_requested"
                    ? "Solicitó cambiar su cita"
                    : "Pendiente de confirmación"}
              </span>
              {!preview && (
                <Link
                  href="/dashboard/calendario"
                  className="mt-3.5 flex items-center gap-1 text-xs font-medium text-emerald-700 hover:underline"
                >
                  Ver en calendario <ArrowUpRight size={13} />
                </Link>
              )}
            </div>
          ) : (
            <p className="mt-2.5 rounded-xl border border-dashed border-border p-3.5 text-xs leading-5 text-muted-foreground">
              Este contacto no tiene una próxima reserva registrada.
            </p>
          )}
        </div>

        {/* Ventana de 24 horas */}
        <div className="border-t border-border pt-4">
          <div className="flex items-center justify-between gap-2">
            <h3 className="flex items-center gap-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              <Clock3 size={14} className="text-emerald-600" /> Ventana 24 h
            </h3>
            <span
              className={cn(
                "text-xs font-medium",
                windowState.open ? "text-emerald-700" : "text-muted-foreground",
              )}
            >
              {windowState.open ? formatRemainingWindow(windowState.remainingMs) : "Cerrada"}
            </span>
          </div>
          <div className="mt-2.5 h-1.5 w-full overflow-hidden rounded-full bg-muted">
            <div
              className={cn(
                "h-full rounded-full transition-all duration-500",
                windowState.open ? "bg-emerald-500" : "bg-slate-400",
              )}
              style={{ width: `${Math.round(windowState.progress * 100)}%` }}
            />
          </div>
          <p className="mt-2.5 text-xs leading-5 text-muted-foreground">
            {windowState.open
              ? "Texto libre habilitado. La ventana se renueva automáticamente cada vez que el cliente escribe."
              : "Han pasado más de 24 h desde el último mensaje del cliente. Usa una plantilla aprobada para retomar."}
          </p>
        </div>

        <div className="flex items-start gap-2.5 rounded-xl bg-muted/60 p-3.5 text-xs leading-5 text-muted-foreground">
          <ShieldCheck size={15} className="mt-0.5 shrink-0 text-emerald-600" />
          <span>Conversaciones cifradas y privadas del espacio de {companyName}.</span>
        </div>
      </div>
    </div>
  );

  const filterTabs = [
    { value: "all" as const, label: "Todas", count: conversations.length },
    { value: "unread" as const, label: "Sin leer", count: unreadTotal },
    { value: "human" as const, label: "Humano", count: humanTotal },
    { value: "closed" as const, label: "24 h", count: closedTotal },
  ];

  return (
    <div className="flex flex-col gap-3">
      {/* Barra superior compacta y funcional para maximizar el área de chat */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-0.5">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-xl font-semibold tracking-tight sm:text-2xl">
            Mensajes<span className="text-emerald-600">.</span>
          </h1>
          {preview ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">
              <Sparkles size={12} /> Vista previa interactiva
            </span>
          ) : (
            <span
              className={cn(
                "inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-medium",
                connected
                  ? "bg-emerald-50 text-emerald-800"
                  : !hasLoaded || busy
                    ? "bg-muted text-muted-foreground"
                    : "bg-amber-50 text-amber-800",
              )}
            >
              <span
                className={cn(
                  "size-2 rounded-full",
                  connected
                    ? "bg-emerald-500"
                    : !hasLoaded || busy
                      ? "animate-pulse bg-slate-400"
                      : "bg-amber-500",
                )}
              />
              {connected
                ? "WhatsApp conectado"
                : !hasLoaded || busy
                  ? "Comprobando conexión…"
                  : "WhatsApp sin conectar"}
            </span>
          )}
          {humanTotal > 0 && (
            <button
              type="button"
              onClick={() => setFilter(filter === "human" ? "all" : "human")}
              className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800 transition-colors hover:bg-amber-100"
            >
              <UserCheck size={12} /> {humanTotal} en atención humana
            </button>
          )}
          {!preview && lastSyncedAt && (
            <span className="hidden text-xs text-muted-foreground lg:inline">
              Actualizado {formatTime(lastSyncedAt, timezone)}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {!demo && !preview && (
            <Button asChild variant="ghost" size="sm" className="hidden h-9 gap-1.5 px-3 sm:inline-flex">
              <Link href="/dashboard/whatsapp">
                Configurar WhatsApp <ArrowUpRight size={14} />
              </Link>
            </Button>
          )}
          {!demo && (
            <Button variant="outline" size="sm" className="h-9 gap-1.5 px-3" onClick={switchMode}>
              {preview ? <MessagesSquare size={14} /> : <Sparkles size={14} />}
              {preview ? "Volver a mi bandeja" : "Ver ejemplo"}
            </Button>
          )}
          <Button
            variant="outline"
            size="icon"
            className="size-9"
            aria-label="Actualizar bandeja"
            title="Actualizar bandeja"
            disabled={busy || preview}
            onClick={() => {
              setBusy(true);
              void loadList().catch((e) => {
                setError(e instanceof Error ? e.message : "No se pudo actualizar la bandeja.");
                setBusy(false);
              });
            }}
          >
            <RefreshCw size={15} className={busy ? "animate-spin" : ""} />
          </Button>
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-sm text-red-700"
        >
          <span className="flex items-center gap-2">
            <AlertCircle size={16} className="shrink-0" />
            {error}
          </span>
          {!preview && !connected && (
            <Link href="/dashboard/whatsapp" className="text-xs font-semibold underline">
              Ir a configurar WhatsApp
            </Link>
          )}
        </div>
      )}

      {/* Panel principal amplio de pantalla completa */}
      <div
        className={cn(
          "flex min-h-[600px] overflow-hidden rounded-2xl border border-border bg-card shadow-[0_12px_40px_-20px_rgba(15,23,42,0.18)]",
          demo
            ? "h-[calc(100dvh-195px)] max-h-[960px]"
            : "h-[calc(100dvh-152px)]",
        )}
      >
        {/* Columna izquierda: Lista de conversaciones */}
        <section
          aria-label="Conversaciones"
          className={cn(
            "min-h-0 w-full shrink-0 flex-col border-r border-border bg-card md:w-[296px] lg:w-[310px] xl:w-[316px] 2xl:w-[348px]",
            mobileChat ? "hidden md:flex" : "flex",
          )}
        >
          <div className="space-y-3 border-b border-border p-3.5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold tracking-tight">Conversaciones</h2>
              <span
                aria-label={`${unreadTotal} mensajes sin leer`}
                className={cn(
                  "rounded-full px-2.5 py-0.5 text-xs font-semibold",
                  unreadTotal > 0
                    ? "bg-emerald-600 text-white"
                    : "bg-muted text-muted-foreground",
                )}
              >
                {unreadTotal > 0 ? `${unreadTotal} sin leer` : `${conversations.length} chats`}
              </span>
            </div>

            <label className="flex h-10 items-center gap-2 rounded-xl border border-border bg-background px-3 text-muted-foreground transition-colors focus-within:border-emerald-500">
              <Search size={15} className="shrink-0" />
              <span className="sr-only">Buscar conversación</span>
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar nombre, teléfono o mensaje…"
                className="w-full min-w-0 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
              />
              {query && (
                <button
                  type="button"
                  aria-label="Limpiar búsqueda"
                  onClick={() => setQuery("")}
                  className="rounded-md p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <X size={14} />
                </button>
              )}
            </label>

            <div className="flex flex-wrap items-center gap-1" aria-label="Filtrar conversaciones">
              {filterTabs.map(({ value, label, count }) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={filter === value}
                  onClick={() => setFilter(value)}
                  className={cn(
                    "inline-flex items-center gap-1 whitespace-nowrap rounded-lg px-2 py-1 text-[11px] font-medium transition-colors",
                    filter === value
                      ? value === "human"
                        ? "bg-amber-50 text-amber-800 ring-1 ring-inset ring-amber-200"
                        : "bg-emerald-50 text-emerald-800 ring-1 ring-inset ring-emerald-200"
                      : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <span>{label}</span>
                  {count > 0 && value !== "all" && (
                    <span className="rounded-full bg-background/80 px-1.5 text-[10px]">
                      {count}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>

          <div className="inbox-scroll min-h-0 flex-1 overflow-y-auto p-2">
            {busy && !conversations.length ? (
              <div className="space-y-2 p-2">
                {[1, 2, 3, 4].map((item) => (
                  <div
                    key={item}
                    className="flex animate-pulse items-center gap-3 rounded-xl p-3"
                  >
                    <span className="size-11 shrink-0 rounded-full bg-muted" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3.5 w-2/3 rounded bg-muted" />
                      <div className="h-3 w-4/5 rounded bg-muted/70" />
                    </div>
                  </div>
                ))}
              </div>
            ) : visible.length ? (
              visible.map((c) => {
                const last = c.messages.at(-1);
                const win = serviceWindow(c.lastInboundAt, now);
                const isSelected = selectedId === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => select(c)}
                    aria-current={isSelected ? "true" : undefined}
                    className={cn(
                      "mb-1 flex w-full items-start gap-3 rounded-xl p-3 text-left transition-all",
                      isSelected
                        ? "bg-emerald-50/85 ring-1 ring-inset ring-emerald-200/80"
                        : "hover:bg-muted/70",
                    )}
                  >
                    <Avatar name={c.name} online={win.open} />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            "truncate text-sm",
                            c.unread > 0 ? "font-semibold text-foreground" : "font-medium",
                          )}
                        >
                          {c.name}
                        </span>
                        <time
                          className={cn(
                            "shrink-0 text-[11px]",
                            c.unread > 0
                              ? "font-semibold text-emerald-700"
                              : "text-muted-foreground",
                          )}
                        >
                          {last ? formatListTimestamp(last.sentAt, now, timezone) : ""}
                        </time>
                      </span>
                      <span className="mt-1 flex items-center gap-1.5">
                        <span className="line-clamp-2 min-w-0 flex-1 text-xs leading-5 text-muted-foreground">
                          {last?.direction === "outgoing" && (
                            <span className="mr-1 inline-flex align-middle text-emerald-700">
                              {last.delivery === "read" || last.delivery === "delivered" ? (
                                <CheckCheck size={12} />
                              ) : (
                                <Check size={12} />
                              )}
                            </span>
                          )}
                          {last?.body || "Nueva conversación"}
                        </span>
                        {c.unread > 0 && (
                          <span className="flex min-w-5 shrink-0 items-center justify-center rounded-full bg-emerald-600 px-1.5 py-0.5 text-[10px] font-semibold text-white">
                            {c.unread}
                          </span>
                        )}
                      </span>
                      <span className="mt-2 flex flex-wrap items-center gap-1.5">
                        {c.humanMode && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                            <UserCheck size={10} /> Atención humana
                          </span>
                        )}
                        {!win.open && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                            <FileText size={10} /> Plantilla
                          </span>
                        )}
                        {c.appointment && (
                          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800">
                            <CalendarDays size={10} /> Cita
                          </span>
                        )}
                      </span>
                    </span>
                  </button>
                );
              })
            ) : (
              <div className="px-5 py-14 text-center">
                <Search size={24} className="mx-auto text-muted-foreground/50" />
                <p className="mt-3 text-sm font-medium">
                  {query || filter !== "all" ? "No hay coincidencias" : "Aún no hay conversaciones"}
                </p>
                <p className="mt-1.5 text-xs leading-5 text-muted-foreground">
                  {query || filter !== "all"
                    ? "Prueba otro nombre, número o cambia el filtro."
                    : "Los nuevos mensajes de tu número conectado aparecerán aquí automáticamente."}
                </p>
                {(query || filter !== "all") && (
                  <button
                    type="button"
                    onClick={() => {
                      setQuery("");
                      setFilter("all");
                    }}
                    className="mt-4 text-xs font-medium text-emerald-700 hover:underline"
                  >
                    Restablecer filtros
                  </button>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center gap-2 border-t border-border px-4 py-2.5 text-[11px] text-muted-foreground">
            <ShieldCheck size={13} className="shrink-0 text-emerald-600" />
            <span className="truncate">
              {preview
                ? "Datos de ejemplo · Simulación local"
                : "Sincronización automática activa"}
            </span>
            {!preview && listPage.hasMore && (
              <button
                type="button"
                disabled={loadingMore}
                onClick={() => void loadMoreConversations()}
                className="ml-auto shrink-0 font-medium text-emerald-700 hover:underline"
              >
                {loadingMore ? "Cargando…" : "Cargar más"}
              </button>
            )}
          </div>
        </section>

        {/* Columna central: Hilo de conversación amplio */}
        <section
          aria-label="Chat"
          className={cn(
            "relative min-h-0 min-w-0 flex-1 flex-col bg-background",
            mobileChat ? "flex" : "hidden md:flex",
          )}
        >
          {selected ? (
            <>
              {/* Cabecera del chat */}
              <header className="flex items-center gap-3 border-b border-border bg-card px-4 py-3 sm:px-6">
                <button
                  type="button"
                  onClick={() => setMobileChat(false)}
                  aria-label="Volver a conversaciones"
                  className="-ml-1 rounded-lg p-1.5 text-muted-foreground hover:bg-muted md:hidden"
                >
                  <ArrowLeft size={19} />
                </button>
                <Avatar name={selected.name} size="sm" online={windowState.open} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h2 className="truncate text-base font-semibold tracking-tight">
                      {selected.name}
                    </h2>
                    <span
                      className={cn(
                        "hidden items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium sm:inline-flex",
                        selected.humanMode
                          ? "bg-amber-50 text-amber-800"
                          : "bg-emerald-50 text-emerald-800",
                      )}
                    >
                      {selected.humanMode ? (
                        <>
                          <UserCheck size={11} /> Atención humana
                        </>
                      ) : (
                        <>
                          <Bot size={11} /> Asistente IA
                        </>
                      )}
                    </span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                    <button
                      type="button"
                      onClick={() => void copyPhone(selected.phone)}
                      className="inline-flex items-center gap-1 whitespace-nowrap hover:text-foreground"
                      title="Copiar teléfono"
                    >
                      <span>{selected.phone}</span>
                      {copiedPhone ? (
                        <Check size={11} className="text-emerald-600" />
                      ) : (
                        <Copy size={11} className="opacity-60" />
                      )}
                    </button>
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 whitespace-nowrap",
                        windowState.open ? "text-emerald-700" : "text-muted-foreground",
                      )}
                    >
                      <Clock3 size={11} />
                      {windowState.open
                        ? `Ventana abierta (${formatRemainingWindow(windowState.remainingMs)})`
                        : "Ventana 24 h cerrada"}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5">
                  {!windowState.open && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setTemplateOpen(true)}
                      className="hidden h-8 gap-1.5 text-xs sm:inline-flex"
                    >
                      <FileText size={13} /> Plantillas
                    </Button>
                  )}
                  <button
                    type="button"
                    aria-label="Ver información del cliente"
                    title="Información del cliente"
                    onClick={() => setDetailsOpen(true)}
                    className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground xl:hidden"
                  >
                    <Info size={18} />
                  </button>
                  <button
                    type="button"
                    aria-label={
                      desktopInfoOpen ? "Ocultar panel de detalles" : "Mostrar panel de detalles"
                    }
                    title={desktopInfoOpen ? "Expandir chat" : "Mostrar detalles del cliente"}
                    onClick={() => setDesktopInfoOpen((open) => !open)}
                    className="hidden rounded-lg p-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground xl:inline-flex"
                  >
                    {desktopInfoOpen ? <PanelRightClose size={18} /> : <PanelRightOpen size={18} />}
                  </button>
                </div>
              </header>

              {/* Banner destacado cuando el chat está en Atención humana */}
              {selected.humanMode && (
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200/80 bg-amber-50/90 px-4 py-2 text-xs text-amber-900 sm:px-5">
                  <span className="flex items-center gap-2 font-medium">
                    <UserCheck size={14} className="shrink-0" />
                    Atención humana activa · IA en pausa en este chat
                  </span>
                  <button
                    type="button"
                    disabled={resumingAssistant}
                    onClick={() => void resumeAssistant()}
                    className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-amber-800 px-3 py-1 text-xs font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-60"
                  >
                    {resumingAssistant ? (
                      <LoaderCircle size={12} className="animate-spin" />
                    ) : (
                      <Bot size={12} />
                    )}
                    {resumingAssistant ? "Reanudando…" : "Reanudar asistente IA"}
                  </button>
                </div>
              )}

              {/* Área de mensajes con separadores de fecha y burbujas modernas */}
              <div
                role="log"
                ref={messageScroll}
                onScroll={handleMessageScroll}
                aria-label={`Mensajes con ${selected.name}`}
                aria-live="polite"
                aria-relevant="additions"
                className="wa-chat-surface inbox-scroll relative min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-7 sm:py-6"
              >
                <div className="mx-auto max-w-4xl">
                  {!preview && threadPages[selected.id]?.hasMore && (
                    <div className="mb-5 text-center">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={loadingMore}
                        onClick={() => void loadOlderMessages()}
                        className="rounded-full bg-card px-4 text-xs shadow-xs"
                      >
                        {loadingMore ? (
                          <>
                            <LoaderCircle size={13} className="animate-spin" /> Cargando…
                          </>
                        ) : (
                          "Cargar mensajes anteriores"
                        )}
                      </Button>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    {selected.messages.map((m, index) => {
                      const prev = selected.messages[index - 1];
                      const currentDay = dayKey(m.sentAt, timezone);
                      const showDate = !prev || dayKey(prev.sentAt, timezone) !== currentDay;
                      const sameSenderAsPrev =
                        !showDate && prev?.direction === m.direction && prev?.kind === m.kind;

                      return (
                        <Fragment key={m.id}>
                          {showDate && (
                            <div className="my-5 flex justify-center">
                              <span className="rounded-full border border-border bg-card/95 px-3.5 py-1 text-[11px] font-medium capitalize text-muted-foreground shadow-xs">
                                {formatDayLabel(m.sentAt, now, timezone)}
                              </span>
                            </div>
                          )}
                          <div
                            className={cn(
                              "flex",
                              m.direction === "outgoing" ? "justify-end" : "justify-start",
                              !sameSenderAsPrev && !showDate && "mt-3",
                            )}
                          >
                            <div
                              className={cn(
                                "max-w-[86%] rounded-2xl px-4 py-2.5 shadow-[0_1px_2px_rgba(15,23,42,0.06)] sm:max-w-[78%] lg:max-w-[680px]",
                                m.direction === "outgoing"
                                  ? "wa-bubble-out rounded-br-[6px]"
                                  : "wa-bubble-in rounded-bl-[6px]",
                              )}
                            >
                              {m.kind === "template" && (
                                <p className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-emerald-700">
                                  <Sparkles size={11} /> Plantilla automática
                                  {preview && " · Ejemplo"}
                                </p>
                              )}
                              {renderMessageBody(m.body)}
                              <div className="mt-1 flex items-center justify-end gap-1.5 text-[11px] opacity-70">
                                <time dateTime={m.sentAt}>{formatTime(m.sentAt, timezone)}</time>
                                {m.direction === "outgoing" && (
                                  <span
                                    aria-label={deliveryLabel[m.delivery || "accepted"]}
                                    title={deliveryLabel[m.delivery || "accepted"]}
                                    className="inline-flex items-center gap-1"
                                  >
                                    {m.delivery === "read" || m.delivery === "delivered" ? (
                                      <CheckCheck
                                        size={14}
                                        className={m.delivery === "read" ? "text-emerald-600" : ""}
                                      />
                                    ) : m.delivery === "failed" || m.delivery === "unknown" ? (
                                      <AlertCircle size={13} className="text-red-600" />
                                    ) : (
                                      <Check size={14} />
                                    )}
                                    <span
                                      className={
                                        m.delivery === "simulated" ||
                                        m.delivery === "failed" ||
                                        m.delivery === "unknown"
                                          ? "text-[10px] font-medium"
                                          : "sr-only"
                                      }
                                    >
                                      {deliveryLabel[m.delivery || "accepted"]}
                                    </span>
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </Fragment>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Botón flotante para volver al último mensaje */}
              {showScrollBottom && (
                <button
                  type="button"
                  onClick={() => scrollToBottom(true)}
                  aria-label="Ir al último mensaje"
                  className="absolute right-6 bottom-36 z-10 inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3.5 py-2 text-xs font-medium text-foreground shadow-lg transition-transform hover:scale-[1.03]"
                >
                  <ArrowDown size={14} className="text-emerald-600" /> Último mensaje
                </button>
              )}

              {/* Compositor de mensajes amplio y cómodo */}
              <form
                onSubmit={(event) => void send(event)}
                className="border-t border-border bg-card px-4 py-3 sm:px-6"
              >
                <div className="mx-auto max-w-4xl">
                  {quickRepliesOpen && windowState.open && (
                    <div className="mb-2.5 flex flex-wrap gap-1.5 rounded-xl border border-border bg-background p-2.5">
                      {quickReplies.map((qr) => (
                        <button
                          key={qr.label}
                          type="button"
                          onClick={() => {
                            setDrafts((previous) => ({
                              ...previous,
                              [selected.id]: qr.text,
                            }));
                            setQuickRepliesOpen(false);
                            textareaRef.current?.focus();
                          }}
                          className="rounded-lg border border-border bg-card px-2.5 py-1 text-xs font-medium text-foreground transition-colors hover:border-emerald-300 hover:bg-emerald-50 hover:text-emerald-800"
                        >
                          {qr.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {windowState.open ? (
                    <div className="flex items-end gap-2 rounded-2xl border border-border bg-background px-3 py-2 transition-colors focus-within:border-emerald-500">
                      <button
                        type="button"
                        onClick={() => setQuickRepliesOpen((open) => !open)}
                        aria-expanded={quickRepliesOpen}
                        title="Respuestas rápidas"
                        className={cn(
                          "mb-1 flex size-9 shrink-0 items-center justify-center rounded-xl transition-colors",
                          quickRepliesOpen
                            ? "bg-emerald-50 text-emerald-700"
                            : "text-muted-foreground hover:bg-muted hover:text-foreground",
                        )}
                      >
                        <Zap size={17} />
                      </button>
                      <label className="sr-only" htmlFor="chat-reply">
                        Escribe tu respuesta
                      </label>
                      <textarea
                        ref={textareaRef}
                        id="chat-reply"
                        value={draft}
                        onChange={(e) =>
                          setDrafts((previous) => ({ ...previous, [selected.id]: e.target.value }))
                        }
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                            e.preventDefault();
                            void send();
                          }
                        }}
                        placeholder={
                          preview ? "Escribe un mensaje de ejemplo…" : `Responder a ${selected.name}…`
                        }
                        maxLength={4096}
                        rows={1}
                        className="max-h-40 min-h-10 w-full min-w-0 resize-none bg-transparent py-2 text-sm leading-6 outline-none placeholder:truncate placeholder:text-muted-foreground"
                      />
                      <button
                        type="button"
                        onClick={() => setTemplateOpen(true)}
                        title="Plantillas aprobadas de WhatsApp"
                        className="mb-1 hidden h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-xl px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:inline-flex"
                      >
                        <FileText size={14} /> Plantillas <ChevronDown size={12} />
                      </button>
                      <Button
                        type="submit"
                        aria-label={preview ? "Simular envío" : "Enviar mensaje"}
                        title={preview ? "Simular envío" : "Enviar mensaje"}
                        disabled={!draft.trim() || sending || (!preview && !connected)}
                        className="mb-0.5 size-10 shrink-0 rounded-xl p-0"
                      >
                        {sending ? <LoaderCircle size={17} className="animate-spin" /> : <Send size={17} />}
                      </Button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-background px-4 py-3">
                      <p className="flex items-center gap-2 text-xs leading-5 text-muted-foreground">
                        <LockKeyhole size={15} className="shrink-0" /> El texto libre está desactivado
                        tras 24 horas sin respuesta del cliente.
                      </p>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setTemplateOpen(true)}
                        className="h-9 gap-1.5 text-xs"
                      >
                        <FileText size={14} /> Elegir plantilla aprobada
                      </Button>
                    </div>
                  )}

                  <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-muted-foreground">
                    <span>
                      {preview
                        ? "Simulación local · No se envían mensajes reales."
                        : "Enter para enviar · Mayús + Enter para nueva línea · Responder pausa la IA"}
                    </span>
                    <div className="flex items-center gap-3">
                      {notice && (
                        <span role="status" className="font-medium text-emerald-700">
                          {notice}
                        </span>
                      )}
                      {draft.length > 0 && <span>{draft.length}/4096</span>}
                    </div>
                  </div>
                </div>
              </form>
            </>
          ) : (
            <div className="flex h-full flex-col items-center justify-center px-6 text-center">
              <div className="flex size-20 items-center justify-center rounded-3xl bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200/70">
                <MessagesSquare size={32} strokeWidth={1.5} />
              </div>
              <h2 className="mt-6 text-2xl font-semibold tracking-tight">
                {busy
                  ? "Preparando tu bandeja…"
                  : connected
                    ? "Tu bandeja de WhatsApp está lista"
                    : "Conecta el WhatsApp de tu negocio"}
              </h2>
              <p className="mt-2.5 max-w-md text-sm leading-6 text-muted-foreground">
                {busy
                  ? "Estamos consultando tus conversaciones recientes y el estado de tu número."
                  : connected
                    ? "Cuando un cliente escriba a tu número conectado, verás el historial completo, el estado del asistente IA y podrás responder desde aquí."
                    : "Vincula tu número oficial de Meta Cloud API para recibir mensajes, ver las respuestas del chatbot IA y atender clientes desde un solo panel."}
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-2.5">
                <Button
                  variant="outline"
                  onClick={() => {
                    setPreview(true);
                    setSelectedId("preview-ana");
                    setBusy(false);
                    setError("");
                  }}
                  className="h-10 gap-2 px-4"
                >
                  <Sparkles size={15} /> Explorar un ejemplo
                </Button>
                {!preview && (
                  <Button asChild className="h-10 gap-2 px-4">
                    <Link href="/dashboard/whatsapp">
                      <MessageCircle size={15} />
                      {connected ? "Gestionar conexión" : "Conectar WhatsApp"}
                      <ArrowUpRight size={15} />
                    </Link>
                  </Button>
                )}
              </div>
            </div>
          )}
        </section>

        {/* Columna derecha: Información del cliente (colapsable en escritorio) */}
        {desktopInfoOpen && (
          <aside
            aria-label="Información del cliente"
            className="inbox-scroll hidden min-h-0 w-[276px] shrink-0 overflow-y-auto border-l border-border bg-card xl:block 2xl:w-[308px]"
          >
            {detailContent || (
              <div className="flex h-full flex-col items-center justify-center p-6 text-center">
                <UserRound size={26} className="text-muted-foreground/45" />
                <p className="mt-3 text-sm text-muted-foreground">
                  Selecciona una conversación para ver el estado del asistente y sus reservas.
                </p>
              </div>
            )}
          </aside>
        )}
      </div>

      {/* Modal de detalles en pantallas medianas/pequeñas */}
      <Dialog open={detailsOpen} onOpenChange={setDetailsOpen}>
        <DialogContent className="max-h-[85dvh] overflow-y-auto p-0 sm:max-w-sm">
          <div className="px-5 pt-5">
            <DialogTitle>Información del cliente</DialogTitle>
            <DialogDescription>
              Estado del asistente, próxima reserva y ventana de 24 h.
            </DialogDescription>
          </div>
          {detailContent}
        </DialogContent>
      </Dialog>

      {/* Modal de plantillas de WhatsApp */}
      <Dialog
        open={templateOpen}
        onOpenChange={(open) => {
          setTemplateOpen(open);
          setTemplateError("");
        }}
      >
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Plantillas de WhatsApp</DialogTitle>
            <DialogDescription>
              Fuera de las 24 horas necesitas una plantilla aprobada para la cuenta de tu negocio.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-2.5 sm:grid-cols-2">
            {templates.map((t, i) => (
              <button
                key={t.name}
                type="button"
                onClick={() => setTemplateIndex(i)}
                aria-pressed={templateIndex === i}
                className={cn(
                  "rounded-xl border p-3.5 text-left transition-colors",
                  templateIndex === i
                    ? "border-emerald-300 bg-emerald-50"
                    : "border-border hover:bg-muted/60",
                )}
              >
                <p className="text-sm font-medium">{t.title}</p>
                <p className="mt-1.5 text-xs leading-5 text-muted-foreground">{t.description}</p>
                <p className="mt-2 text-[11px] font-medium text-emerald-700">
                  {preview
                    ? "Ejemplo de plantilla"
                    : approved[i]
                      ? "Aprobada"
                      : "Pendiente de aprobación"}
                </p>
              </button>
            ))}
          </div>
          <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/70 p-4">
            <p className="text-[15px] leading-7 text-emerald-900">
              Hola {selected?.name.split(" ")[0] || "[nombre]"},{" "}
              {templateIndex === 0 ? "tu cita quedó agendada" : "te recordamos tu cita"} para{" "}
              {selected?.appointment
                ? appointmentDate(selected.appointment.startsAt, timezone)
                : "[fecha y hora]"}
              . Puedes confirmar, solicitar un cambio o cancelar con los botones.
            </p>
            <div className="mt-4 grid grid-cols-3 border-t border-emerald-200 pt-3 text-center text-xs font-medium text-emerald-800">
              <span>Confirmar</span>
              <span>Cambiar cita</span>
              <span>Cancelar</span>
            </div>
          </div>
          <p className="text-xs leading-6 text-muted-foreground">
            {preview
              ? "Esta es una vista previa. Los botones no envían mensajes ni modifican reservas."
              : !approved[templateIndex]
                ? "Esta plantilla todavía no está aprobada. Revisa su estado en la configuración de WhatsApp."
                : !selected?.appointment?.reservationId
                  ? "Este contacto necesita una próxima reserva para utilizar las plantillas de citas. Créala en tu calendario con autorización del cliente."
                  : "Se utilizarán el nombre, fecha y hora de la reserva. El servidor comprobará consentimiento, cuota y aprobación antes de enviar. Este envío cuenta como un mensaje automático."}
          </p>
          {templateError && (
            <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
              {templateError}
            </p>
          )}
          {!preview && (
            <Button
              disabled={
                sending ||
                !connected ||
                !approved[templateIndex] ||
                !selected?.appointment?.reservationId
              }
              onClick={() => void sendTemplate()}
              className="h-10"
            >
              {sending ? <LoaderCircle className="animate-spin" /> : <Send />}
              {approved[templateIndex] ? "Enviar plantilla" : "Esperando aprobación de Meta"}
            </Button>
          )}
          <Button asChild variant="outline" className="mt-1 h-10">
            <Link href="/dashboard/whatsapp">
              {preview ? "Ver configuración de WhatsApp" : "Gestionar plantillas y automatización"}
              <ArrowUpRight />
            </Link>
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
