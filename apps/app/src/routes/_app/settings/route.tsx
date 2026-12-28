import { Module, UserRole } from "@mangiar/shared";
import { Link, Outlet, createFileRoute, useMatchRoute } from "@tanstack/react-router";
import { useAppUpdates } from "@/hooks/useAppUpdates";
import { useModules } from "@/hooks/useModules";
import { useRole } from "@/hooks/useRole";
import { cn } from "@/lib/utils";

interface SettingsNavItem {
  label: string;
  to: string;
  module?: Module;
  roles?: UserRole[];
  /** Muestra un punto junto al link (ej. hay una actualización del escritorio para instalar). */
  showDot?: boolean;
}

const ADMIN_MANAGER: UserRole[] = [UserRole.ADMIN, UserRole.MANAGER];

const SETTINGS_NAV_ITEMS: SettingsNavItem[] = [
  { label: "Restaurante", to: "/settings/restaurant", roles: ADMIN_MANAGER },
  { label: "Usuarios", to: "/settings/users", roles: [UserRole.ADMIN] },
  { label: "Salón", to: "/settings/map", module: Module.SALON, roles: ADMIN_MANAGER },
  {
    label: "Reservas",
    to: "/settings/reservations",
    module: Module.RESERVATIONS,
    roles: ADMIN_MANAGER,
  },
  { label: "Delivery", to: "/settings/delivery", module: Module.DELIVERY, roles: ADMIN_MANAGER },
  { label: "Cajas", to: "/settings/cash", module: Module.CASH, roles: ADMIN_MANAGER },
  { label: "Facturación", to: "/settings/fiscal", module: Module.FISCAL, roles: [UserRole.ADMIN] },
  { label: "Impresión", to: "/settings/printing", module: Module.PRINTING, roles: ADMIN_MANAGER },
  { label: "Modo offline", to: "/settings/offline", roles: [UserRole.ADMIN] },
  { label: "Versión", to: "/settings/version", roles: [UserRole.ADMIN] },
];

export const Route = createFileRoute("/_app/settings")({
  component: SettingsLayout,
});

function SettingsLayout() {
  const { hasModule } = useModules();
  const { hasRole } = useRole();
  const matchRoute = useMatchRoute();
  const { state: updateState } = useAppUpdates();
  const updatePending = updateState?.status === "available" || updateState?.status === "downloaded";
  const visibleItems = SETTINGS_NAV_ITEMS.filter(
    (item) => (!item.module || hasModule(item.module)) && (!item.roles || hasRole(...item.roles)),
  ).map((item) => (item.to === "/settings/version" ? { ...item, showDot: updatePending } : item));

  return (
    <div className="flex h-full gap-8">
      {/* overflow-y-auto: con ventanas bajas (notebooks con escalado de Windows) los ítems no entran y se salían del recuadro. */}
      <aside className="w-48 shrink-0 overflow-y-auto rounded-2xl bg-red-500 p-4">
        <p className="mb-3 px-3 text-xs font-semibold uppercase tracking-wide text-white/70">
          Configuración
        </p>
        <nav className="flex flex-col gap-1">
          {visibleItems.map((item) => {
            const isActive = !!matchRoute({ to: item.to, fuzzy: true });
            return (
              <Link
                key={item.to}
                to={item.to}
                className={cn(
                  "flex items-center justify-between rounded-md px-3 py-2 text-sm font-medium",
                  isActive ? "bg-white text-red-500" : "text-white hover:bg-white/10",
                )}
              >
                {item.label}
                {item.showDot && (
                  <span
                    className={cn("h-2 w-2 rounded-full", isActive ? "bg-red-500" : "bg-white")}
                    aria-label="Hay una actualización disponible"
                  />
                )}
              </Link>
            );
          })}
        </nav>
      </aside>
      <div className="min-h-0 min-w-0 flex-1 overflow-y-auto">
        <Outlet />
      </div>
    </div>
  );
}
