import { useState } from "react";
import { PriceType, UserRole, type MenuDetail, type MenuListItem } from "@mangiar/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import { isAxiosError } from "axios";
import { Plus } from "lucide-react";
import { MenuQrCode } from "@/components/menu/MenuQrCode";
import { MenuStatusBadge } from "@/components/menu/MenuStatusBadge";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SidePanel, useSidePanel } from "@/components/ui/side-panel";
import { useToast } from "@/components/ui/toast";
import { useRole } from "@/hooks/useRole";
import { apiClient, type ApiEnvelope } from "@/lib/api-client";
import { PRICE_TYPE_LABELS } from "@/lib/labels";

export const Route = createFileRoute("/_app/menu/")({
  component: MenusPage,
});

function extractErrorMessage(error: unknown, fallback: string): string {
  if (isAxiosError<{ error?: string }>(error)) {
    return error.response?.data?.error ?? fallback;
  }
  return fallback;
}

const columns: ColumnDef<MenuListItem>[] = [
  { id: "name", header: "Nombre", cell: ({ row }) => <span className="font-medium">{row.original.name}</span> },
  { id: "status", header: "Estado", cell: ({ row }) => <MenuStatusBadge isActive={row.original.isActive} /> },
  { id: "priceType", header: "Tipo de precio", cell: ({ row }) => PRICE_TYPE_LABELS[row.original.priceType] },
  { id: "sections", header: "Grupos", cell: ({ row }) => row.original.sectionCount },
  { id: "items", header: "Productos", cell: ({ row }) => row.original.itemCount },
];

/** Cartas (QR). Lectura para cualquier rol; crear/editar/eliminar solo ADMIN/MANAGER (el backend
 * lo valida igual — acá solo se ocultan los botones). */
function MenusPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const toast = useToast();
  const { hasRole } = useRole();
  const canManage = hasRole(UserRole.ADMIN, UserRole.MANAGER);
  const panel = useSidePanel<string>();

  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [newPriceType, setNewPriceType] = useState<PriceType>(PriceType.DINE_IN);
  const [confirmingDelete, setConfirmingDelete] = useState(false);

  const { data: menus, isLoading } = useQuery({
    queryKey: ["menus"],
    queryFn: async () => {
      const { data } = await apiClient.get<ApiEnvelope<MenuListItem[]>>("/menus");
      return data.data;
    },
  });

  const selected = menus?.find((menu) => menu.id === panel.selected) ?? null;

  const createMenu = useMutation({
    mutationFn: async () => {
      const { data } = await apiClient.post<ApiEnvelope<MenuDetail>>("/menus", {
        name: newName.trim(),
        priceType: newPriceType,
        isActive: true,
      });
      return data.data;
    },
    onSuccess: (menu) => {
      void queryClient.invalidateQueries({ queryKey: ["menus"] });
      setCreating(false);
      setNewName("");
      toast.show({ message: "Carta creada. Ahora armá sus grupos.", variant: "success" });
      void navigate({ to: "/menu/$menuId/edit", params: { menuId: menu.id } });
    },
  });

  const deleteMenu = useMutation({
    mutationFn: async () => {
      if (!panel.selected) return;
      await apiClient.delete(`/menus/${panel.selected}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["menus"] });
      closePanel();
      toast.show({ message: "Carta eliminada correctamente.", variant: "success" });
    },
  });

  function closePanel() {
    panel.close();
    setConfirmingDelete(false);
    deleteMenu.reset();
  }

  function openMenu(row: MenuListItem) {
    setConfirmingDelete(false);
    deleteMenu.reset();
    panel.open(row.id);
  }

  return (
    <div className="flex h-full flex-col gap-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-neutral-900">Cartas</h1>
          <p className="text-sm text-neutral-500">Las cartas que tus clientes ven al escanear el QR.</p>
        </div>
        {canManage && !creating && (
          <Button size="sm" onClick={() => setCreating(true)}>
            <Plus className="h-4 w-4" /> Carta
          </Button>
        )}
      </div>

      {creating && (
        <form
          className="flex flex-col gap-3 rounded-lg border border-neutral-200 bg-white p-4 sm:flex-row sm:items-end"
          onSubmit={(event) => {
            event.preventDefault();
            if (newName.trim()) createMenu.mutate();
          }}
        >
          <div className="flex flex-1 flex-col gap-1.5">
            <Label htmlFor="menuName">Nombre</Label>
            <Input
              id="menuName"
              placeholder="Ej. Carta principal, Delivery, Desayunos"
              value={newName}
              onChange={(event) => setNewName(event.target.value)}
              autoFocus
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="menuPriceType">Precio que muestra</Label>
            <select
              id="menuPriceType"
              className="h-10 rounded-md border border-neutral-300 bg-white px-3 text-sm"
              value={newPriceType}
              onChange={(event) => setNewPriceType(event.target.value as PriceType)}
            >
              {Object.values(PriceType).map((type) => (
                <option key={type} value={type}>
                  {PRICE_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
          </div>
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="ghost" onClick={() => setCreating(false)}>
              Cancelar
            </Button>
            <Button type="submit" size="sm" disabled={!newName.trim() || createMenu.isPending}>
              Crear y editar
            </Button>
          </div>
          {createMenu.isError && (
            <p className="text-sm text-red-600">{extractErrorMessage(createMenu.error, "No se pudo crear la carta.")}</p>
          )}
        </form>
      )}

      <DataTable
        columns={columns}
        data={menus ?? []}
        isLoading={isLoading}
        onRowClick={openMenu}
        emptyMessage={canManage ? "Todavía no hay cartas. Creá la primera con “+ Carta”." : "Todavía no hay cartas."}
        className="flex-1"
      />

      <SidePanel open={panel.isOpen} onClose={closePanel} title={selected?.name} bodyClassName="flex min-h-0 flex-1 flex-col">
        {selected && (
          <div className="flex h-full min-h-0 flex-col">
            <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 py-4 text-sm">
              <dl className="grid grid-cols-2 gap-4">
                <div className="col-span-2">
                  <dt className="text-xs font-medium uppercase text-neutral-500">Nombre</dt>
                  <dd className="text-neutral-900">{selected.name}</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase text-neutral-500">Estado</dt>
                  <dd className="mt-0.5">
                    <MenuStatusBadge isActive={selected.isActive} />
                  </dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase text-neutral-500">Tipo de precio</dt>
                  <dd className="text-neutral-900">{PRICE_TYPE_LABELS[selected.priceType]}</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase text-neutral-500">Grupos</dt>
                  <dd className="text-neutral-900">{selected.sectionCount}</dd>
                </div>
                <div>
                  <dt className="text-xs font-medium uppercase text-neutral-500">Productos</dt>
                  <dd className="text-neutral-900">{selected.itemCount}</dd>
                </div>
              </dl>

              <div className="flex flex-col gap-2">
                <p className="text-xs font-medium uppercase text-neutral-500">Código QR</p>
                <MenuQrCode url={selected.publicUrl} fileName={selected.slug} />
                {!selected.isActive && (
                  <p className="text-xs text-amber-700">
                    La carta está inactiva: quien escanee el QR va a ver “Carta no disponible” hasta que la actives.
                  </p>
                )}
              </div>
            </div>

            {canManage && (
              <div className="flex shrink-0 gap-2 border-t border-neutral-200 px-6 py-3">
                {confirmingDelete ? (
                  <div className="flex w-full flex-col gap-2">
                    <p className="text-xs text-neutral-600">
                      ¿Eliminar esta carta? El QR impreso dejará de funcionar. Esta acción no se puede deshacer.
                    </p>
                    {deleteMenu.isError && (
                      <p className="text-xs text-red-600">
                        {extractErrorMessage(deleteMenu.error, "No se pudo eliminar la carta.")}
                      </p>
                    )}
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="flex-1"
                        onClick={() => {
                          setConfirmingDelete(false);
                          deleteMenu.reset();
                        }}
                      >
                        No
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        className="flex-1"
                        disabled={deleteMenu.isPending}
                        onClick={() => deleteMenu.mutate()}
                      >
                        Sí, eliminar
                      </Button>
                    </div>
                  </div>
                ) : (
                  <>
                    <Button
                      size="sm"
                      className="flex-1"
                      onClick={() => void navigate({ to: "/menu/$menuId/edit", params: { menuId: selected.id } })}
                    >
                      Editar
                    </Button>
                    <Button size="sm" variant="destructive" onClick={() => setConfirmingDelete(true)}>
                      Eliminar
                    </Button>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </SidePanel>
    </div>
  );
}
