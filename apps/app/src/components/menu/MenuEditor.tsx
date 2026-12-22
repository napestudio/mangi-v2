import { useLayoutEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { MENU_TEXT_MAX_LENGTH, MenuItemType, type PriceType } from "@mangiar/shared";
import { GripVertical, ImageOff, Plus, Text, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatPrice } from "@/lib/currency";
import { PRICE_TYPE_LABELS } from "@/lib/labels";
import { cn } from "@/lib/utils";
import {
  GROUP_PREFIX,
  ITEM_PREFIX,
  LIST_PREFIX,
  priceFor,
  type DraftItem,
  type DraftSection,
  type MenuDraft,
  type MenuProductOption,
} from "./editor-types";

interface MenuEditorProps {
  draft: MenuDraft;
  setDraft: Dispatch<SetStateAction<MenuDraft>>;
  productsById: Map<string, MenuProductOption>;
  onAddProducts: (sectionKey: string) => void;
}

function itemLabel(item: DraftItem | undefined, productsById: Map<string, MenuProductOption>): string {
  if (!item) return "";
  if (item.type === MenuItemType.TEXT) return "el bloque de texto";
  return `el producto ${productsById.get(item.productId)?.name ?? ""}`;
}

function stripPrefix(id: UniqueIdentifier, prefix: string): string | null {
  const value = String(id);
  return value.startsWith(prefix) ? value.slice(prefix.length) : null;
}

function sectionIndexOfItem(draft: MenuDraft, itemKey: string): number {
  return draft.sections.findIndex((section) => section.items.some((item) => item.key === itemKey));
}

/**
 * Canvas del editor de cartas: grupos ordenables y, dentro de cada uno, productos ordenables que
 * también se pueden mover a otro grupo (patrón multi-container de dnd-kit).
 *
 * - Se arrastra SOLO desde la manija (`setActivatorNodeRef`), así tocar un input o un botón nunca
 *   inicia un drag.
 * - `TouchSensor` con `delay` para que en celular deslizar el dedo siga scrolleando la página; el
 *   drag arranca manteniendo apretada la manija ~200 ms. `PointerSensor` con `distance` para mouse.
 * - `KeyboardSensor`: foco en la manija + Espacio para levantar, flechas para mover, Espacio para soltar.
 */
export function MenuEditor({ draft, setDraft, productsById, onAddProducts }: MenuEditorProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const snapshotRef = useRef<MenuDraft | null>(null);
  // Las callbacks de dnd-kit leen el draft vigente sin re-crearse en cada render.
  const draftRef = useRef(draft);
  useLayoutEffect(() => {
    draftRef.current = draft;
  });

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // Un grupo solo colisiona con otros grupos; un producto con otros productos, o con la lista de un
  // grupo VACÍO (si no, no habría dónde soltarlo). Sin este filtro, arrastrar un grupo "caía" sobre
  // los productos de adentro de otro grupo.
  const collisionDetection: CollisionDetection = (args) => {
    const draggingGroup = String(args.active.id).startsWith(GROUP_PREFIX);
    const emptySections = new Set(draftRef.current.sections.filter((s) => s.items.length === 0).map((s) => s.key));
    const droppableContainers = args.droppableContainers.filter((container) => {
      const id = String(container.id);
      if (draggingGroup) return id.startsWith(GROUP_PREFIX);
      if (id.startsWith(ITEM_PREFIX)) return true;
      const listKey = stripPrefix(id, LIST_PREFIX);
      return listKey !== null && emptySections.has(listKey);
    });
    return closestCorners({ ...args, droppableContainers });
  };

  function handleDragStart(event: DragStartEvent) {
    snapshotRef.current = draftRef.current;
    setActiveId(String(event.active.id));
  }

  // Mover un producto a OTRO grupo se resuelve durante el drag (para que el grupo destino le haga
  // lugar); reordenar dentro del mismo grupo se resuelve al soltar.
  function handleDragOver({ active, over }: DragOverEvent) {
    if (!over) return;
    const activeKey = stripPrefix(active.id, ITEM_PREFIX);
    if (!activeKey) return;

    setDraft((prev) => {
      const from = sectionIndexOfItem(prev, activeKey);
      if (from < 0) return prev;

      let to: number;
      let toIndex: number;
      const fromSection = prev.sections[from];
      if (!fromSection) return prev;
      const overItemKey = stripPrefix(over.id, ITEM_PREFIX);
      const overListKey = stripPrefix(over.id, LIST_PREFIX);
      if (overItemKey) {
        to = sectionIndexOfItem(prev, overItemKey);
        const overSection = prev.sections[to];
        if (!overSection || to === from) return prev;
        const overIndex = overSection.items.findIndex((item) => item.key === overItemKey);
        const translated = active.rect.current.translated;
        const isBelow = translated !== null && translated.top > over.rect.top + over.rect.height / 2;
        toIndex = overIndex + (isBelow ? 1 : 0);
      } else if (overListKey) {
        to = prev.sections.findIndex((section) => section.key === overListKey);
        const overSection = prev.sections[to];
        if (!overSection || to === from) return prev;
        toIndex = overSection.items.length;
      } else {
        return prev;
      }

      const moving = fromSection.items.find((item) => item.key === activeKey);
      const targetSection = prev.sections[to];
      if (!moving || !targetSection) return prev;
      // Un mismo producto no puede estar dos veces en el mismo grupo (el backend lo rechaza).
      if (
        moving.type === MenuItemType.PRODUCT &&
        targetSection.items.some((item) => item.type === MenuItemType.PRODUCT && item.productId === moving.productId)
      ) {
        return prev;
      }

      const sections = prev.sections.map((section, index) => {
        if (index === from) return { ...section, items: section.items.filter((item) => item.key !== activeKey) };
        if (index === to) {
          const items = [...section.items];
          items.splice(toIndex, 0, moving);
          return { ...section, items };
        }
        return section;
      });
      return { ...prev, sections };
    });
  }

  function handleDragEnd({ active, over }: DragEndEvent) {
    setActiveId(null);
    snapshotRef.current = null;
    if (!over) return;

    const activeGroupKey = stripPrefix(active.id, GROUP_PREFIX);
    const overGroupKey = stripPrefix(over.id, GROUP_PREFIX);
    if (activeGroupKey && overGroupKey && activeGroupKey !== overGroupKey) {
      setDraft((prev) => {
        const fromIndex = prev.sections.findIndex((section) => section.key === activeGroupKey);
        const toIndex = prev.sections.findIndex((section) => section.key === overGroupKey);
        if (fromIndex < 0 || toIndex < 0) return prev;
        return { ...prev, sections: arrayMove(prev.sections, fromIndex, toIndex) };
      });
      return;
    }

    const activeItemKey = stripPrefix(active.id, ITEM_PREFIX);
    const overItemKey = stripPrefix(over.id, ITEM_PREFIX);
    if (activeItemKey && overItemKey && activeItemKey !== overItemKey) {
      setDraft((prev) => {
        const sectionIndex = sectionIndexOfItem(prev, activeItemKey);
        if (sectionIndex < 0 || sectionIndex !== sectionIndexOfItem(prev, overItemKey)) return prev;
        const items = prev.sections[sectionIndex]?.items;
        if (!items) return prev;
        const fromIndex = items.findIndex((item) => item.key === activeItemKey);
        const toIndex = items.findIndex((item) => item.key === overItemKey);
        const sections = prev.sections.map((section, index) =>
          index === sectionIndex ? { ...section, items: arrayMove(items, fromIndex, toIndex) } : section,
        );
        return { ...prev, sections };
      });
    }
  }

  function handleDragCancel() {
    if (snapshotRef.current) setDraft(snapshotRef.current);
    snapshotRef.current = null;
    setActiveId(null);
  }

  function updateSection(sectionKey: string, update: (section: DraftSection) => DraftSection) {
    setDraft((prev) => ({
      ...prev,
      sections: prev.sections.map((section) => (section.key === sectionKey ? update(section) : section)),
    }));
  }

  function removeSection(sectionKey: string) {
    setDraft((prev) => ({ ...prev, sections: prev.sections.filter((section) => section.key !== sectionKey) }));
  }

  const announcements: Announcements = {
    onDragStart: ({ active }) => `Levantaste ${describe(active.id)}.`,
    onDragOver: ({ active, over }) => (over ? `${describe(active.id)} está sobre ${describe(over.id)}.` : undefined),
    onDragEnd: ({ active, over }) =>
      over ? `Soltaste ${describe(active.id)} sobre ${describe(over.id)}.` : `Soltaste ${describe(active.id)}.`,
    onDragCancel: ({ active }) => `Se canceló el movimiento de ${describe(active.id)}.`,
  };

  function describe(id: UniqueIdentifier): string {
    const groupKey = stripPrefix(id, GROUP_PREFIX) ?? stripPrefix(id, LIST_PREFIX);
    if (groupKey) {
      const section = draftRef.current.sections.find((entry) => entry.key === groupKey);
      return `el grupo ${section?.name || "sin nombre"}`;
    }
    const itemKey = stripPrefix(id, ITEM_PREFIX);
    const item = draftRef.current.sections.flatMap((section) => section.items).find((entry) => entry.key === itemKey);
    return itemLabel(item, productsById);
  }

  const activeGroup = activeId
    ? draft.sections.find((section) => section.key === stripPrefix(activeId, GROUP_PREFIX))
    : undefined;
  const activeItemKey = activeId ? stripPrefix(activeId, ITEM_PREFIX) : null;
  const activeItem = activeItemKey
    ? draft.sections.flatMap((section) => section.items).find((item) => item.key === activeItemKey)
    : undefined;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={collisionDetection}
      modifiers={[restrictToVerticalAxis]}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={handleDragCancel}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable:
            "Para mover, presioná Espacio o Enter, usá las flechas para elegir la nueva posición y volvé a presionar Espacio o Enter para soltar. Escape cancela.",
        },
      }}
    >
      <SortableContext
        items={draft.sections.map((section) => `${GROUP_PREFIX}${section.key}`)}
        strategy={verticalListSortingStrategy}
      >
        <div className="flex flex-col gap-4">
          {draft.sections.map((section) => (
            <SortableGroup
              key={section.key}
              section={section}
              priceType={draft.priceType}
              productsById={productsById}
              onRename={(name) => updateSection(section.key, (current) => ({ ...current, name }))}
              onRemove={() => removeSection(section.key)}
              onRemoveItem={(itemKey) =>
                updateSection(section.key, (current) => ({
                  ...current,
                  items: current.items.filter((item) => item.key !== itemKey),
                }))
              }
              onChangeText={(itemKey, text) =>
                updateSection(section.key, (current) => ({
                  ...current,
                  items: current.items.map((item) =>
                    item.key === itemKey && item.type === MenuItemType.TEXT ? { ...item, text } : item,
                  ),
                }))
              }
              onAddText={() =>
                updateSection(section.key, (current) => ({
                  ...current,
                  items: [...current.items, { key: crypto.randomUUID(), type: MenuItemType.TEXT, text: "" }],
                }))
              }
              onAddProducts={() => onAddProducts(section.key)}
            />
          ))}
        </div>
      </SortableContext>

      <DragOverlay>
        {activeGroup && (
          <div className="flex items-center gap-2 rounded-lg border border-red-300 bg-white p-3 shadow-lg">
            <GripVertical className="h-5 w-5 text-neutral-400" />
            <span className="font-medium text-neutral-900">{activeGroup.name || "Grupo sin nombre"}</span>
            <span className="text-xs text-neutral-500">
              {activeGroup.items.filter((item) => item.type === MenuItemType.PRODUCT).length} productos
            </span>
          </div>
        )}
        {activeItem?.type === MenuItemType.PRODUCT && (
          <ItemRow
            product={productsById.get(activeItem.productId)}
            priceType={draft.priceType}
            className="border-red-300 shadow-lg"
          />
        )}
        {activeItem?.type === MenuItemType.TEXT && (
          <div className="flex items-center gap-2 rounded-md border border-red-300 bg-white py-2 pl-3 pr-3 shadow-lg">
            <GripVertical className="h-5 w-5 shrink-0 text-neutral-400" />
            <p className="line-clamp-2 text-sm italic text-neutral-600">{activeItem.text || "Texto vacío"}</p>
          </div>
        )}
      </DragOverlay>
    </DndContext>
  );
}

