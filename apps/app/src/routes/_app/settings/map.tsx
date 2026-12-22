import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isAxiosError } from "axios";
import { Module, TableShape, TableStatus, UserRole, type MoveTablesPayload } from "@mangiar/shared";
import { useMutation, useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Grid3x3, Pencil, Plus, Save, Trash2 } from "lucide-react";
import { ModuleGuard } from "@/components/guards/ModuleGuard";
import { RoleGuard } from "@/components/guards/RoleGuard";
import {
  FloorPlanCanvas,
  STATUS_STYLES,
  type FloorPlanCanvasHandle,
  type FloorPlanTable,
} from "@/components/salon/FloorPlanCanvas";
import {
  DEFAULT_TABLE_SIZE_PX,
  alignAllToGrid,
  findFreePosition,
  type LayoutRect,
} from "@/components/salon/floorPlanLayout";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SidePanel, useSidePanel } from "@/components/ui/side-panel";
import { useToast } from "@/components/ui/toast";
import { apiClient, type ApiEnvelope } from "@/lib/api-client";
import { cn } from "@/lib/utils";

function extractErrorMessage(error: unknown, fallback: string): string {
  if (isAxiosError<{ error?: string }>(error)) {
    return error.response?.data?.error ?? fallback;
  }
  return fallback;
}

interface SectorItem {
  id: string;
  name: string;
  color: string | null;
}

type TablePosition = MoveTablesPayload["positions"][number];

/**
 * Los movimientos de mesas no se guardan uno por uno: se acumulan y se mandan por lote a
 * `PATCH /tables/positions`. Se guarda AUTOSAVE_DEBOUNCE_MS después del último movimiento, pero
 * nunca más tarde que AUTOSAVE_MAX_WAIT_MS desde el primer cambio sin guardar (por si el usuario
 * reacomoda mesas sin pausa). El botón "Guardar cambios" (o Ctrl+S) fuerza el guardado ya.
 */
const AUTOSAVE_DEBOUNCE_MS = 5_000;
const AUTOSAVE_MAX_WAIT_MS = 30_000;

/** Preferencia "Ajustar a grilla" del editor — es de la PC/navegador, no del restaurante. */
const SNAP_STORAGE_KEY = "mangiar.floorPlan.snapToGrid";

