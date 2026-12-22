import { useMemo, useState } from "react";
import { Module, UnitType, VolumeUnit, WeightUnit } from "@mangiar/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import { isAxiosError } from "axios";
import { Plus, Search } from "lucide-react";
import { ModuleGuard } from "@/components/guards/ModuleGuard";
import { StockSection } from "@/components/inventory/StockSection";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SidePanel, useSidePanel } from "@/components/ui/side-panel";
import { useToast } from "@/components/ui/toast";
import { useModules } from "@/hooks/useModules";
import { apiClient, type ApiEnvelope } from "@/lib/api-client";
import { formatPrice } from "@/lib/currency";
import {
  VOLUME_UNIT_LABELS,
  WEIGHT_UNIT_LABELS,
  formatQuantity,
  stockLevel,
  unitAbbr,
  unitLabel,
} from "@/lib/units";
import { cn } from "@/lib/utils";

interface IngredientItem {
  id: string;
  name: string;
  unitType: UnitType;
  weightUnit: WeightUnit | null;
  volumeUnit: VolumeUnit | null;
  costPerUnit: string | null;
  stock: string;
  minStock: string | null;
}

interface IngredientFormState {
  name: string;
  unitType: UnitType;
  weightUnit: WeightUnit | "";
  volumeUnit: VolumeUnit | "";
  costPerUnit: string;
  minStock: string;
}

function emptyForm(): IngredientFormState {
  return { name: "", unitType: UnitType.UNIT, weightUnit: "", volumeUnit: "", costPerUnit: "", minStock: "" };
}

function formFromIngredient(ingredient: IngredientItem): IngredientFormState {
  return {
    name: ingredient.name,
    unitType: ingredient.unitType,
    weightUnit: ingredient.weightUnit ?? "",
    volumeUnit: ingredient.volumeUnit ?? "",
    costPerUnit: ingredient.costPerUnit ?? "",
    minStock: ingredient.minStock ?? "",
  };
}

function toPayload(state: IngredientFormState) {
  return {
    name: state.name.trim(),
    unitType: state.unitType,
    weightUnit: state.unitType === UnitType.WEIGHT && state.weightUnit ? state.weightUnit : undefined,
    volumeUnit: state.unitType === UnitType.VOLUME && state.volumeUnit ? state.volumeUnit : undefined,
    costPerUnit: state.costPerUnit ? Number(state.costPerUnit) : undefined,
    minStock: state.minStock ? Number(state.minStock) : undefined,
  };
}

function isFormValid(state: IngredientFormState): boolean {
  if (!state.name.trim()) return false;
  if (state.unitType === UnitType.WEIGHT && !state.weightUnit) return false;
  if (state.unitType === UnitType.VOLUME && !state.volumeUnit) return false;
  return true;
}

function extractErrorMessage(error: unknown, fallback: string): string {
  if (isAxiosError<{ error?: string }>(error)) {
    return error.response?.data?.error ?? fallback;
  }
  return fallback;
}

