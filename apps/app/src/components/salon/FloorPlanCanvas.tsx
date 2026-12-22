import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type Ref,
} from "react";
import { TableShape, TableStatus } from "@mangiar/shared";
import { cn } from "@/lib/utils";
import {
  FLOOR_PLAN_CELL_PX,
  FLOOR_PLAN_DOT_PX,
  findFreePosition,
  hasCollision,
  snapToCell,
  type LayoutRect,
} from "./floorPlanLayout";

export interface FloorPlanTable {
  id: string;
  number: string;
  capacity: number;
  shape: TableShape;
  status: TableStatus;
  posX: number;
  posY: number;
  width: number;
  height: number;
  rotation: number;
  activeOrderCount: number;
}

/** API imperativa del canvas (vía `ref`), para que el editor sepa qué parte del plano está a la vista. */
export interface FloorPlanCanvasHandle {
  /** Esquina superior izquierda visible, en coordenadas del plano (= scroll actual). */
  getVisibleOrigin: () => { x: number; y: number };
}

interface FloorPlanCanvasProps {
  tables: FloorPlanTable[];
  onTableClick: (table: FloorPlanTable) => void;
  onTableMoved?: (tableId: string, posX: number, posY: number) => void;
  editable?: boolean;
  /** Si es false, las mesas se ven neutras (sin color por estado ni cantidad de pedidos). Default true. */
  showStatus?: boolean;
  /** Mesa con el panel abierto actualmente — se destaca con un anillo para distinguirla rápido. */
  selectedTableId?: string | null;
  /** Solo editor: al arrastrar, la mesa salta de celda en celda (centrada) en vez de moverse libre. */
  snapToGrid?: boolean;
  className?: string;
  ref?: Ref<FloorPlanCanvasHandle>;
}

export const STATUS_STYLES: Record<TableStatus, string> = {
  [TableStatus.EMPTY]: "border-emerald-400 bg-green-300 text-emerald-900",
  [TableStatus.OCCUPIED]: "border-red-400 bg-red-300 text-red-900",
  [TableStatus.RESERVED]: "border-amber-400 bg-amber-100 text-amber-900",
  [TableStatus.CLEANING]: "border-sky-400 bg-sky-100 text-sky-900",
  [TableStatus.PAYING]: "border-violet-400 bg-violet-100 text-violet-900",
};

/** Mismo tono que STATUS_STYLES pero como ring, para destacar la mesa seleccionada sin taparle el color de estado. */
const STATUS_RING_STYLES: Record<TableStatus, string> = {
  [TableStatus.EMPTY]: "ring-emerald-500",
  [TableStatus.OCCUPIED]: "ring-red-500",
  [TableStatus.RESERVED]: "ring-amber-500",
  [TableStatus.CLEANING]: "ring-sky-500",
  [TableStatus.PAYING]: "ring-violet-500",
};

const NEUTRAL_TABLE_STYLE =
  "border-neutral-300 bg-neutral-100 text-neutral-600";

const DRAG_THRESHOLD_PX = 4;
/**
 * Espacio libre que se deja a la derecha/abajo de la mesa más lejana. En el editor es grande para
 * que siempre haya lugar adonde arrastrar: al acercar una mesa al borde el plano crece solo, así que
 * en la práctica es infinito. En la vista operativa alcanza con un margen chico.
 */
const EDITABLE_PADDING_PX = 400;
const VIEW_PADDING_PX = 40;
/** Distancia al borde visible a partir de la cual el arrastre hace auto-scroll. */
const AUTO_SCROLL_EDGE_PX = 48;
const AUTO_SCROLL_MAX_STEP_PX = 18;

interface DragState {
  id: string;
  width: number;
  height: number;
  startClientX: number;
  startClientY: number;
  startScrollLeft: number;
  startScrollTop: number;
  lastClientX: number;
  lastClientY: number;
  origX: number;
  origY: number;
  current: { x: number; y: number };
  moved: boolean;
  /** Las demás mesas al empezar el arrastre (no se mueven mientras dura), para detectar choques. */
  others: LayoutRect[];
}

