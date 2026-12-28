import { useState, type ReactNode } from "react";
import { UserRole } from "@mangiar/shared";
import { createFileRoute } from "@tanstack/react-router";
import { CheckCircle2, Cloud, CloudOff, CloudUpload, HardDrive, RefreshCw, TriangleAlert } from "lucide-react";
import { RoleGuard } from "@/components/guards/RoleGuard";
import { Button } from "@/components/ui/button";
import { useMirror, type MirrorAction } from "@/hooks/useMirror";

export const Route = createFileRoute("/_app/settings/offline")({
  component: () => (
    <RoleGuard roles={[UserRole.ADMIN]}>
      <OfflineSettingsPage />
    </RoleGuard>
  ),
});

function formatDateTime(iso: string | null | undefined): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" });
}

/**
 * Modo offline (fase 6 de `mangiar-offline`): preparar esta PC, ver el estado de la copia local, pasar a
 * offline, sincronizar y volver a la nube. Solo ADMIN y solo en la app de escritorio (la PC principal).
 */
function OfflineSettingsPage() {
  const mirror = useMirror({ poll: true });

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold text-neutral-900">Modo offline</h1>
        <p className="text-sm text-neutral-500">
          Para seguir vendiendo cuando se corta internet: la PC principal del local guarda una copia del restaurante y, en modo offline,
          trabaja sola hasta que vuelva la conexión.
        </p>
      </div>

      {!mirror.available ? (
        <Panel>
          <p className="text-neutral-700">
            El modo offline se configura desde la app de escritorio instalada en la PC principal del local (la de la
            caja). En el navegador no está disponible.
          </p>
        </Panel>
      ) : mirror.mode === "local" ? (
        <OfflineActive mirror={mirror} />
      ) : mirror.state === null ? (
        <Panel>Cargando…</Panel>
      ) : !mirror.state.enabled ? (
        <NotPrepared mirror={mirror} />
      ) : (
        <Prepared mirror={mirror} />
      )}

      {mirror.error && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
          <div className="flex flex-col gap-1">
            <span className="font-medium">No se pudo completar la acción.</span>
            <span className="break-words">{mirror.error}</span>
          </div>
        </div>
      )}
    </div>
  );
}

type Mirror = ReturnType<typeof useMirror>;

function NotPrepared({ mirror }: { mirror: Mirror }) {
  return (
    <Panel>
      <div className="flex items-center gap-2 font-medium text-neutral-900">
        <HardDrive className="h-5 w-5 text-neutral-500" />
        Esta PC todavía no está preparada
      </div>
      <ul className="list-disc space-y-1 pl-5 text-neutral-600">
        <li>Va a guardar una copia del restaurante y mantenerla al día mientras haya internet.</li>
        <li>Si se corta internet, desde acá podés pasar a modo offline y seguir vendiendo en esta PC.</li>
        <li>Solo una PC por restaurante: preparar esta deja sin efecto cualquier otra preparada antes.</li>
      </ul>
      <div>
        <Button onClick={() => void mirror.run("enable")} disabled={mirror.running !== null}>
          <HardDrive className="h-4 w-4" />
          {mirror.running === "enable" ? "Preparando…" : "Preparar esta PC para modo offline"}
        </Button>
      </div>
    </Panel>
  );
}

function CopyStatus({ status }: { status: DesktopMirrorStatus | null }) {
  if (!status || status.phase === "starting") {
    return <StatusLine icon={<RefreshCw className="h-4 w-4 animate-spin text-neutral-500" />} text="Iniciando la copia…" />;
  }
  if (status.phase === "snapshot") {
    return (
      <StatusLine
        icon={<RefreshCw className="h-4 w-4 animate-spin text-neutral-500" />}
        text="Bajando la copia completa del restaurante (puede tardar unos minutos la primera vez)…"
      />
    );
  }
  if (status.phase === "error") {
    return (
      <StatusLine
        icon={<TriangleAlert className="h-4 w-4 text-amber-600" />}
        text={`La copia no se pudo actualizar: ${status.lastError ?? "error desconocido"}. Se reintenta sola.`}
      />
    );
  }
  const last = formatDateTime(status.lastPullAt);
  return (
    <StatusLine
      icon={<CheckCircle2 className="h-4 w-4 text-green-600" />}
      text={`Copia al día${last ? ` — última actualización: ${last}` : ""}`}
    />
  );
}

