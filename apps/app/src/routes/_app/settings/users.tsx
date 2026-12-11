import { useState } from "react";
import { ASSIGNABLE_USER_ROLES, UserRole, type UserListItem } from "@mangiar/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import { isAxiosError } from "axios";
import { Plus } from "lucide-react";
import { RoleGuard } from "@/components/guards/RoleGuard";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SidePanel, useSidePanel } from "@/components/ui/side-panel";
import { apiClient, type ApiEnvelope } from "@/lib/api-client";
import { USER_ROLE_LABELS } from "@/lib/labels";
import { sanitizeUsernameHandle } from "@/lib/username";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/settings/users")({
  component: () => (
    <RoleGuard roles={[UserRole.ADMIN]}>
      <UsersSettingsPage />
    </RoleGuard>
  ),
});

function extractErrorMessage(error: unknown, fallback: string): string {
  if (isAxiosError<{ error?: string }>(error)) {
    return error.response?.data?.error ?? fallback;
  }
  return fallback;
}

interface CreateUserForm {
  name: string;
  username: string;
  email: string;
  password: string;
  role: UserRole;
}

function emptyCreateForm(): CreateUserForm {
  return { name: "", username: "", email: "", password: "", role: UserRole.WAITER };
}

const columns: ColumnDef<UserListItem>[] = [
  { accessorKey: "name", header: "Nombre", cell: ({ row }) => row.original.name ?? row.original.username },
  { accessorKey: "username", header: "Usuario" },
  { accessorKey: "email", header: "Email" },
  { id: "role", header: "Rol", cell: ({ row }) => USER_ROLE_LABELS[row.original.role] },
  {
    id: "status",
    header: "Estado",
    cell: ({ row }) => (
      <span
        className={cn(
          "rounded-full px-2 py-0.5 text-xs font-medium",
          row.original.isActive ? "bg-emerald-100 text-emerald-700" : "bg-neutral-100 text-neutral-500",
        )}
      >
        {row.original.isActive ? "Activo" : "Inactivo"}
      </span>
    ),
  },
];

