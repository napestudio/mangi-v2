import { useEffect } from "react";
import type { BusinessHoursStatus } from "@mangiar/shared";
import { useQuery } from "@tanstack/react-query";
import {
  Link,
  Outlet,
  useMatchRoute,
  useNavigate,
} from "@tanstack/react-router";
import {
  Armchair,
  Boxes,
  CalendarClock,
  ClipboardList,
  CloudOff,
  FileText,
  Package,
  LayoutDashboard,
  Receipt,
  Settings,
  ShoppingBag,
  Truck,
  UtensilsCrossed,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Module, UserRole } from "@mangiar/shared";
import { Logo } from "@/components/ui/logo";
import { useToast } from "@/components/ui/toast";
import { UserMenu } from "@/components/layout/UserMenu";
import { useCurrentUser, useLogout } from "@/hooks/useAuth";
import { useOfflineLockStore } from "@/stores/offline-lock.store";
import { ConnectionBanner } from "./ConnectionBanner";
import { RestaurantOfflineNotice } from "./RestaurantOfflineNotice";
import { useModules } from "@/hooks/useModules";
import { useRole } from "@/hooks/useRole";
import { absoluteApiBaseUrl, apiClient, type ApiEnvelope } from "@/lib/api-client";
import { connectSocket } from "@/lib/socket";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth.store";

interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  module?: Module;
  roles?: UserRole[];
}

const ADMIN_MANAGER: UserRole[] = [UserRole.ADMIN, UserRole.MANAGER];

const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", to: "/", icon: LayoutDashboard },
  { label: "Salón", to: "/salon", icon: Armchair, module: Module.SALON },
  { label: "Pedidos", to: "/orders", icon: ClipboardList },
  { label: "Mostrador", to: "/pos/counter", icon: ShoppingBag },

  {
    label: "Reservas",
    to: "/reservations",
    icon: CalendarClock,
    module: Module.RESERVATIONS,
  },
  { label: "Carta/Menú", to: "/menu", icon: UtensilsCrossed },
  // Productos es CORE (sin `module`): ABM + stock. Ingredientes depende de su propio módulo.
  { label: "Productos", to: "/inventory/products", icon: Boxes, roles: ADMIN_MANAGER },
  {
    label: "Ingredientes",
    to: "/inventory/ingredients",
    icon: Package,
    module: Module.INGREDIENTS,
    roles: ADMIN_MANAGER,
  },
  {
    label: "Proveedores",
    to: "/suppliers",
    icon: Truck,
    module: Module.SUPPLIERS,
    roles: ADMIN_MANAGER,
  },
  { label: "Caja", to: "/cash", icon: Wallet, module: Module.CASH },
  {
    label: "Gastos",
    to: "/expenses",
    icon: Receipt,
    module: Module.EXPENSES,
    roles: ADMIN_MANAGER,
  },
  {
    label: "Facturas",
    to: "/invoices",
    icon: FileText,
    module: Module.FISCAL,
    roles: ADMIN_MANAGER,
  },
  { label: "Configuración", to: "/settings/restaurant", icon: Settings, roles: ADMIN_MANAGER },
];