function Prepared({ mirror }: { mirror: Mirror }) {
  const [confirming, setConfirming] = useState<"goOffline" | "disable" | null>(null);
  const status = mirror.state?.status ?? null;
  const copyReady = Boolean(status?.snapshotDone);

  const confirm = (action: MirrorAction) => {
    setConfirming(null);
    void mirror.run(action);
  };

  if (mirror.running === "goOffline") {
    return (
      <Panel>
        <StatusLine
          icon={<RefreshCw className="h-4 w-4 animate-spin text-neutral-500" />}
          text="Pasando a modo offline: tomando el control y bajando lo último. La app se va a reiniciar sola."
        />
      </Panel>
    );
  }

  return (
    <>
      <Panel>
        <div className="flex items-center gap-2 font-medium text-neutral-900">
          <Cloud className="h-5 w-5 text-neutral-500" />
          Conectado a la nube · esta PC está preparada
        </div>
        <CopyStatus status={status} />
      </Panel>

      <Panel>
        <p className="font-medium text-neutral-900">¿Se cortó internet?</p>
        <p className="text-neutral-600">
          Para pasar a modo offline hace falta conexión <strong>un momento</strong> (por ejemplo, compartiendo internet
          desde un celular): la nube tiene que registrar que esta PC toma el control. Después podés seguir sin internet.
        </p>
        {confirming === "goOffline" ? (
          <ConfirmRow
            text="Mientras dure el modo offline, el restaurante solo se va a poder usar desde esta PC: la web y las otras terminales quedan bloqueadas. La facturación electrónica no va a estar disponible. ¿Pasar a modo offline?"
            confirmLabel="Sí, pasar a modo offline"
            onCancel={() => setConfirming(null)}
            onConfirm={() => confirm("goOffline")}
          />
        ) : (
          <div>
            <Button onClick={() => setConfirming("goOffline")} disabled={!copyReady || mirror.running !== null}>
              <CloudOff className="h-4 w-4" />
              Pasar a modo offline
            </Button>
            {!copyReady && <p className="mt-2 text-xs text-neutral-500">Disponible cuando termine la primera copia.</p>}
          </div>
        )}
      </Panel>

      <Panel>
        {confirming === "disable" ? (
          <ConfirmRow
            text="Esta PC va a dejar de guardar la copia del restaurante y no se va a poder pasar a modo offline desde acá. ¿Continuar?"
            confirmLabel="Sí, dejar de usarla"
            onCancel={() => setConfirming(null)}
            onConfirm={() => confirm("disable")}
          />
        ) : (
          <div className="flex items-center justify-between gap-4">
            <p className="text-neutral-600">¿Ya no querés usar esta PC para el modo offline?</p>
            <Button variant="ghost" size="sm" onClick={() => setConfirming("disable")} disabled={mirror.running !== null}>
              {mirror.running === "disable" ? "Quitando…" : "Dejar de usar esta PC"}
            </Button>
          </div>
        )}
      </Panel>
    </>
  );
}

function OfflineActive({ mirror }: { mirror: Mirror }) {
  const [confirming, setConfirming] = useState(false);
  const status = mirror.state?.status ?? null;
  const pending = status?.pendingLocalChanges ?? 0;
  const lastUpload = formatDateTime(status?.lastUploadAt);

  if (mirror.running === "goOnline") {
    return (
      <Panel>
        <StatusLine
          icon={<RefreshCw className="h-4 w-4 animate-spin text-neutral-500" />}
          text="Volviendo a la nube: subiendo los cambios. La app se va a reiniciar sola al terminar."
        />
      </Panel>
    );
  }

  return (
    <>
      <Panel>
        <div className="flex items-center gap-2 font-medium text-neutral-900">
          <CloudOff className="h-5 w-5 text-amber-600" />
          Modo offline activo en esta PC
        </div>
        <p className="text-neutral-600">
          {pending === 0
            ? "No hay cambios pendientes de subir."
            : `${pending} ${pending === 1 ? "cambio pendiente" : "cambios pendientes"} de subir a la nube.`}
        </p>
        <p className="text-xs text-neutral-500">Última sincronización: {lastUpload ?? "todavía ninguna"}</p>
      </Panel>

      <Panel>
        <p className="font-medium text-neutral-900">Con internet (aunque sea un rato)</p>
        <p className="text-neutral-600">
          <strong>Sincronizar ahora</strong> sube lo vendido como respaldo y seguís en modo offline.{" "}
          <strong>Volver a la nube</strong> sube todo y la app vuelve a trabajar con internet.
        </p>
        {confirming ? (
          <ConfirmRow
            text="Se van a subir todos los cambios y la app se va a reiniciar conectada a la nube. Hace falta internet hasta que termine. ¿Volver a la nube?"
            confirmLabel="Sí, volver a la nube"
            onCancel={() => setConfirming(false)}
            onConfirm={() => {
              setConfirming(false);
              void mirror.run("goOnline");
            }}
          />
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => void mirror.run("syncNow")} disabled={mirror.running !== null}>
              <CloudUpload className="h-4 w-4" />
              {mirror.running === "syncNow" ? "Sincronizando…" : "Sincronizar ahora"}
            </Button>
            <Button onClick={() => setConfirming(true)} disabled={mirror.running !== null}>
              <Cloud className="h-4 w-4" />
              Volver a la nube
            </Button>
          </div>
        )}
      </Panel>
    </>
  );
}

function ConfirmRow({
  text,
  confirmLabel,
  onCancel,
  onConfirm,
}: {
  text: string;
  confirmLabel: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="flex flex-col gap-2 rounded-md bg-neutral-50 p-3">
      <p className="text-sm text-neutral-700">{text}</p>
      <div className="flex gap-2">
        <Button variant="ghost" size="sm" onClick={onCancel}>
          No
        </Button>
        <Button size="sm" onClick={onConfirm}>
          {confirmLabel}
        </Button>
      </div>
    </div>
  );
}

function StatusLine({ icon, text }: { icon: ReactNode; text: string }) {
  return (
    <div className="flex items-start gap-2 text-neutral-700">
      <span className="mt-0.5 shrink-0">{icon}</span>
      <span>{text}</span>
    </div>
  );
}

function Panel({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-3 rounded-lg border border-neutral-200 bg-white p-4 text-sm">{children}</div>;
}