function readSnapPreference(): boolean {
  try {
    return window.localStorage.getItem(SNAP_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeSnapPreference(enabled: boolean): void {
  try {
    window.localStorage.setItem(SNAP_STORAGE_KEY, enabled ? "1" : "0");
  } catch {
    // Sin localStorage (modo privado, etc.) la preferencia simplemente no se recuerda.
  }
}

function postPositions(positions: TablePosition[]) {
  const payload: MoveTablesPayload = { positions };
  return apiClient.patch("/tables/positions", payload);
}

function toLayoutRect(table: FloorPlanTable): LayoutRect {
  return { id: table.id, x: table.posX, y: table.posY, width: table.width, height: table.height };
}

/** Aplica posiciones ya guardadas a todas las listas de mesas cacheadas (sector actual y "all"). */
function patchTablePositions(queryClient: QueryClient, positions: TablePosition[]): void {
  const byId = new Map(positions.map((position) => [position.id, position]));
  queryClient.setQueriesData<FloorPlanTable[]>({ queryKey: ["tables"] }, (prev) =>
    prev?.map((table) => {
      const saved = byId.get(table.id);
      return saved ? { ...table, posX: saved.posX, posY: saved.posY } : table;
    }),
  );
}

const SHAPE_LABELS: Record<TableShape, string> = {
  [TableShape.SQUARE]: "Cuadrada",
  [TableShape.RECTANGLE]: "Rectangular",
  [TableShape.CIRCLE]: "Redonda",
  [TableShape.WIDE]: "Ancha",
};

const TABLE_STATUS_LABELS: Record<TableStatus, string> = {
  [TableStatus.EMPTY]: "Libre",
  [TableStatus.OCCUPIED]: "Ocupada",
  [TableStatus.RESERVED]: "Reservada",
  [TableStatus.CLEANING]: "Limpieza",
  [TableStatus.PAYING]: "Pagando",
};

export const Route = createFileRoute("/_app/settings/map")({
  component: () => (
    <ModuleGuard module={Module.SALON}>
      <RoleGuard roles={[UserRole.ADMIN, UserRole.MANAGER]}>
        <MapSettingsPage />
      </RoleGuard>
    </ModuleGuard>
  ),
});

function MapSettingsPage() {
  const queryClient = useQueryClient();
  const toast = useToast();
  const tablePanel = useSidePanel<FloorPlanTable>();

  const [selectedSectorId, setSelectedSectorId] = useState<string | null>(null);
  const [sectorFormMode, setSectorFormMode] = useState<"none" | "create" | "edit">("none");
  const [sectorName, setSectorName] = useState("");
  const [sectorColor, setSectorColor] = useState("#3b82f6");
  const [confirmingDeleteSector, setConfirmingDeleteSector] = useState(false);
  const [confirmingDeleteTable, setConfirmingDeleteTable] = useState(false);

  const [tableForm, setTableForm] = useState({ number: "", capacity: 2, shape: TableShape.SQUARE as TableShape });
  const [prevSelectedTable, setPrevSelectedTable] = useState(tablePanel.selected);

  /** Posiciones movidas en el plano que todavía no se guardaron, por id de mesa (de cualquier sector). */
  const [pendingPositions, setPendingPositions] = useState<Record<string, TablePosition>>({});
  // Copia para leer lo último desde timers/listeners/cleanup sin re-suscribirlos en cada movimiento.
  const pendingRef = useRef(pendingPositions);
  const dirtySinceRef = useRef<number | null>(null);
  const canvasRef = useRef<FloorPlanCanvasHandle>(null);
  const [snapEnabled, setSnapEnabled] = useState(readSnapPreference);

  useEffect(() => {
    pendingRef.current = pendingPositions;
  }, [pendingPositions]);

  const { data: sectors } = useQuery({
    queryKey: ["sectors"],
    queryFn: async () => {
      const { data } = await apiClient.get<ApiEnvelope<SectorItem[]>>("/sectors");
      return data.data;
    },
  });

  if (!selectedSectorId && sectors && sectors.length > 0) {
    setSelectedSectorId(sectors[0]!.id);
  }

  const { data: tables } = useQuery({
    queryKey: ["tables", selectedSectorId],
    queryFn: async () => {
      const { data } = await apiClient.get<ApiEnvelope<FloorPlanTable[]>>("/tables", {
        params: { sectorId: selectedSectorId },
      });
      return data.data;
    },
    enabled: !!selectedSectorId,
  });

  // Lo que muestra el plano: lo del server + los movimientos sin guardar encima. Así un refetch
  // (ej. tras editar o crear una mesa) no devuelve a su lugar viejo una mesa movida y no guardada.
  const displayedTables = useMemo(
    () =>
      (tables ?? []).map((table) => {
        const pending = pendingPositions[table.id];
        return pending ? { ...table, posX: pending.posX, posY: pending.posY } : table;
      }),
    [tables, pendingPositions],
  );

  // Todas las mesas del restaurante (todos los sectores), solo para calcular el próximo número libre.
  const { data: allTables } = useQuery({
    queryKey: ["tables", "all"],
    queryFn: async () => {
      const { data } = await apiClient.get<ApiEnvelope<FloorPlanTable[]>>("/tables");
      return data.data;
    },
  });

  if (tablePanel.selected !== prevSelectedTable) {
    setPrevSelectedTable(tablePanel.selected);
    if (tablePanel.selected) {
      setTableForm({
        number: tablePanel.selected.number,
        capacity: tablePanel.selected.capacity,
        shape: tablePanel.selected.shape,
      });
      setConfirmingDeleteTable(false);
    }
  }

  const createSector = useMutation({
    mutationFn: async () => {
      const { data } = await apiClient.post<ApiEnvelope<SectorItem>>("/sectors", { name: sectorName, color: sectorColor });
      return data.data;
    },
    onSuccess: (sector) => {
      void queryClient.invalidateQueries({ queryKey: ["sectors"] });
      setSelectedSectorId(sector.id);
      closeSectorForm();
    },
  });

  const updateSector = useMutation({
    mutationFn: async () => {
      await apiClient.patch(`/sectors/${selectedSectorId}`, { name: sectorName, color: sectorColor });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["sectors"] });
      closeSectorForm();
    },
  });

  const deleteSector = useMutation({
    mutationFn: async () => {
      await apiClient.delete(`/sectors/${selectedSectorId}`);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["sectors"] });
      setSelectedSectorId(null);
      setConfirmingDeleteSector(false);
    },
  });

  const createTable = useMutation({
    mutationFn: async () => {
      const highestNumber = (allTables ?? []).reduce((max, table) => {
        const parsed = Number.parseInt(table.number, 10);
        return Number.isFinite(parsed) ? Math.max(max, parsed) : max;
      }, 0);
      // El plano no tiene límite: la mesa nueva aparece en la zona que se está mirando, no en (0,0).
      // También busca un lugar libre ahí (y centrado en una celda si la grilla está activa), para
      // no crearla encima de otra mesa.
      const origin = canvasRef.current?.getVisibleOrigin() ?? { x: 0, y: 0 };
      const desired: LayoutRect = {
        id: "new",
        x: origin.x + 20,
        y: origin.y + 20,
        width: DEFAULT_TABLE_SIZE_PX,
        height: DEFAULT_TABLE_SIZE_PX,
      };
      const position = findFreePosition(desired, displayedTables.map(toLayoutRect), snapEnabled) ?? {
        x: Math.round(desired.x),
        y: Math.round(desired.y),
      };
      const { data } = await apiClient.post<ApiEnvelope<FloorPlanTable>>("/tables", {
        sectorId: selectedSectorId,
        number: String(highestNumber + 1),
        capacity: 2,
        posX: position.x,
        posY: position.y,
      });
      return data.data;
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["tables", selectedSectorId] });
      void queryClient.invalidateQueries({ queryKey: ["tables", "all"] });
    },
    onError: (error) => {
      toast.show({ message: extractErrorMessage(error, "No se pudo crear la mesa"), variant: "error" });
    },
  });

  const savePositions = useMutation({
    mutationFn: async (batch: TablePosition[]) => {
      await postPositions(batch);
      return batch;
    },
    onSuccess: (batch) => {
      // Primero el cache, después sacar de pendientes: al revés el plano parpadearía a la posición vieja.
      patchTablePositions(queryClient, batch);
      setPendingPositions((prev) => {
        const next = { ...prev };
        for (const saved of batch) {
          const current = next[saved.id];
          // Si la mesa se volvió a mover mientras viajaba la request, ese cambio sigue pendiente.
          if (current && current.posX === saved.posX && current.posY === saved.posY) {
            delete next[saved.id];
          }
        }
        return next;
      });
    },
    onError: (error) => {
      toast.show({ message: extractErrorMessage(error, "No se pudieron guardar las posiciones"), variant: "error" });
    },
  });
  const { mutate: mutateSavePositions, reset: resetSavePositions } = savePositions;

  const flushPositions = useCallback(() => {
    const batch = Object.values(pendingRef.current);
    if (batch.length === 0) return;
    dirtySinceRef.current = null;
    mutateSavePositions(batch);
  }, [mutateSavePositions]);

  const pendingCount = Object.keys(pendingPositions).length;

  // Autoguardado. Se reprograma con cada movimiento (debounce), con un tope desde el primer cambio.
  // Tras un error no reintenta solo (evita un toast cada 5s): espera al próximo movimiento o al botón.
  useEffect(() => {
    if (pendingCount === 0 || savePositions.isPending || savePositions.isError) return;
    const now = Date.now();
    dirtySinceRef.current ??= now;
    const delay = Math.max(0, Math.min(AUTOSAVE_DEBOUNCE_MS, dirtySinceRef.current + AUTOSAVE_MAX_WAIT_MS - now));
    const timer = setTimeout(flushPositions, delay);
    return () => clearTimeout(timer);
  }, [pendingPositions, pendingCount, savePositions.isPending, savePositions.isError, flushPositions]);

  // Ctrl+S / Cmd+S guarda ya.
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (!savePositions.isPending) flushPositions();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [flushPositions, savePositions.isPending]);

  // Salir de la pantalla (navegación SPA) o cerrar/recargar la ventana con cambios sin guardar:
  // se mandan igual, best-effort. No se usa `beforeunload` con confirmación porque en Electron
  // cancelar el unload bloquea el cierre de la ventana sin mostrar ningún diálogo.
  useEffect(() => {
    const sendPending = () => {
      const batch = Object.values(pendingRef.current);
      if (batch.length === 0) return;
      pendingRef.current = {};
      void postPositions(batch).then(() => queryClient.invalidateQueries({ queryKey: ["tables"] }));
    };
    window.addEventListener("pagehide", sendPending);
    return () => {
      window.removeEventListener("pagehide", sendPending);
      sendPending();
    };
  }, [queryClient]);

  function handleTableMoved(id: string, posX: number, posY: number) {
    // Con grilla, un arrastre corto puede volver a caer en el mismo punto: no es un cambio.
    const current = displayedTables.find((table) => table.id === id);
    if (current && current.posX === posX && current.posY === posY) return;
    if (savePositions.isError) resetSavePositions();
    setPendingPositions((prev) => ({ ...prev, [id]: { id, posX, posY } }));
  }

  /**
   * Activar la grilla alinea en el acto todas las mesas del sector visible, cada una centrada en una
   * celda y sin superponerse (quedan como cambios pendientes, se guardan con el autoguardado como
   * cualquier movimiento). Desactivarla no mueve nada: solo vuelve al arrastre libre.
   */
  function toggleSnap() {
    const next = !snapEnabled;
    setSnapEnabled(next);
    writeSnapPreference(next);
    if (!next) return;

    const aligned: Record<string, TablePosition> = {};
    const current = new Map(displayedTables.map((table) => [table.id, table]));
    for (const rect of alignAllToGrid(displayedTables.map(toLayoutRect))) {
      const table = current.get(rect.id);
      if (table && (rect.x !== table.posX || rect.y !== table.posY)) {
        aligned[rect.id] = { id: rect.id, posX: rect.x, posY: rect.y };
      }
    }
    if (Object.keys(aligned).length === 0) return;
    if (savePositions.isError) resetSavePositions();
    setPendingPositions((prev) => ({ ...prev, ...aligned }));
  }

  const updateTable = useMutation({
    mutationFn: async () => {
      if (!tablePanel.selected) return;
      await apiClient.patch(`/tables/${tablePanel.selected.id}`, tableForm);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["tables", selectedSectorId] });
      void queryClient.invalidateQueries({ queryKey: ["tables", "all"] });
      tablePanel.close();
    },
    onError: (error) => {
      toast.show({ message: extractErrorMessage(error, "No se pudo guardar la mesa"), variant: "error" });
    },
  });

  const deleteTable = useMutation({
    mutationFn: async (id: string) => {
      await apiClient.delete(`/tables/${id}`);
    },
    onSuccess: (_, id) => {
      setPendingPositions((prev) => {
        if (!(id in prev)) return prev;
        const next = { ...prev };
        delete next[id];
        return next;
      });
      void queryClient.invalidateQueries({ queryKey: ["tables", selectedSectorId] });
      void queryClient.invalidateQueries({ queryKey: ["tables", "all"] });
      setConfirmingDeleteTable(false);
      tablePanel.close();
    },
    onError: (error) => {
      setConfirmingDeleteTable(false);
      toast.show({ message: extractErrorMessage(error, "No se pudo eliminar la mesa"), variant: "error" });
    },
  });

  function openCreateSectorForm() {
    setSectorName("");
    setSectorColor("#3b82f6");
    setSectorFormMode("create");
  }

  function openEditSectorForm() {
    if (!selectedSector) return;
    setSectorName(selectedSector.name);
    setSectorColor(selectedSector.color ?? "#3b82f6");
    setSectorFormMode("edit");
  }

  function closeSectorForm() {
    setSectorFormMode("none");
    setConfirmingDeleteSector(false);
  }

  const selectedSector = sectors?.find((sector) => sector.id === selectedSectorId);

  return (
    <div className="flex h-full min-h-0 flex-col gap-4">
      <h1 className="text-2xl font-semibold text-neutral-900">Configuración del mapa</h1>

      <div className="flex flex-wrap items-center gap-2">
        {sectors?.map((sector) => (
          <button
            key={sector.id}
            type="button"
            onClick={() => {
              setSelectedSectorId(sector.id);
              closeSectorForm();
            }}
            className={cn(
              "rounded-md border px-3 py-1.5 text-sm font-medium",
              sector.id === selectedSectorId
                ? "border-neutral-900 bg-neutral-900 text-white"
                : "border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-100",
            )}
          >
            {sector.name}
          </button>
        ))}

        {selectedSector && sectorFormMode === "none" && (
          <>
            <Button size="sm" variant="ghost" onClick={openEditSectorForm}>
              <Pencil className="h-4 w-4" />
            </Button>
            {confirmingDeleteSector ? (
              <div className="flex items-center gap-1 text-sm">
                <span className="text-neutral-600">¿Eliminar sector?</span>
                <Button size="sm" variant="destructive" onClick={() => deleteSector.mutate()}>
                  Sí
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirmingDeleteSector(false)}>
                  No
                </Button>
              </div>
            ) : (
              <Button size="sm" variant="ghost" onClick={() => setConfirmingDeleteSector(true)}>
                <Trash2 className="h-4 w-4" />
              </Button>
            )}
          </>
        )}

        {sectorFormMode === "none" && (
          <Button size="sm" variant="outline" onClick={openCreateSectorForm}>
            <Plus className="h-4 w-4" /> Sector
          </Button>
        )}
      </div>

      {sectorFormMode !== "none" && (
        <div className="flex items-end gap-2 rounded-lg border border-neutral-200 bg-white p-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sectorName">Nombre</Label>
            <Input
              id="sectorName"
              autoFocus
              value={sectorName}
              onChange={(event) => setSectorName(event.target.value)}
              className="h-9 w-48"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="sectorColor">Color</Label>
            <input
              id="sectorColor"
              type="color"
              value={sectorColor}
              onChange={(event) => setSectorColor(event.target.value)}
              className="h-9 w-14 rounded-md border border-neutral-300"
            />
          </div>
          <Button
            size="sm"
            disabled={!sectorName.trim() || createSector.isPending || updateSector.isPending}
            onClick={() => (sectorFormMode === "create" ? createSector.mutate() : updateSector.mutate())}
          >
            {sectorFormMode === "create" ? "Crear" : "Guardar"}
          </Button>
          <Button size="sm" variant="ghost" onClick={closeSectorForm}>
            Cancelar
          </Button>
        </div>
      )}

      {selectedSector && (
        <>
          <div className="flex flex-wrap items-center gap-3">
            <Button size="sm" onClick={() => createTable.mutate()} disabled={createTable.isPending}>
              <Plus className="h-4 w-4" /> Mesa
            </Button>
            <Button
              size="sm"
              variant="outline"
              // Mismo "activo" que los botones de sector (oscuro), para que se lea como toggle y no como acción.
              className={cn(snapEnabled && "border-neutral-900 bg-neutral-900 text-white hover:bg-neutral-800")}
              onClick={toggleSnap}
              aria-pressed={snapEnabled}
              title={
                snapEnabled
                  ? "Desactivar: las mesas se mueven libremente"
                  : "Activar: alinea todas las mesas a la grilla y las mantiene alineadas al arrastrar"
              }
            >
              <Grid3x3 className="h-4 w-4" /> Ajustar a grilla
            </Button>
            <div className="ml-auto flex items-center gap-3">
              <SaveStatus
                pendingCount={pendingCount}
                isSaving={savePositions.isPending}
                isError={savePositions.isError}
                lastSavedAt={savePositions.isSuccess ? savePositions.submittedAt : null}
              />
              <Button
                size="sm"
                variant="outline"
                onClick={flushPositions}
                disabled={pendingCount === 0 || savePositions.isPending}
                title="Guardar cambios (Ctrl+S)"
              >
                <Save className="h-4 w-4" /> Guardar cambios
              </Button>
            </div>
          </div>
          {/* min-h-0: el plano ocupa el alto que queda y scrollea por dentro; la página no. */}
          <div className="flex min-h-0 flex-1 flex-col">
            <FloorPlanCanvas
              ref={canvasRef}
              tables={displayedTables}
              editable
              showStatus={false}
              onTableClick={tablePanel.open}
              onTableMoved={handleTableMoved}
              snapToGrid={snapEnabled}
            />
          </div>
        </>
      )}

      {sectors && sectors.length === 0 && sectorFormMode === "none" && (
        <p className="text-sm text-neutral-500">Creá un sector para empezar a agregar mesas.</p>
      )}

      <SidePanel
        open={tablePanel.isOpen}
        onClose={tablePanel.close}
        title={tablePanel.selected ? `Mesa ${tablePanel.selected.number}` : ""}
      >
        {tablePanel.selected && (
          <div className="flex flex-col gap-4">
            <div>
              <p className="text-xs font-medium uppercase text-neutral-500">Estado</p>
              <span
                className={cn(
                  "mt-1 inline-block rounded-full border px-2 py-0.5 text-xs font-medium",
                  STATUS_STYLES[tablePanel.selected.status],
                )}
              >
                {TABLE_STATUS_LABELS[tablePanel.selected.status]}
              </span>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="tableNumber">Número</Label>
              <Input
                id="tableNumber"
                value={tableForm.number}
                onChange={(event) => setTableForm((prev) => ({ ...prev, number: event.target.value }))}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="tableCapacity">Capacidad</Label>
              <Input
                id="tableCapacity"
                type="number"
                min={1}
                value={tableForm.capacity}
                onChange={(event) => setTableForm((prev) => ({ ...prev, capacity: Number(event.target.value) }))}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="tableShape">Forma</Label>
              <select
                id="tableShape"
                className="h-10 rounded-md border border-neutral-300 bg-white px-3 text-sm"
                value={tableForm.shape}
                onChange={(event) => setTableForm((prev) => ({ ...prev, shape: event.target.value as TableShape }))}
              >
                {Object.values(TableShape).map((shape) => (
                  <option key={shape} value={shape}>
                    {SHAPE_LABELS[shape]}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-2">
              <Button size="sm" onClick={() => updateTable.mutate()} disabled={updateTable.isPending}>
                Guardar
              </Button>
              {confirmingDeleteTable ? (
                <div className="flex items-center gap-1 text-sm">
                  <span className="text-neutral-600">¿Eliminar mesa?</span>
                  <Button
                    size="sm"
                    variant="destructive"
                    onClick={() => deleteTable.mutate(tablePanel.selected!.id)}
                    disabled={deleteTable.isPending}
                  >
                    Sí
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setConfirmingDeleteTable(false)}>
                    No
                  </Button>
                </div>
              ) : (
                <Button size="sm" variant="destructive" onClick={() => setConfirmingDeleteTable(true)}>
                  Eliminar
                </Button>
              )}
            </div>
          </div>
        )}
      </SidePanel>
    </div>
  );
}

function SaveStatus({
  pendingCount,
  isSaving,
  isError,
  lastSavedAt,
}: {
  pendingCount: number;
  isSaving: boolean;
  isError: boolean;
  /** `submittedAt` del último guardado exitoso; null si todavía no se guardó nada en esta visita. */
  lastSavedAt: number | null;
}) {
  if (isSaving) return <span className="text-sm text-neutral-500">Guardando…</span>;
  if (isError && pendingCount > 0) {
    return <span className="text-sm font-medium text-red-600">No se pudo guardar</span>;
  }
  if (pendingCount > 0) return <span className="text-sm text-amber-700">Hay cambios sin guardar</span>;
  // Confirmación transitoria: aparece al terminar un guardado y se desvanece sola por CSS
  // (`animate-fade-out-delayed`), sin timer ni estado → cero re-renders para ocultarla. La `key`
  // cambia con cada guardado para remontar el span y reiniciar la animación.
  if (lastSavedAt === null) return null;
  return (
    <span key={lastSavedAt} className="animate-fade-out-delayed text-sm text-neutral-400" role="status">
      Cambios guardados
    </span>
  );
}
