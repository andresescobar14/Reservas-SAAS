"use client";

import Link from "next/link";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { ArrowUpRight, ExternalLink, MessagesSquare, RefreshCw, Smartphone } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";

type Connection = {
  state: string;
  phone: string | null;
  name: string | null;
  templateStatus: string;
  confirmationStatus: string;
};

type DisplayNameInfo = {
  verifiedName: string | null;
  nameStatus: string | null;
  newDisplayName: string | null;
  newNameStatus: string | null;
};

const labels: Record<string, string> = {
  APPROVED: "Aprobada",
  PENDING: "En revisión",
  MISSING: "Pendiente de crear",
  REJECTED: "Rechazada",
  INCOMPATIBLE: "Requiere ajustar texto o botones",
  NOT_CHECKED: "Pendiente de comprobar",
  PAUSED: "Pausada",
  DISABLED: "Deshabilitada",
};

const nameStatusLabels: Record<string, string> = {
  APPROVED: "Aprobado",
  AVAILABLE_WITHOUT_REVIEW: "Disponible",
  PENDING_REVIEW: "En revisión por Meta",
  DECLINED: "Rechazado por Meta",
  EXPIRED: "Expirado",
  NONE: "Sin revisar",
};

export function WhatsAppConnectPanel({
  companyId,
  apiUrl,
  onChanged,
}: {
  companyId: string;
  apiUrl: string;
  onChanged: () => void;
}) {
  const [connection, setConnection] = useState<Connection | null>(null);
  const [displayNameInfo, setDisplayNameInfo] = useState<DisplayNameInfo | null>(null);
  const [newNameInput, setNewNameInput] = useState("");
  const [registerPin, setRegisterPin] = useState("");
  const [showRegisterPin, setShowRegisterPin] = useState(false);
  const [nameBusy, setNameBusy] = useState(false);
  const [busy, setBusy] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [disconnectOpen, setDisconnectOpen] = useState(false);

  const api = useCallback(
    async <T,>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> => {
      if (!apiUrl) throw new Error("La API de WhatsApp todavía no está configurada.");
      const {
        data: { session },
      } = await createClient().auth.getSession();
      if (!session) throw new Error("Tu sesión expiró. Inicia sesión de nuevo.");
      const timeout = AbortSignal.timeout(70000);
      const response = await fetch(`${apiUrl}/api/whatsapp/${path}`, {
        method: body ? "POST" : "GET",
        cache: "no-store",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          ...(body ? { "Content-Type": "application/json" } : {}),
        },
        ...(body ? { body: JSON.stringify(body) } : {}),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || "No se pudo completar la operación.");
      return data as T;
    },
    [apiUrl],
  );

  const load = useCallback(
    (signal?: AbortSignal) =>
      api<{ connection: Connection | null }>(
        `status/${encodeURIComponent(companyId)}`,
        undefined,
        signal,
      ),
    [api, companyId],
  );

  const loadDisplayName = useCallback(
    (signal?: AbortSignal) =>
      api<DisplayNameInfo>(`display-name/${encodeURIComponent(companyId)}`, undefined, signal),
    [api, companyId],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal)
      .then((result) => {
        if (controller.signal.aborted) return;
        setConnection(result.connection);
        setLoaded(true);
        if (result.connection?.state === "CONNECTED") {
          void loadDisplayName(controller.signal)
            .then((info) => {
              if (!controller.signal.aborted) setDisplayNameInfo(info);
            })
            .catch(() => {
              // Se mantiene el nombre guardado en Supabase si Meta no responde al instante.
            });
        }
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) setError(messageFor(failure));
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });
    return () => controller.abort();
  }, [load, loadDisplayName]);

  async function act(path: string, values?: Record<string, string>) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api<{ message?: string }>(path, { companyId, ...values });
      if (path === "connection/direct") {
        setShowForm(false);
        setNotice("Número conectado. Revisa las plantillas antes de activar los envíos.");
      } else {
        setNotice(result.message || "");
      }
      setDisconnectOpen(false);
      const updated = await load();
      setConnection(updated.connection);
      setLoaded(true);
      onChanged();
    } catch (failure) {
      setError(messageFor(failure));
    } finally {
      setBusy(false);
    }
  }

  async function refreshDisplayName() {
    setNameBusy(true);
    setError("");
    setNotice("");
    try {
      const info = await loadDisplayName();
      setDisplayNameInfo(info);
      const updated = await load();
      setConnection(updated.connection);
      setNotice("Estado del nombre visible actualizado desde Meta.");
    } catch (failure) {
      setError(messageFor(failure));
    } finally {
      setNameBusy(false);
    }
  }

  async function submitDisplayName(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = newNameInput.trim();
    if (trimmed.length < 3) {
      setError("Escribe un nombre de al menos 3 caracteres.");
      return;
    }
    setNameBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api<DisplayNameInfo & { message?: string }>(
        `display-name/${encodeURIComponent(companyId)}`,
        { displayName: trimmed },
      );
      setDisplayNameInfo({
        verifiedName: result.verifiedName,
        nameStatus: result.nameStatus,
        newDisplayName: result.newDisplayName,
        newNameStatus: result.newNameStatus,
      });
      setNewNameInput("");
      setNotice(result.message || "Solicitud de cambio de nombre enviada a Meta.");
      const updated = await load();
      setConnection(updated.connection);
      onChanged();
    } catch (failure) {
      setError(messageFor(failure));
    } finally {
      setNameBusy(false);
    }
  }

  async function submitRegisterPin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const pin = registerPin.trim();
    if (!/^\d{6}$/.test(pin)) {
      setError("Introduce el PIN de verificación en dos pasos de 6 dígitos.");
      return;
    }
    setNameBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api<DisplayNameInfo & { message?: string }>(
        `display-name/${encodeURIComponent(companyId)}/register`,
        { pin },
      );
      setDisplayNameInfo({
        verifiedName: result.verifiedName,
        nameStatus: result.nameStatus,
        newDisplayName: result.newDisplayName,
        newNameStatus: result.newNameStatus,
      });
      setRegisterPin("");
      setShowRegisterPin(false);
      setNotice(result.message || "Número re-registrado con el nuevo nombre visible.");
      const updated = await load();
      setConnection(updated.connection);
      onChanged();
    } catch (failure) {
      setError(messageFor(failure));
    } finally {
      setNameBusy(false);
    }
  }

  function connect(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const token = String(data.get("metaApiCredential") || "").trim();
    const tokenInput = form.elements.namedItem("metaApiCredential") as HTMLInputElement;
    tokenInput.value = "";
    void act("connection/direct", {
      wabaId: String(data.get("wabaId") || "").trim(),
      phoneId: String(data.get("phoneId") || "").trim(),
      token,
    });
  }

  const connected = connection?.state === "CONNECTED";
  const activeDisplayName = displayNameInfo?.verifiedName || connection?.name || null;
  const templates = [
    {
      kind: "confirmation",
      title: "Confirmación de reserva",
      status: connection?.confirmationStatus,
    },
    { kind: "reminder", title: "Recordatorio previo", status: connection?.templateStatus },
  ];

  return (
    <Card className="mb-6">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-xl">
          <Smartphone className="size-5 text-emerald-600" /> Conectar un número de WhatsApp
        </CardTitle>
        <CardDescription className="text-base leading-7">
          Registra el número emisor en WhatsApp Manager y vincúlalo aquí para enviar confirmaciones
          y recordatorios.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {!connected && (
          <>
            <ol className="list-decimal space-y-2 pl-5 text-base leading-7 text-slate-700">
              <li>
                Agrega y registra un número dedicado a la API. Usa uno distinto del que quieres
                conservar en tu móvil.
              </li>
              <li>Añade tu método de pago en la cuenta de WhatsApp de Meta.</li>
              <li>Copia el ID de la cuenta y el ID del número.</li>
            </ol>
            <p className="text-base leading-7 text-slate-700">
              Para vincular una cuenta de otro negocio, Meta debe conceder acceso a la app de
              Reservas.
            </p>
            <a
              href="https://business.facebook.com/wa/manage/home/"
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-2 font-medium text-emerald-700 underline underline-offset-4"
            >
              Abrir WhatsApp Manager <ExternalLink className="size-4" aria-hidden="true" />
            </a>
          </>
        )}
        {connected && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-200/80 bg-emerald-50/70 px-4 py-3">
              <p className="text-sm leading-6 text-emerald-900">
                <strong className="font-semibold">Número conectado:</strong>{" "}
                {activeDisplayName && connection.phone
                  ? `${activeDisplayName} · ${connection.phone}`
                  : connection.phone || activeDisplayName}
              </p>
              <Button asChild size="sm" className="h-9 gap-1.5 px-3.5">
                <Link href="/dashboard/mensajes">
                  <MessagesSquare className="size-4" />
                  Abrir bandeja de mensajes
                  <ArrowUpRight className="size-3.5" />
                </Link>
              </Button>
            </div>
            <div className="space-y-3 rounded-xl border border-border bg-background/60 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-semibold">Nombre visible en WhatsApp</h3>
                  <p className="text-xs text-muted-foreground">
                    Actual:{" "}
                    <strong className="font-medium text-foreground">
                      {activeDisplayName || "Sin nombre"}
                    </strong>
                    {displayNameInfo?.nameStatus && (
                      <> · {nameStatusLabels[displayNameInfo.nameStatus] || displayNameInfo.nameStatus}</>
                    )}
                  </p>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={nameBusy || busy}
                  onClick={() => void refreshDisplayName()}
                  className="h-8 gap-1.5 text-xs"
                >
                  <RefreshCw className={`size-3.5 ${nameBusy ? "animate-spin" : ""}`} />
                  Comprobar en Meta
                </Button>
              </div>
              {displayNameInfo?.newDisplayName && (
                <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  Cambio solicitado: <strong>{displayNameInfo.newDisplayName}</strong> ·{" "}
                  {nameStatusLabels[displayNameInfo.newNameStatus || ""] ||
                    displayNameInfo.newNameStatus ||
                    "En proceso"}
                </p>
              )}
              <form onSubmit={submitDisplayName} className="flex flex-wrap items-center gap-2">
                <label className="sr-only" htmlFor="whatsapp-display-name">
                  Nuevo nombre visible en WhatsApp
                </label>
                <Input
                  id="whatsapp-display-name"
                  value={newNameInput}
                  onChange={(event) => setNewNameInput(event.target.value)}
                  placeholder="Ej. CodescIA"
                  minLength={3}
                  maxLength={100}
                  disabled={nameBusy || busy}
                  className="h-9 max-w-xs"
                />
                <Button type="submit" size="sm" disabled={nameBusy || busy} className="h-9">
                  Solicitar cambio en Meta
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={nameBusy || busy}
                  onClick={() => setShowRegisterPin((open) => !open)}
                  className="h-9"
                >
                  {showRegisterPin ? "Ocultar PIN" : "Aplicar nombre aprobado"}
                </Button>
              </form>
              {showRegisterPin && (
                <form
                  onSubmit={submitRegisterPin}
                  className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card p-3"
                >
                  <p className="w-full text-xs text-muted-foreground">
                    Cuando Meta apruebe el nombre, introduce tu PIN de verificación en dos pasos de
                    6 dígitos para activarlo en WhatsApp (tienes 14 días tras la aprobación).
                  </p>
                  <label className="sr-only" htmlFor="whatsapp-register-pin">
                    PIN de 6 dígitos
                  </label>
                  <Input
                    id="whatsapp-register-pin"
                    type="password"
                    inputMode="numeric"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    value={registerPin}
                    onChange={(event) => setRegisterPin(event.target.value.replace(/\D/g, ""))}
                    placeholder="PIN de 6 dígitos"
                    disabled={nameBusy || busy}
                    className="h-9 w-40"
                  />
                  <Button type="submit" size="sm" disabled={nameBusy || busy} className="h-9">
                    Activar nombre en WhatsApp
                  </Button>
                </form>
              )}
            </div>
            <ul className="space-y-2">
              {templates.map(({ kind, title, status }) => (
                <li
                  key={kind}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3"
                >
                  <span>
                    {title} · {labels[status || "NOT_CHECKED"] || status}
                  </span>
                  {status === "MISSING" && (
                    <Button
                      variant="outline"
                      disabled={busy}
                      onClick={() => void act("template/submit", { kind })}
                    >
                      Enviar a revisión
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
        {loaded && showForm && (
          <form onSubmit={connect} className="grid max-w-xl gap-4" autoComplete="off">
            <div className="space-y-2">
              <label className="block text-sm font-medium" htmlFor="whatsapp-waba">
                ID de la cuenta de WhatsApp Business (WABA)
              </label>
              <Input
                id="whatsapp-waba"
                name="wabaId"
                inputMode="numeric"
                autoComplete="off"
                pattern="[0-9]{5,30}"
                required
                disabled={busy}
              />
            </div>
            <div className="space-y-2">
              <label className="block text-sm font-medium" htmlFor="whatsapp-phone-id">
                ID del número de teléfono
              </label>
              <Input
                id="whatsapp-phone-id"
                name="phoneId"
                inputMode="numeric"
                autoComplete="off"
                pattern="[0-9]{5,30}"
                required
                disabled={busy}
              />
            </div>
            <div className="space-y-2">
              <label className="block text-sm font-medium" htmlFor="whatsapp-meta-token">
                Token de acceso de Meta
              </label>
              <Input
                id="whatsapp-meta-token"
                name="metaApiCredential"
                type="password"
                autoComplete="new-password"
                autoCapitalize="none"
                spellCheck={false}
                minLength={20}
                maxLength={4096}
                required
                disabled={busy}
                aria-describedby="whatsapp-token-help"
              />
              <p id="whatsapp-token-help" className="text-sm text-slate-600">
                Usa un token de usuario del sistema emitido para la app de Meta de Reservas y con
                permisos de administración y envío. Se guarda cifrado en el servidor.
              </p>
            </div>
            <Button type="submit" disabled={busy} className="w-fit">
              Validar y conectar número
            </Button>
          </form>
        )}
        {error && (
          <p role="alert" className="rounded-lg bg-red-50 p-3 text-red-800">
            {error}
          </p>
        )}
        {notice && (
          <p role="status" className="rounded-lg bg-emerald-50 p-3 text-emerald-900">
            {notice}
          </p>
        )}
        {busy && (
          <p role="status" className="text-sm text-slate-600">
            Comprobando la configuración…
          </p>
        )}
        <div className="flex flex-wrap gap-2">
          {(!loaded || connected) && (
            <Button variant="outline" disabled={busy} onClick={() => void act("connection/check")}>
              <RefreshCw className="size-4" /> Actualizar desde Meta
            </Button>
          )}
          {loaded && (
            <Button
              variant={connected || showForm ? "outline" : "default"}
              disabled={busy}
              aria-expanded={showForm}
              onClick={() => setShowForm(!showForm)}
            >
              {showForm
                ? "Cerrar formulario"
                : connected
                  ? "Actualizar credencial"
                  : "Introducir credenciales de Meta"}
            </Button>
          )}
          {connected && (
            <Button variant="outline" disabled={busy} onClick={() => setDisconnectOpen(true)}>
              Desconectar
            </Button>
          )}
        </div>
        <Dialog open={disconnectOpen} onOpenChange={setDisconnectOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Desconectar el número</DialogTitle>
              <DialogDescription>
                Reservas dejará de enviar mensajes con este número y eliminará la credencial
                guardada.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button variant="outline" disabled={busy} onClick={() => setDisconnectOpen(false)}>
                Cancelar
              </Button>
              <Button
                variant="destructive"
                disabled={busy}
                onClick={() => void act("connection/disconnect")}
              >
                Desconectar
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
}

function messageFor(failure: unknown) {
  return failure instanceof Error ? failure.message : "No se pudo completar la operación.";
}
