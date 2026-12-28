import { UserRole } from "@mangiar/shared";
import { Link } from "@tanstack/react-router";
import { WifiOff } from "lucide-react";
import { useMirror } from "@/hooks/useMirror";
import { useRole } from "@/hooks/useRole";
import { useConnectionStore } from "@/stores/connection.store";

/**
 * Aviso no bloqueante cuando un pedido al servidor falla por red (ver `connection.store.ts`). Si la app
 * está en la nube y esta PC está preparada para el modo offline, ofrece pasar a modo offline: lo hace un
 * ADMIN desde Configuración (hace falta internet un momento, por ejemplo con el hotspot del celular).
 */
export function ConnectionBanner() {
  const lost = useConnectionStore((state) => state.lost);
  const mirror = useMirror();
  const { hasRole } = useRole();
  if (!lost) return null;

  const isLocal = mirror.mode === "local";
  const canGoOffline = !isLocal && mirror.state?.enabled === true;

  return (
    <div className="flex shrink-0 flex-wrap items-center justify-center gap-x-3 gap-y-1 border-y border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
      <WifiOff className="h-4 w-4 shrink-0" />
      <span className="font-medium">
        {isLocal ? "La app no puede comunicarse con el servidor de esta PC." : "Sin conexión con el servidor."}
      </span>
      <span>
        {isLocal
          ? "Cerrá y volvé a abrir la app."
          : canGoOffline
            ? hasRole(UserRole.ADMIN)
              ? "Para seguir vendiendo podés pasar a modo offline."
              : "Para seguir vendiendo, un administrador puede pasar la app a modo offline."
            : "Revisá la conexión a internet."}
      </span>
      {canGoOffline && hasRole(UserRole.ADMIN) && (
        <Link to="/settings/offline" className="font-medium underline">
          Ir a Modo offline
        </Link>
      )}
    </div>
  );
}