function UsersSettingsPage() {
  const queryClient = useQueryClient();
  const panel = useSidePanel<UserListItem>();

  const [isCreating, setIsCreating] = useState(false);
  const [createForm, setCreateForm] = useState<CreateUserForm>(emptyCreateForm());

  const [editName, setEditName] = useState("");
  const [editEmail, setEditEmail] = useState("");
  const [editRole, setEditRole] = useState<UserRole>(UserRole.WAITER);
  const [editPassword, setEditPassword] = useState("");
  const [confirmingDeactivate, setConfirmingDeactivate] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [prevSelected, setPrevSelected] = useState(panel.selected);

  const { data: users, isLoading } = useQuery({
    queryKey: ["users"],
    queryFn: async () => {
      const { data } = await apiClient.get<ApiEnvelope<UserListItem[]>>("/users");
      return data.data;
    },
  });

  const { data: restaurant } = useQuery({
    queryKey: ["restaurant-me"],
    queryFn: async () => {
      const { data } = await apiClient.get<ApiEnvelope<{ slug: string }>>("/restaurants/me");
      return data.data;
    },
  });

  const createUser = useMutation({
    mutationFn: async () => {
      await apiClient.post("/users", {
        name: createForm.name,
        username: createForm.username,
        email: createForm.email,
        password: createForm.password,
        role: createForm.role,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["users"] });
      setIsCreating(false);
      setCreateForm(emptyCreateForm());
    },
  });

  const updateUser = useMutation({
    mutationFn: async () => {
      if (!panel.selected) return;
      await apiClient.patch(`/users/${panel.selected.id}`, {
        name: editName || undefined,
        email: editEmail,
        role: editRole,
        password: editPassword || undefined,
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["users"] });
      setEditPassword("");
    },
  });

  const deactivateUser = useMutation({
    mutationFn: async () => {
      if (!panel.selected) return;
      await apiClient.patch(`/users/${panel.selected.id}/deactivate`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["users"] });
      setConfirmingDeactivate(false);
    },
  });

  const reactivateUser = useMutation({
    mutationFn: async () => {
      if (!panel.selected) return;
      await apiClient.patch(`/users/${panel.selected.id}/reactivate`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["users"] });
    },
  });

  const removeUser = useMutation({
    mutationFn: async () => {
      if (!panel.selected) return;
      await apiClient.delete(`/users/${panel.selected.id}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["users"] });
      panel.close();
    },
  });

  if (panel.selected !== prevSelected) {
    setPrevSelected(panel.selected);
    setEditName(panel.selected?.name ?? "");
    setEditEmail(panel.selected?.email ?? "");
    setEditRole(panel.selected?.role ?? UserRole.WAITER);
    setEditPassword("");
    setConfirmingDeactivate(false);
    setConfirmingDelete(false);
    deactivateUser.reset();
    reactivateUser.reset();
    removeUser.reset();
  }

  return (
    <div className="flex h-full flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-neutral-900">Usuarios</h1>
        {!isCreating && (
          <Button size="sm" variant="outline" onClick={() => setIsCreating(true)}>
            <Plus className="h-4 w-4" /> Usuario
          </Button>
        )}
      </div>

      {isCreating && (
        <div className="flex flex-col gap-3 rounded-lg border border-neutral-200 bg-white p-3">
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="createName">Nombre</Label>
              <Input
                id="createName"
                autoFocus
                value={createForm.name}
                onChange={(event) => setCreateForm((prev) => ({ ...prev, name: event.target.value }))}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="createUsername">Usuario</Label>
              <Input
                id="createUsername"
                autoCapitalize="none"
                autoCorrect="off"
                value={createForm.username}
                onChange={(event) =>
                  setCreateForm((prev) => ({ ...prev, username: sanitizeUsernameHandle(event.target.value) }))
                }
              />
              {createForm.username && restaurant && (
                <p className="text-xs text-neutral-500">
                  Va a iniciar sesión como <span className="font-mono">{createForm.username}@{restaurant.slug}.com</span>
                </p>
              )}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="createEmail">Email</Label>
              <Input
                id="createEmail"
                type="email"
                value={createForm.email}
                onChange={(event) => setCreateForm((prev) => ({ ...prev, email: event.target.value }))}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="createPassword">Contraseña</Label>
              <Input
                id="createPassword"
                type="password"
                value={createForm.password}
                onChange={(event) => setCreateForm((prev) => ({ ...prev, password: event.target.value }))}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="createRole">Rol</Label>
              <select
                id="createRole"
                value={createForm.role}
                onChange={(event) => setCreateForm((prev) => ({ ...prev, role: event.target.value as UserRole }))}
                className="h-10 rounded-md border border-neutral-300 bg-white px-3 text-sm"
              >
                {ASSIGNABLE_USER_ROLES.map((role) => (
                  <option key={role} value={role}>
                    {USER_ROLE_LABELS[role]}
                  </option>
                ))}
              </select>
            </div>
          </div>
          {createUser.isError && (
            <p className="border-t border-neutral-200 pt-2 text-xs text-red-600">
              {extractErrorMessage(createUser.error, "No se pudo crear el usuario.")}
            </p>
          )}
          <div className="flex gap-2">
            <Button
              size="sm"
              disabled={
                !createForm.name.trim() ||
                !createForm.username.trim() ||
                !createForm.email.trim() ||
                !createForm.password.trim() ||
                createUser.isPending
              }
              onClick={() => createUser.mutate()}
            >
              Crear
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setIsCreating(false);
                setCreateForm(emptyCreateForm());
                createUser.reset();
              }}
            >
              Cancelar
            </Button>
          </div>
        </div>
      )}

      <DataTable
        columns={columns}
        data={users ?? []}
        isLoading={isLoading}
        onRowClick={panel.open}
        emptyMessage="No hay usuarios todavía."
        className="flex-1"
      />

      <SidePanel open={panel.isOpen} onClose={panel.close} title={panel.selected?.name ?? panel.selected?.username}>
        {panel.selected && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="editName">Nombre</Label>
                <Input id="editName" value={editName} onChange={(event) => setEditName(event.target.value)} />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="editEmail">Email</Label>
                <Input
                  id="editEmail"
                  type="email"
                  value={editEmail}
                  onChange={(event) => setEditEmail(event.target.value)}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="editRole">Rol</Label>
                <select
                  id="editRole"
                  value={editRole}
                  onChange={(event) => setEditRole(event.target.value as UserRole)}
                  className="h-10 rounded-md border border-neutral-300 bg-white px-3 text-sm"
                >
                  {ASSIGNABLE_USER_ROLES.map((role) => (
                    <option key={role} value={role}>
                      {USER_ROLE_LABELS[role]}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="editPassword">Nueva contraseña (opcional)</Label>
                <Input
                  id="editPassword"
                  type="password"
                  placeholder="Dejar en blanco para no cambiar"
                  value={editPassword}
                  onChange={(event) => setEditPassword(event.target.value)}
                />
              </div>
              {updateUser.isError && (
                <p className="text-xs text-red-600">
                  {extractErrorMessage(updateUser.error, "No se pudo guardar el usuario.")}
                </p>
              )}
              <Button
                size="sm"
                className="self-start"
                disabled={!editEmail.trim() || updateUser.isPending}
                onClick={() => updateUser.mutate()}
              >
                Guardar
              </Button>
            </div>

            <div className="flex flex-col gap-2 border-t border-neutral-200 pt-4">
              {panel.selected.isActive ? (
                confirmingDeactivate ? (
                  <div className="flex flex-col gap-2">
                    <p className="text-xs text-neutral-600">
                      ¿Desactivar a este usuario? No va a poder iniciar sesión hasta que lo reactives.
                    </p>
                    {deactivateUser.isError && (
                      <p className="text-xs text-red-600">
                        {extractErrorMessage(deactivateUser.error, "No se pudo desactivar el usuario.")}
                      </p>
                    )}
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        variant="ghost"
                        className="flex-1"
                        onClick={() => {
                          setConfirmingDeactivate(false);
                          deactivateUser.reset();
                        }}
                      >
                        No
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        className="flex-1"
                        disabled={deactivateUser.isPending}
                        onClick={() => deactivateUser.mutate()}
                      >
                        Sí, desactivar
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button size="sm" variant="outline" onClick={() => setConfirmingDeactivate(true)}>
                    Desactivar
                  </Button>
                )
              ) : (
                <>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={reactivateUser.isPending}
                    onClick={() => reactivateUser.mutate()}
                  >
                    Reactivar
                  </Button>
                  {confirmingDelete ? (
                    <div className="flex flex-col gap-2">
                      <p className="text-xs text-neutral-600">¿Eliminar este usuario? Esta acción no se puede deshacer.</p>
                      {removeUser.isError && (
                        <p className="text-xs text-red-600">
                          {extractErrorMessage(removeUser.error, "No se pudo eliminar el usuario.")}
                        </p>
                      )}
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="flex-1"
                          onClick={() => {
                            setConfirmingDelete(false);
                            removeUser.reset();
                          }}
                        >
                          No
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          className="flex-1"
                          disabled={removeUser.isPending}
                          onClick={() => removeUser.mutate()}
                        >
                          Sí, eliminar
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <Button size="sm" variant="destructive" onClick={() => setConfirmingDelete(true)}>
                      Eliminar
                    </Button>
                  )}
                </>
              )}
            </div>
          </div>
        )}
      </SidePanel>
    </div>
  );
}
