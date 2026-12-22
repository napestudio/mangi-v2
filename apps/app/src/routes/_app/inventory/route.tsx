import { UserRole } from "@mangiar/shared";
import { Outlet, createFileRoute } from "@tanstack/react-router";
import { RoleGuard } from "@/components/guards/RoleGuard";

// Productos (`/inventory/products`) e Ingredientes (`/inventory/ingredients`) tienen cada uno su
// ícono en la barra superior; este layout solo aplica el gate de rol común a los dos (sin sidebar,
// pedido explícito). NO lleva `<ModuleGuard INVENTORY>`: Productos es CORE. Ingredientes gatea su
// propio `Module.INGREDIENTS` en su ruta.
export const Route = createFileRoute("/_app/inventory")({
  component: () => (
    <RoleGuard roles={[UserRole.ADMIN, UserRole.MANAGER]}>
      <div className="h-full min-h-0">
        <Outlet />
      </div>
    </RoleGuard>
  ),
});