export function AppShell() {
  const { user, restaurant } = useCurrentUser();
  const { hasModule } = useModules();
  const { hasRole } = useRole();
  const matchRoute = useMatchRoute();
  const navigate = useNavigate();
  const logout = useLogout();
  const offlineLock = useOfflineLockStore((state) => state.status);
  const clearOfflineLock = useOfflineLockStore((state) => state.clear);
  // Desestructurado a propósito: `show` está memoizado con `useCallback` en ToastProvider y es
  // referencialmente estable entre renders, a diferencia del objeto `{ show, dismiss }` que
  // devuelve `useToast()` completo (ese sí cambia de identidad en cada render de ToastProvider,
  // ej. cada vez que aparece/desaparece CUALQUIER toast en la app) — necesario para poder listarlo
  // en el array de deps del efecto de abajo sin re-disparar la suscripción al socket en cada toast.
  const { show: showToast } = useToast();
  const visibleNavItems = NAV_ITEMS.filter(
    (item) => (!item.module || hasModule(item.module)) && (!item.roles || hasRole(...item.roles)),
  );

  const { data: hoursStatus } = useQuery({
    queryKey: ["business-hours-status"],
    queryFn: async () => {
      const { data } = await apiClient.get<ApiEnvelope<BusinessHoursStatus>>(
        "/business-hours/status",
      );
      return data.data;
    },
    refetchInterval: 60_000,
  });

  const handleLogout = () => {
    logout.mutate(undefined, {
      onSettled: () => {
        clearOfflineLock();
        void navigate({ to: "/login" });
      },
    });
  };

  useEffect(() => {
    document.title = restaurant?.name
      ? `${restaurant.name} · Mangi.ar`
      : "Mangi.ar";
  }, [restaurant?.name]);

  useEffect(() => {
    if (!restaurant?.id) return;

    const socket = connectSocket(restaurant.id);
    const handlePrintJob = ({ printJob }: { printJob: unknown }) => {
      const accessToken = useAuthStore.getState().accessToken;
      void window.electron?.print?.job(printJob, accessToken, absoluteApiBaseUrl());
    };
    // No es parte del puente con Electron — este evento solo le avisa a CUALQUIER pantalla
    // conectada que un ticket real (no una prueba, que ya tiene su propio aviso) falló, para que el
    // mozo se entere sin tener que estar parado al lado de la impresora física (ver mangiar-printing
    // SKILL.md).
    const handlePrintJobFailed = ({ message }: { message: string }) => {
      showToast({ message, variant: "error", duration: 8000 });
    };
    socket.on("print:job", handlePrintJob);
    socket.on("print:job_failed", handlePrintJobFailed);

    return () => {
      socket.off("print:job", handlePrintJob);
      socket.off("print:job_failed", handlePrintJobFailed);
    };
  }, [restaurant?.id, showToast]);

  // Modo offline: la nube bloqueó este restaurante (la PC del local tiene el control). Va después de
  // todos los hooks a propósito (un return temprano antes rompería el orden de hooks).
  if (offlineLock) {
    return <RestaurantOfflineNotice status={offlineLock} onLogout={handleLogout} />;
  }

  return (
    <div className="flex h-screen flex-col bg-neutral-50">
      {/* minmax(0,1fr): sin esto las columnas laterales no se achican por debajo de su contenido y un nombre de
          restaurante largo hacía la página más ancha que la ventana (scroll horizontal). */}
      <header className="grid h-16 shrink-0 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center px-4">
        <div className="flex min-w-0 items-center gap-2">
          <Logo />
        </div>

        <nav className="flex items-center gap-1 rounded-full bg-white px-2 py-1.5 shadow-md">
          {visibleNavItems.map((item) => {
            const isActive = !!matchRoute({ to: item.to, fuzzy: true });
            return (
              <Link
                key={item.to}
                to={item.to}
                title={item.label}
                aria-label={item.label}
                className={cn(
                  "flex h-10 w-10 items-center justify-center rounded-full",
                  isActive
                    ? "bg-red-500 text-white"
                    : "text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900",
                )}
              >
                <item.icon className="h-5 w-5" />
              </Link>
            );
          })}
        </nav>

        <div className="flex min-w-0 items-center justify-end gap-3">
          {/* Modo offline: siempre visible (también en ventanas angostas) y para todos los roles. */}
          {window.electron?.runtime?.mode === "local" &&
            (hasRole(UserRole.ADMIN) ? (
              <Link
                to="/settings/offline"
                className="flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900 hover:bg-amber-200"
                title="La app trabaja sin internet en esta PC"
              >
                <CloudOff className="h-3.5 w-3.5" />
                Modo offline
              </Link>
            ) : (
              <span
                className="flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-900"
                title="La app trabaja sin internet en esta PC"
              >
                <CloudOff className="h-3.5 w-3.5" />
                Modo offline
              </span>
            ))}
          <div className="hidden min-w-0 items-center gap-2 sm:flex">
            {/* Nombres largos se cortan con "…"; el completo queda en el tooltip. */}
            <span className="truncate text-sm text-neutral-500" title={restaurant?.name ?? "Mangiar"}>
              {restaurant?.name ?? "Mangiar"}
            </span>
            {hoursStatus && (
              <span
                className={cn(
                  "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium",
                  hoursStatus.isOpen
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-neutral-200 text-neutral-600",
                )}
              >
                {hoursStatus.isOpen ? "Abierto" : "Cerrado"}
              </span>
            )}
          </div>
          <UserMenu
            name={user?.name ?? user?.username}
            onLogout={handleLogout}
          />
        </div>
      </header>
      <ConnectionBanner />
      <main className="flex-1 overflow-y-auto p-6">
        <Outlet />
      </main>
    </div>
  );
}
