import { useState, type ReactNode } from "react";
import { UserRole } from "@mangiar/shared";
import { createFileRoute } from "@tanstack/react-router";
import { CheckCircle2, Download, RefreshCw, RotateCw, TriangleAlert } from "lucide-react";
import { RoleGuard } from "@/components/guards/RoleGuard";
import { Button } from "@/components/ui/button";
import { useAppUpdates } from "@/hooks/useAppUpdates";

export const Route = createFileRoute("/_app/settings/version")({
  component: () => (
    <RoleGuard roles={[UserRole.ADMIN]}>
      <VersionSettingsPage />
    </RoleGuard>
  ),
});

function formatDateTime(iso: string | null): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" });
}

function VersionSettingsPage() {
  const { isDesktop, currentVersion, state, check, download, install } = useAppUpdates();

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold text-neutral-900">Versión</h1>

      <div className="flex flex-col gap-1 rounded-lg border border-neutral-200 bg-white p-4">
        <p className="text-sm text-neutral-500">{isDesktop ? "Versión instalada" : "Versión de la web"}</p>
        <p className="text-3xl font-semibold text-neutral-900">v{currentVersion}</p>
      </div>

      {isDesktop ? (
        <DesktopUpdatePanel state={state} onCheck={check} onDownload={download} onInstall={install} />
      ) : (
        <div className="rounded-lg border border-neutral-200 bg-white p-4 text-sm text-neutral-600">
          En el navegador, Mangiar se actualiza solo cada vez que publicamos una versión nueva: no hace falta
          instalar nada. Las actualizaciones del programa de escritorio se gestionan desde esta misma pantalla,
          abierta en la app instalada.
        </div>
      )}
    </div>
  );
}

interface DesktopUpdatePanelProps {
  state: DesktopUpdateState | null;
  onCheck: () => void;
  onDownload: () => void;
  onInstall: () => void;
}

function DesktopUpdatePanel({ state, onCheck, onDownload, onInstall }: DesktopUpdatePanelProps) {
  const [confirmingInstall, setConfirmingInstall] = useState(false);

  if (!state) {
    return <Panel>Cargando estado de actualizaciones...</Panel>;
  }

  const lastChecked = formatDateTime(state.lastCheckedAt);
  const checkButton = (
    <Button variant="outline" size="sm" onClick={onCheck} disabled={state.status === "checking"}>
      <RefreshCw className="h-4 w-4" />
      Buscar actualizaciones
    </Button>
  );

  switch (state.status) {
    case "unsupported":
      return (
        <Panel>
          Las actualizaciones solo funcionan en la app instalada con el instalador oficial (no en modo desarrollo).
        </Panel>
      );

    case "checking":
      return (
        <Panel>
          <span className="flex items-center gap-2 text-neutral-600">
            <RefreshCw className="h-4 w-4 animate-spin" />
            Buscando actualizaciones...
          </span>
        </Panel>
      );

    case "idle":
    case "not-available":
      return (
        <Panel>
          <div className="flex items-center gap-2 text-neutral-900">
            <CheckCircle2 className="h-5 w-5 text-green-600" />
            <span className="font-medium">
              {state.status === "not-available" ? "Estás usando la última versión." : "Todavía no se buscaron actualizaciones."}
            </span>
          </div>
          {lastChecked && <p className="text-xs text-neutral-500">Última búsqueda: {lastChecked}</p>}
          <div>{checkButton}</div>
        </Panel>
      );

    case "available":
      return (
        <Panel>
          <p className="font-medium text-neutral-900">Hay una versión nueva disponible: v{state.availableVersion}</p>
          {state.releaseDate && (
            <p className="text-xs text-neutral-500">Publicada el {formatDateTime(state.releaseDate)}</p>
          )}
          <ReleaseNotes notes={state.releaseNotes} />
          <div>
            <Button onClick={onDownload}>
              <Download className="h-4 w-4" />
              Descargar actualización
            </Button>
          </div>
        </Panel>
      );

    case "downloading":
      return (
        <Panel>
          <p className="font-medium text-neutral-900">Descargando v{state.availableVersion}...</p>
          <div className="h-2 w-full overflow-hidden rounded-full bg-neutral-100">
            <div
              className="h-full rounded-full bg-red-500 transition-[width]"
              style={{ width: `${state.progressPercent ?? 0}%` }}
            />
          </div>
          <p className="text-xs text-neutral-500">
            {state.progressPercent ?? 0}% — podés seguir usando la app mientras se descarga.
          </p>
        </Panel>
      );

    case "downloaded":
      return (
        <Panel>
          <p className="font-medium text-neutral-900">La versión v{state.availableVersion} está lista para instalar.</p>
          <ReleaseNotes notes={state.releaseNotes} />
          {confirmingInstall ? (
            <div className="flex flex-col gap-2 rounded-md bg-neutral-50 p-3">
              <p className="text-sm text-neutral-700">
                La app se va a cerrar, instalar la actualización y volver a abrir (tarda menos de un minuto). Conviene
                hacerlo cuando no haya pedidos en curso. ¿Seguro?
              </p>
              <div className="flex gap-2">
                <Button variant="ghost" size="sm" onClick={() => setConfirmingInstall(false)}>
                  No
                </Button>
                <Button size="sm" onClick={onInstall}>
                  <RotateCw className="h-4 w-4" />
                  Sí, reiniciar e instalar
                </Button>
              </div>
            </div>
          ) : (
            <div>
              <Button onClick={() => setConfirmingInstall(true)}>
                <RotateCw className="h-4 w-4" />
                Reiniciar e instalar
              </Button>
            </div>
          )}
          <p className="text-xs text-neutral-500">
            Si no reiniciás ahora, la actualización se instala sola la próxima vez que se cierre la app.
          </p>
        </Panel>
      );

    case "error":
      return (
        <Panel>
          <div className="flex items-center gap-2 text-neutral-900">
            <TriangleAlert className="h-5 w-5 text-amber-600" />
            <span className="font-medium">No se pudo completar la actualización.</span>
          </div>
          <p className="text-sm text-neutral-600">Revisá la conexión a internet y probá de nuevo.</p>
          {state.error && <p className="break-words text-xs text-neutral-400">Detalle: {state.error}</p>}
          <div>{checkButton}</div>
        </Panel>
      );
  }
}

function Panel({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-3 rounded-lg border border-neutral-200 bg-white p-4 text-sm">{children}</div>;
}

function ReleaseNotes({ notes }: { notes: string | null }) {
  if (!notes) return null;
  return (
    <div className="flex flex-col gap-1">
      <p className="text-xs font-semibold uppercase tracking-wide text-neutral-500">Novedades</p>
      <p className="whitespace-pre-line text-sm text-neutral-700">{notes}</p>
    </div>
  );
}