interface SortableGroupProps {
  section: DraftSection;
  priceType: PriceType;
  productsById: Map<string, MenuProductOption>;
  onRename: (name: string) => void;
  onRemove: () => void;
  onRemoveItem: (itemKey: string) => void;
  onChangeText: (itemKey: string, text: string) => void;
  onAddText: () => void;
  onAddProducts: () => void;
}

function SortableGroup({
  section,
  priceType,
  productsById,
  onRename,
  onRemove,
  onRemoveItem,
  onChangeText,
  onAddText,
  onAddProducts,
}: SortableGroupProps) {
  const productCount = section.items.filter((item) => item.type === MenuItemType.PRODUCT).length;
  const textCount = section.items.length - productCount;
  const [confirmingRemove, setConfirmingRemove] = useState(false);
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: `${GROUP_PREFIX}${section.key}`,
  });
  const { setNodeRef: setListRef } = useDroppable({ id: `${LIST_PREFIX}${section.key}` });

  return (
    <section
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        "flex flex-col gap-3 rounded-lg border border-neutral-200 bg-white p-3 shadow-sm",
        isDragging && "opacity-40",
      )}
    >
      <div className="flex items-center gap-2">
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={`Mover el grupo ${section.name || "sin nombre"}`}
          className="flex h-10 w-10 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 active:cursor-grabbing"
        >
          <GripVertical className="h-5 w-5" />
        </button>
        <Input
          value={section.name}
          onChange={(event) => onRename(event.target.value)}
          placeholder="Nombre del grupo (ej. Desayunos)"
          aria-label="Nombre del grupo"
          className={cn("font-medium", !section.name.trim() && "border-red-300")}
        />
        {!confirmingRemove && (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            className="shrink-0 text-red-700"
            onClick={() => (section.items.length > 0 ? setConfirmingRemove(true) : onRemove())}
          >
            Eliminar grupo
          </Button>
        )}
      </div>

      {confirmingRemove && (
        <div className="flex flex-col gap-2 rounded-md bg-red-50 p-3">
          <p className="text-xs text-neutral-700">
            ¿Eliminar el grupo “{section.name || "sin nombre"}” de esta carta, con sus {productCount} productos
            {textCount > 0 && ` y ${textCount} textos`}? Los productos no se borran del inventario.
          </p>
          <div className="flex gap-2">
            <Button type="button" size="sm" variant="ghost" className="flex-1" onClick={() => setConfirmingRemove(false)}>
              No
            </Button>
            <Button type="button" size="sm" variant="destructive" className="flex-1" onClick={onRemove}>
              Sí, eliminar
            </Button>
          </div>
        </div>
      )}

      <SortableContext
        items={section.items.map((item) => `${ITEM_PREFIX}${item.key}`)}
        strategy={verticalListSortingStrategy}
      >
        <div
          ref={setListRef}
          className={cn(
            "flex min-h-14 flex-col gap-2 rounded-md",
            section.items.length === 0 && "items-center justify-center border border-dashed border-neutral-300 p-3",
          )}
        >
          {section.items.length === 0 && (
            <p className="text-center text-xs text-neutral-500">Grupo vacío: agregá productos o textos, o arrastrá uno acá.</p>
          )}
          {section.items.map((item) => (
            <SortableItem
              key={item.key}
              item={item}
              product={item.type === MenuItemType.PRODUCT ? productsById.get(item.productId) : undefined}
              priceType={priceType}
              onRemove={() => onRemoveItem(item.key)}
              onChangeText={(text) => onChangeText(item.key, text)}
            />
          ))}
        </div>
      </SortableContext>

      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" onClick={onAddProducts}>
          <Plus className="h-4 w-4" /> Agregar productos
        </Button>
        <Button type="button" size="sm" variant="ghost" onClick={onAddText}>
          <Text className="h-4 w-4" /> Agregar texto
        </Button>
      </div>
    </section>
  );
}