function normalize(value: string): string {
  return value.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

export const Route = createFileRoute("/_app/inventory/ingredients/")({
  // El layout `/inventory` ya exige ADMIN/MANAGER; acá solo falta el módulo del catálogo.
  component: () => (
    <ModuleGuard module={Module.INGREDIENTS}>
      <IngredientsPage />
    </ModuleGuard>
  ),
});

type PanelMode = "info" | "edit" | "stock";

function IngredientsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const { hasModule } = useModules();
  const inventoryActive = hasModule(Module.INVENTORY);
  // Id + derive (como Productos): tras guardar o ajustar stock, el panel ve el dato fresco solo.
  const panel = useSidePanel<string>();

  const [isCreating, setIsCreating] = useState(false);
  const [panelMode, setPanelMode] = useState<PanelMode>("info");
  const [form, setForm] = useState<IngredientFormState>(emptyForm());
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [search, setSearch] = useState("");

  const { data: ingredients, isLoading } = useQuery({
    queryKey: ["ingredients"],
    queryFn: async () => {
      const { data } = await apiClient.get<ApiEnvelope<IngredientItem[]>>("/ingredients");
      return data.data;
    },
  });

  const selected = ingredients?.find((ingredient) => ingredient.id === panel.selected) ?? null;

  const filtered = useMemo(() => {
    const term = normalize(search.trim());
    return (ingredients ?? []).filter((ingredient) => !term || normalize(ingredient.name).includes(term));
  }, [ingredients, search]);

  const createIngredient = useMutation({
    mutationFn: async () => {
      await apiClient.post("/ingredients", toPayload(form));
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["ingredients"] });
      closePanel();
      toast.show({ message: "Ingrediente creado.", variant: "success" });
    },
  });

  const updateIngredient = useMutation({
    mutationFn: async () => {
      if (!panel.selected) return;
      await apiClient.patch(`/ingredients/${panel.selected}`, toPayload(form));
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["ingredients"] });
      setPanelMode("info");
      toast.show({ message: "Ingrediente actualizado.", variant: "success" });
    },
  });

  const deleteIngredient = useMutation({
    mutationFn: async () => {
      if (!panel.selected) return;
      await apiClient.delete(`/ingredients/${panel.selected}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["ingredients"] });
      closePanel();
      toast.show({ message: "Ingrediente eliminado correctamente.", variant: "success" });
    },
  });

  function resetTransient() {
    setPanelMode("info");
    setConfirmingDelete(false);
    deleteIngredient.reset();
    createIngredient.reset();
    updateIngredient.reset();
  }

  function closePanel() {
    panel.close();
    setIsCreating(false);
    resetTransient();
  }

  function openCreate() {
    panel.close();
    resetTransient();
    setForm(emptyForm());
    setIsCreating(true);
  }

  function openExisting(row: IngredientItem) {
    setIsCreating(false);
    resetTransient();
    panel.open(row.id);
  }

  function openEdit() {
    if (!selected) return;
    setForm(formFromIngredient(selected));
    setPanelMode("edit");
  }

  const columns = useMemo<ColumnDef<IngredientItem>[]>(() => {
    const base: ColumnDef<IngredientItem>[] = [
      {
        id: "name",
        header: "Nombre",
        cell: ({ row }) => (
          <span className="flex items-center gap-1.5">
            <span className="font-medium">{row.original.name}</span>
            {stockLevel(row.original.stock, row.original.minStock) === "low" && (
              <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-amber-700">
                Stock bajo
              </span>
            )}
          </span>
        ),
      },
      {
        id: "stock",
        header: "Stock",
        cell: ({ row }) => {
          const level = stockLevel(row.original.stock, row.original.minStock);
          return (
            <span
              className={cn(
                "font-medium",
                level === "out" ? "text-red-600" : level === "low" ? "text-amber-700" : "text-neutral-900",
              )}
            >
              {formatQuantity(row.original.stock)} {unitAbbr(row.original)}
            </span>
          );
        },
      },
      {
        id: "minStock",
        header: "Stock mínimo",
        cell: ({ row }) =>
          row.original.minStock ? `${formatQuantity(row.original.minStock)} ${unitAbbr(row.original)}` : "—",
      },
      {
        id: "cost",
        header: "Costo/u.",
        cell: ({ row }) => (row.original.costPerUnit ? formatPrice(row.original.costPerUnit) : "—"),
      },
    ];
    return base;
  }, []);

  const panelOpen = panel.isOpen || isCreating;

  return (
    <div className="flex h-full flex-col gap-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-neutral-900">Ingredientes</h1>
        <Button size="sm" onClick={openCreate}>
          <Plus className="h-4 w-4" /> Ingrediente
        </Button>
      </div>

      <div className="relative w-full max-w-xs">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
        <Input
          placeholder="Buscar ingrediente"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="pl-9"
          aria-label="Buscar ingrediente"
        />
      </div>

      <DataTable
        columns={columns}
        data={filtered}
        isLoading={isLoading}
        onRowClick={openExisting}
        emptyMessage={
          ingredients && ingredients.length > 0 ? "Ningún ingrediente coincide con la búsqueda." : "No hay ingredientes cargados."
        }
        className="flex-1"
      />

      <SidePanel
        open={panelOpen}
        onClose={closePanel}
        title={isCreating ? "Nuevo ingrediente" : selected?.name}
        bodyClassName="flex min-h-0 flex-1 flex-col"
      >
        {isCreating ? (
          <div className="flex h-full min-h-0 flex-col">
            <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
              <IngredientForm form={form} setForm={setForm} />
              {createIngredient.isError && (
                <p className="mt-3 text-sm text-red-600">
                  {extractErrorMessage(createIngredient.error, "No se pudo crear el ingrediente.")}
                </p>
              )}
            </div>
            <div className="flex shrink-0 gap-2 border-t border-neutral-200 px-6 py-3">
              <Button size="sm" variant="ghost" className="flex-1" onClick={closePanel}>
                Cancelar
              </Button>
              <Button
                size="sm"
                className="flex-1"
                onClick={() => createIngredient.mutate()}
                disabled={!isFormValid(form) || createIngredient.isPending}
              >
                Crear ingrediente
              </Button>
            </div>
          </div>
        ) : (
          selected && (
            <div className="flex h-full min-h-0 flex-col">
              <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
                {panelMode === "info" && <IngredientInfoView ingredient={selected} />}
                {panelMode === "edit" && (
                  <>
                    <IngredientForm form={form} setForm={setForm} />
                    {updateIngredient.isError && (
                      <p className="mt-3 text-sm text-red-600">
                        {extractErrorMessage(updateIngredient.error, "No se pudo guardar el ingrediente.")}
                      </p>
                    )}
                  </>
                )}
                {panelMode === "stock" && inventoryActive && (
                  <StockSection ingredientId={selected.id} currentStock={selected.stock} invalidateKey={["ingredients"]} />
                )}
              </div>

              <div className="flex shrink-0 gap-2 border-t border-neutral-200 px-6 py-3">
                {panelMode === "info" &&
                  (confirmingDelete ? (
                    <div className="flex w-full flex-col gap-2">
                      <p className="text-xs text-neutral-600">¿Eliminar este ingrediente? Esta acción no se puede deshacer.</p>
                      {deleteIngredient.isError && (
                        <p className="text-xs text-red-600">
                          {extractErrorMessage(deleteIngredient.error, "No se pudo eliminar el ingrediente.")}
                        </p>
                      )}
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="ghost"
                          className="flex-1"
                          onClick={() => {
                            setConfirmingDelete(false);
                            deleteIngredient.reset();
                          }}
                        >
                          No
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          className="flex-1"
                          disabled={deleteIngredient.isPending}
                          onClick={() => deleteIngredient.mutate()}
                        >
                          Sí, eliminar
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <Button size="sm" className="flex-1" onClick={openEdit}>
                        Editar
                      </Button>
                      {inventoryActive && (
                        <Button size="sm" variant="outline" className="flex-1" onClick={() => setPanelMode("stock")}>
                          Ajustar stock
                        </Button>
                      )}
                      <Button size="sm" variant="destructive" onClick={() => setConfirmingDelete(true)}>
                        Eliminar
                      </Button>
                    </>
                  ))}
                {panelMode === "edit" && (
                  <>
                    <Button size="sm" variant="ghost" className="flex-1" onClick={() => setPanelMode("info")}>
                      Cancelar
                    </Button>
                    <Button
                      size="sm"
                      className="flex-1"
                      onClick={() => updateIngredient.mutate()}
                      disabled={!isFormValid(form) || updateIngredient.isPending}
                    >
                      Guardar cambios
                    </Button>
                  </>
                )}
                {panelMode === "stock" && (
                  <Button size="sm" variant="ghost" className="flex-1" onClick={() => setPanelMode("info")}>
                    Volver al detalle
                  </Button>
                )}
              </div>
            </div>
          )
        )}
      </SidePanel>
    </div>
  );
}

function IngredientInfoView({ ingredient }: { ingredient: IngredientItem }) {
  const level = stockLevel(ingredient.stock, ingredient.minStock);
  return (
    <dl className="flex flex-col gap-4 text-sm">
      <div>
        <dt className="text-xs font-medium uppercase text-neutral-500">Stock actual</dt>
        <dd
          className={cn(
            "text-lg font-semibold",
            level === "out" ? "text-red-600" : level === "low" ? "text-amber-700" : "text-neutral-900",
          )}
        >
          {formatQuantity(ingredient.stock)} {unitLabel(ingredient)}
          {level === "out" && <span className="ml-2 text-xs font-medium text-red-600">Sin stock</span>}
          {level === "low" && <span className="ml-2 text-xs font-medium text-amber-700">Stock bajo</span>}
        </dd>
      </div>
      <div>
        <dt className="text-xs font-medium uppercase text-neutral-500">Unidad</dt>
        <dd className="text-neutral-900">{unitLabel(ingredient)}</dd>
      </div>
      <div>
        <dt className="text-xs font-medium uppercase text-neutral-500">Stock mínimo (alerta)</dt>
        <dd className="text-neutral-900">
          {ingredient.minStock ? `${formatQuantity(ingredient.minStock)} ${unitAbbr(ingredient)}` : "Sin alerta configurada"}
        </dd>
      </div>
      <div>
        <dt className="text-xs font-medium uppercase text-neutral-500">Costo por unidad</dt>
        <dd className="text-neutral-900">{ingredient.costPerUnit ? formatPrice(ingredient.costPerUnit) : "—"}</dd>
      </div>
    </dl>
  );
}

function IngredientForm({
  form,
  setForm,
}: {
  form: IngredientFormState;
  setForm: React.Dispatch<React.SetStateAction<IngredientFormState>>;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-1.5">
        <Label htmlFor="ingName">Nombre</Label>
        <Input id="ingName" value={form.name} onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))} />
      </div>

      <div className="flex flex-col gap-1.5">
        <Label htmlFor="ingUnitType">Unidad</Label>
        <select
          id="ingUnitType"
          className="h-10 rounded-md border border-neutral-300 bg-white px-3 text-sm"
          value={form.unitType}
          onChange={(event) => setForm((prev) => ({ ...prev, unitType: event.target.value as UnitType }))}
        >
          <option value={UnitType.UNIT}>Unidad</option>
          <option value={UnitType.WEIGHT}>Peso</option>
          <option value={UnitType.VOLUME}>Volumen</option>
        </select>
      </div>

      {form.unitType === UnitType.WEIGHT && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="ingWeightUnit">Unidad de peso</Label>
          <select
            id="ingWeightUnit"
            className="h-10 rounded-md border border-neutral-300 bg-white px-3 text-sm"
            value={form.weightUnit}
            onChange={(event) => setForm((prev) => ({ ...prev, weightUnit: event.target.value as WeightUnit }))}
          >
            <option value="">Elegí una unidad</option>
            {Object.values(WeightUnit).map((unit) => (
              <option key={unit} value={unit}>
                {WEIGHT_UNIT_LABELS[unit]}
              </option>
            ))}
          </select>
        </div>
      )}

      {form.unitType === UnitType.VOLUME && (
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="ingVolumeUnit">Unidad de volumen</Label>
          <select
            id="ingVolumeUnit"
            className="h-10 rounded-md border border-neutral-300 bg-white px-3 text-sm"
            value={form.volumeUnit}
            onChange={(event) => setForm((prev) => ({ ...prev, volumeUnit: event.target.value as VolumeUnit }))}
          >
            <option value="">Elegí una unidad</option>
            {Object.values(VolumeUnit).map((unit) => (
              <option key={unit} value={unit}>
                {VOLUME_UNIT_LABELS[unit]}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="flex gap-2">
        <div className="flex flex-1 flex-col gap-1.5">
          <Label htmlFor="ingCost">Costo por unidad</Label>
          <Input
            id="ingCost"
            type="number"
            min={0}
            value={form.costPerUnit}
            onChange={(event) => setForm((prev) => ({ ...prev, costPerUnit: event.target.value }))}
          />
        </div>
        <div className="flex flex-1 flex-col gap-1.5">
          <Label htmlFor="ingMinStock">Stock mínimo (alerta)</Label>
          <Input
            id="ingMinStock"
            type="number"
            min={0}
            value={form.minStock}
            onChange={(event) => setForm((prev) => ({ ...prev, minStock: event.target.value }))}
          />
        </div>
      </div>
    </div>
  );
}