export function FloorPlanCanvas({
  tables,
  onTableClick,
  onTableMoved,
  editable = false,
  showStatus = true,
  selectedTableId = null,
  snapToGrid: snapEnabled = false,
  className,
  ref,
}: FloorPlanCanvasProps) {
  const [positions, setPositions] = useState<
    Record<string, { x: number; y: number }>
  >({});
  const [prevTables, setPrevTables] = useState(tables);
  /** Mesa que se está arrastrando ahora (espejo en state de dragState, para poder leerlo al render). */
  const [draggingId, setDraggingId] = useState<string | null>(null);
  /** La mesa arrastrada está encima de otra: se pinta en rojo y al soltarla se reubica. */
  const [dragBlocked, setDragBlocked] = useState(false);
  const dragState = useRef<DragState | null>(null);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const autoScrollFrame = useRef<number | null>(null);

  if (tables !== prevTables) {
    setPrevTables(tables);
    // Si `tables` cambia en pleno arrastre (ej. terminó un autoguardado de otra mesa, o un refetch
    // por socket), la mesa arrastrada conserva su posición local en vez de saltar a la guardada.
    setPositions((prev) =>
      Object.fromEntries(
        tables.map((table) => [
          table.id,
          table.id === draggingId && prev[table.id] ? prev[table.id]! : { x: table.posX, y: table.posY },
        ]),
      ),
    );
  }

  useImperativeHandle(ref, () => ({
    getVisibleOrigin: () => ({
      x: scrollerRef.current?.scrollLeft ?? 0,
      y: scrollerRef.current?.scrollTop ?? 0,
    }),
  }));

  useEffect(
    () => () => {
      if (autoScrollFrame.current !== null) cancelAnimationFrame(autoScrollFrame.current);
    },
    [],
  );

  // El plano mide lo que ocupan las mesas + un margen; si eso es menor que el espacio disponible,
  // `min-w-full`/`min-h-full` lo estiran a la ventana. Las barras de scroll aparecen solas cuando
  // el contenido supera el tamaño del contenedor, y solo scrollea este contenedor, no la página.
  const padding = editable ? EDITABLE_PADDING_PX : VIEW_PADDING_PX;
  let contentWidth = 0;
  let contentHeight = 0;
  for (const table of tables) {
    const pos = positions[table.id] ?? { x: table.posX, y: table.posY };
    contentWidth = Math.max(contentWidth, pos.x + table.width);
    contentHeight = Math.max(contentHeight, pos.y + table.height);
  }

  /** Recalcula la posición de la mesa arrastrada (puntero + cuánto scrolleó el contenedor desde que empezó el drag). */
  const updateDragPosition = () => {
    const state = dragState.current;
    const scroller = scrollerRef.current;
    if (!state || !scroller) return;

    const dx = state.lastClientX - state.startClientX + (scroller.scrollLeft - state.startScrollLeft);
    const dy = state.lastClientY - state.startClientY + (scroller.scrollTop - state.startScrollTop);
    if (Math.abs(dx) > DRAG_THRESHOLD_PX || Math.abs(dy) > DRAG_THRESHOLD_PX) {
      state.moved = true;
    }
    const rawX = Math.max(state.origX + dx, 0);
    const rawY = Math.max(state.origY + dy, 0);
    const next = snapEnabled
      ? snapToCell({ id: state.id, x: rawX, y: rawY, width: state.width, height: state.height })
      : { x: Math.round(rawX), y: Math.round(rawY) };
    state.current = next;
    setPositions((prev) => ({ ...prev, [state.id]: next }));
    setDragBlocked(hasCollision({ id: state.id, ...next, width: state.width, height: state.height }, state.others));
  };

  /** Mientras el puntero esté cerca de un borde, scrollea en esa dirección (aunque el mouse quede quieto). */
  const autoScrollTick = () => {
    autoScrollFrame.current = null;
    const state = dragState.current;
    const scroller = scrollerRef.current;
    if (!state || !scroller) return;

    const rect = scroller.getBoundingClientRect();
    const stepX = edgeStep(state.lastClientX, rect.left, rect.right);
    const stepY = edgeStep(state.lastClientY, rect.top, rect.bottom);
    if (stepX === 0 && stepY === 0) return;

    const beforeLeft = scroller.scrollLeft;
    const beforeTop = scroller.scrollTop;
    scroller.scrollBy(stepX, stepY);
    if (scroller.scrollLeft !== beforeLeft || scroller.scrollTop !== beforeTop) {
      updateDragPosition();
    }
    // Hacia la derecha/abajo el plano crece con la mesa, así que siempre queda lugar para seguir.
    autoScrollFrame.current = requestAnimationFrame(autoScrollTick);
  };

  const handlePointerDown = (
    event: ReactPointerEvent<HTMLDivElement>,
    table: FloorPlanTable,
  ) => {
    if (!editable) return;
    const scroller = scrollerRef.current;
    const pos = positions[table.id] ?? { x: table.posX, y: table.posY };
    event.currentTarget.setPointerCapture(event.pointerId);
    dragState.current = {
      id: table.id,
      width: table.width,
      height: table.height,
      startClientX: event.clientX,
      startClientY: event.clientY,
      startScrollLeft: scroller?.scrollLeft ?? 0,
      startScrollTop: scroller?.scrollTop ?? 0,
      lastClientX: event.clientX,
      lastClientY: event.clientY,
      origX: pos.x,
      origY: pos.y,
      current: pos,
      moved: false,
      others: tables
        .filter((other) => other.id !== table.id)
        .map((other) => {
          const otherPos = positions[other.id] ?? { x: other.posX, y: other.posY };
          return { id: other.id, ...otherPos, width: other.width, height: other.height };
        }),
    };
    setDraggingId(table.id);
  };

  const handlePointerMove = (
    event: ReactPointerEvent<HTMLDivElement>,
    table: FloorPlanTable,
  ) => {
    if (!editable) return;
    const state = dragState.current;
    if (!state || state.id !== table.id) return;

    state.lastClientX = event.clientX;
    state.lastClientY = event.clientY;
    updateDragPosition();
    if (state.moved && autoScrollFrame.current === null) {
      autoScrollFrame.current = requestAnimationFrame(autoScrollTick);
    }
  };

  const handlePointerUp = (
    event: ReactPointerEvent<HTMLDivElement>,
    table: FloorPlanTable,
  ) => {
    if (!editable) {
      onTableClick(table);
      return;
    }

    const state = dragState.current;
    if (!state || state.id !== table.id) return;
    dragState.current = null;
    setDraggingId(null);
    if (autoScrollFrame.current !== null) {
      cancelAnimationFrame(autoScrollFrame.current);
      autoScrollFrame.current = null;
    }
    event.currentTarget.releasePointerCapture(event.pointerId);
    setDragBlocked(false);

    if (state.moved) {
      // Soltada encima de otra mesa: va al lugar libre más cercano; si no hay ninguno a mano,
      // vuelve a donde estaba. Nunca quedan dos mesas superpuestas.
      const dropped = { id: state.id, ...state.current, width: state.width, height: state.height };
      const final = hasCollision(dropped, state.others)
        ? (findFreePosition(dropped, state.others, snapEnabled) ?? { x: state.origX, y: state.origY })
        : state.current;
      setPositions((prev) => ({ ...prev, [state.id]: final }));
      onTableMoved?.(table.id, final.x, final.y);
    } else {
      onTableClick(table);
    }
  };

  return (
    <div
      ref={scrollerRef}
      // Si el usuario scrollea con la rueda en pleno arrastre, la mesa acompaña al puntero.
      onScroll={() => {
        if (dragState.current) updateDragPosition();
      }}
      className={cn(
        "relative h-full min-h-64 w-full overflow-auto rounded-lg border border-neutral-200 bg-neutral-50",
        className,
      )}
    >
      <div
        className="relative min-h-full min-w-full"
        style={{
          width: contentWidth + padding,
          height: contentHeight + padding,
          // Fondo solo en el editor. Modo grilla: líneas en los bordes de cada celda, así se ve que
          // cada mesa queda centrada en la suya. Modo libre: puntos chicos de referencia.
          ...(editable &&
            (snapEnabled
              ? {
                  backgroundImage:
                    "linear-gradient(to right, var(--color-neutral-200) 1px, transparent 1px), linear-gradient(to bottom, var(--color-neutral-200) 1px, transparent 1px)",
                  backgroundSize: `${FLOOR_PLAN_CELL_PX}px ${FLOOR_PLAN_CELL_PX}px`,
                }
              : {
                  backgroundImage: "radial-gradient(circle, var(--color-neutral-300) 1px, transparent 1px)",
                  backgroundSize: `${FLOOR_PLAN_DOT_PX}px ${FLOOR_PLAN_DOT_PX}px`,
                  backgroundPosition: `-${FLOOR_PLAN_DOT_PX / 2}px -${FLOOR_PLAN_DOT_PX / 2}px`,
                })),
        }}
      >
        {tables.map((table) => {
          const pos = positions[table.id] ?? { x: table.posX, y: table.posY };
          const isDragging = table.id === draggingId;
          return (
            <div
              key={table.id}
              onPointerDown={(event) => handlePointerDown(event, table)}
              onPointerMove={(event) => handlePointerMove(event, table)}
              onPointerUp={(event) => handlePointerUp(event, table)}
              className={cn(
                "absolute flex touch-none select-none flex-col items-center justify-center border-2 text-xs font-semibold shadow-sm",
                editable
                  ? "cursor-grab active:cursor-grabbing"
                  : "cursor-pointer",
                table.shape === TableShape.CIRCLE ? "rounded-full" : "rounded-md",
                showStatus ? STATUS_STYLES[table.status] : NEUTRAL_TABLE_STYLE,
                table.id === selectedTableId &&
                  cn("z-10 ring-[3px] ring-offset-2 ring-offset-neutral-50", STATUS_RING_STYLES[table.status]),
                // La arrastrada va arriba de todo; en rojo punteado si está encima de otra mesa.
                isDragging && "z-20",
                isDragging && dragBlocked && "border-dashed border-red-500 bg-red-50 text-red-700",
                // Sin transición mientras se arrastra (iría atrasada del puntero); sí al soltar, para
                // que se vea adónde se reubicó si cayó encima de otra.
                !isDragging && "transition-[left,top] duration-150",
              )}
              style={{
                left: pos.x,
                top: pos.y,
                width: table.width,
                height: table.height,
                transform: `rotate(${table.rotation}deg)`,
              }}
            >
              <span>{table.number}</span>
              {showStatus && table.activeOrderCount > 1 && (
                <span className="flex w-full flex-wrap items-center justify-center gap-0.5 px-1">
                  {Array.from({ length: table.activeOrderCount }).map(
                    (_, index) => (
                      <span
                        key={index}
                        className="h-1.5 w-1.5 shrink-0 rounded-full bg-current opacity-70"
                      />
                    ),
                  )}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Velocidad de auto-scroll en un eje: 0 lejos de los bordes, crece al acercarse (negativa hacia el inicio). */
function edgeStep(pointer: number, start: number, end: number): number {
  if (pointer < start + AUTO_SCROLL_EDGE_PX) {
    const depth = Math.min(start + AUTO_SCROLL_EDGE_PX - pointer, AUTO_SCROLL_EDGE_PX);
    return -Math.ceil((depth / AUTO_SCROLL_EDGE_PX) * AUTO_SCROLL_MAX_STEP_PX);
  }
  if (pointer > end - AUTO_SCROLL_EDGE_PX) {
    const depth = Math.min(pointer - (end - AUTO_SCROLL_EDGE_PX), AUTO_SCROLL_EDGE_PX);
    return Math.ceil((depth / AUTO_SCROLL_EDGE_PX) * AUTO_SCROLL_MAX_STEP_PX);
  }
  return 0;
}