function SortableItem({
  item,
  product,
  priceType,
  onRemove,
  onChangeText,
}: {
  item: DraftItem;
  product: MenuProductOption | undefined;
  priceType: PriceType;
  onRemove: () => void;
  onChangeText: (text: string) => void;
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: `${ITEM_PREFIX}${item.key}`,
  });
  const label = item.type === MenuItemType.TEXT ? "bloque de texto" : (product?.name ?? "producto");

  const handle = (
    <button
      type="button"
      ref={setActivatorNodeRef}
      {...attributes}
      {...listeners}
      aria-label={`Mover ${label}`}
      className="flex h-10 w-10 shrink-0 cursor-grab touch-none items-center justify-center rounded-md text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700 active:cursor-grabbing"
    >
      <GripVertical className="h-5 w-5" />
    </button>
  );
  const removeButton = (
    <button
      type="button"
      onClick={onRemove}
      aria-label={`Quitar ${label} del grupo`}
      title="Quitar del grupo"
      className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-neutral-400 hover:bg-neutral-100 hover:text-neutral-900"
    >
      <X className="h-4 w-4" />
    </button>
  );

  return (
    <div ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }}>
      {item.type === MenuItemType.TEXT ? (
        <div
          className={cn(
            "flex items-start gap-2 rounded-md border border-dashed border-neutral-300 bg-white py-1 pr-1",
            isDragging && "opacity-40",
          )}
        >
          {handle}
          <textarea
            value={item.text}
            onChange={(event) => onChangeText(event.target.value)}
            maxLength={MENU_TEXT_MAX_LENGTH}
            rows={2}
            placeholder="Aclaración para el cliente (ej. Todos los desayunos incluyen jugo de naranja)"
            aria-label="Texto del grupo"
            className={cn(
              "min-h-16 flex-1 resize-y rounded-md border bg-white px-3 py-2 text-sm italic text-neutral-700 placeholder:not-italic placeholder:text-neutral-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-400",
              item.text.trim() ? "border-neutral-200" : "border-red-300",
            )}
          />
          {removeButton}
        </div>
      ) : (
        <ItemRow
          product={product}
          priceType={priceType}
          className={cn(isDragging && "opacity-40")}
          handle={handle}
          action={removeButton}
        />
      )}
    </div>
  );
}

