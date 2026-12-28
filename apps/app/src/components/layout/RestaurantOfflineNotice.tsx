import type { OfflineStatus } from "@mangiar/shared";
import { useQueryClient } from "@tanstack/react-query";
import { CloudOff, HardDrive, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { Logo } from "@/components/ui/logo";
import { Button } from "@/components/ui/button";
import { apiClient, type ApiEnvelope } from "@/lib/api-client";
import { useOfflineLockStore } from "@/stores/offline-lock.store";

function formatDateTime(iso: string | null): string | null {
  if (!iso) return null;
  return new Date(iso).toLocaleString("es-AR", { dateStyle: "short", timeStyle: "short" });
}

interface RestaurantOfflineNoticeProps {
  status: OfflineStatus;
  onLogout: () => void;
}

/**
 * Pantalla completa que muestra la nube mientras la PC del local tiene el control de los datos
 * (decisión D5 de `mangiar-offline`: solo un aviso, sin datos viejos). "Reintentar" consulta el estado:
 * si el restaurante ya volvió a la nube, se levanta el bloqueo y se recargan los datos.
 */
export function RestaurantOfflineNotice({ status, onLogout }: RestaurantOfflineNoticeProps) {
  const queryClient = useQueryClient();
  const clear = useOfflineLockStore((state) => state.clear);
  const [checking, setChecking] = useState(false);
  const [stillOffline, setStillOffline] = useState(false);
  // ¿El control lo tiene ESTA PC? Pasa si la app se abrió en modo nube en la PC que está en modo offline:
  // en vez de quedar trabada acá, se ofrece volver al modo offline (reinicia la app en modo local).
  const [isThisDevice, setIsThisDevice] = useState(false);

  useEffect(() => {
    const bridge = window.electron;
    if (!bridge?.runtime || !status.deviceId) return;
    void bridge.store.get<string>("deviceId").then((deviceId) => setIsThisDevice(deviceId === status.deviceId));
  }, [status.deviceId]);

  const retry = async () => {
    setChecking(true);
    setStillOffline(false);
    try {
      const { data } = await apiClient.get<ApiEnvelope<OfflineStatus>>("/offline/status");
      if (data.data.offline) {
        setStillOffline(true);
      } else {
        clear();
        await queryClient.invalidateQueries();
      }
    } finally {
      setChecking(false);
    }
  };

  const since = formatDateTime(status.since);
  const lastSync = formatDateTime(status.lastSyncAt);

  return (
    <div className="flex h-screen flex-col items-center justify-center gap-8 bg-neutral-50 p-6">
      <Logo className="h-10" />
      <div className="flex w-full max-w-md flex-col gap-4 rounded-2xl border border-neutral-200 bg-white p-8 text-center shadow-sm">
        <CloudOff className="mx-auto h-10 w-10 text-red-500" />
        <h1 className="text-xl font-semibold text-neutral-900">Este restaurante está en modo offline</h1>
        <p className="text-sm text-neutral-600">
          {isThisDevice
            ? "El modo offline está activo en esta misma PC, pero la app se abrió conectada a la nube. Volvé al modo offline para seguir trabajando con los datos de esta PC."
            : "Los datos están en la PC del local. Cuando esa PC vuelva a conectarse y desactive el modo offline, todo vuelve a estar disponible acá."}
        </p>
        <div className="flex flex-col gap-1 text-xs text-neutral-500">
          {since && <span>En modo offline desde: {since}</span>}
          <span>Última sincronización: {lastSync ?? "todavía ninguna"}</span>
        </div>
        {stillOffline && <p className="text-sm text-neutral-700">Sigue en modo offline.</p>}
        <div className="flex flex-col gap-2 pt-2">
          {isThisDevice && (
            <Button onClick={() => void window.electron?.runtime?.setMode("local")}>
              <HardDrive className="h-4 w-4" />
              Volver al modo offline en esta PC
            </Button>
          )}
          <Button variant={isThisDevice ? "outline" : "default"} onClick={() => void retry()} disabled={checking}>
            <RefreshCw className={checking ? "h-4 w-4 animate-spin" : "h-4 w-4"} />
            Reintentar
          </Button>
          <Button variant="ghost" onClick={onLogout}>
            Cerrar sesión
          </Button>
        </div>
      </div>
    </div>
  );
}