function ItemRow({
  product,
  priceType,
  className,
  handle,
  action,
}: {
  product: MenuProductOption | undefined;
  priceType: PriceType;
  className?: string;
  handle?: ReactNode;
  action?: ReactNode;
}) {
  const price = priceFor(product, priceType);
  return (
    <div className={cn("flex items-center gap-2 rounded-md border border-neutral-200 bg-neutral-50 py-1 pr-1", !handle && "pl-3", className)}>
      {handle ?? <GripVertical className="h-5 w-5 shrink-0 text-neutral-400" />}
      {product?.image ? (
        <img src={product.image} alt="" className="h-10 w-10 shrink-0 rounded-md border border-neutral-200 object-cover" />
      ) : (
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border border-neutral-200 bg-white text-neutral-300">
          <ImageOff className="h-4 w-4" />
        </span>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate text-sm font-medium text-neutral-900">{product?.name ?? "Producto eliminado"}</span>
        <span className="flex flex-wrap items-center gap-1.5 text-xs text-neutral-500">
          {product?.category?.name ?? "Sin categoría"}
          {product && !product.isActive && (
            <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-amber-700">
              Inactivo · no se muestra
            </span>
          )}
        </span>
      </div>
      {price !== null ? (
        <span className="shrink-0 text-sm font-medium text-neutral-900">{formatPrice(price)}</span>
      ) : (
        <span
          className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium uppercase text-amber-700"
          title="No se va a mostrar en la carta pública hasta que tenga ese precio cargado."
        >
          Sin precio {PRICE_TYPE_LABELS[priceType]}
        </span>
      )}
      {action}
    </div>
  );
}
