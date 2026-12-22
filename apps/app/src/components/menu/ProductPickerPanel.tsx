import { useMemo, useState } from "react";
import type { PriceType } from "@mangiar/shared";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SidePanel } from "@/components/ui/side-panel";
import { formatPrice } from "@/lib/currency";
import { PRICE_TYPE_LABELS } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { priceFor, type MenuProductOption } from "./editor-types";

interface ProductPickerPanelProps {
  open: boolean;
  groupName: string;
  products: MenuProductOption[];
  /** Productos que ya están en ESTE grupo (se muestran marcados y no se pueden volver a agregar). */
  alreadyInGroup: Set<string>;
  priceType: PriceType;
  onClose: () => void;
  onConfirm: (productIds: string[]) => void;
}

function normalize(value: string): string {
  return value.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
}

/** Elegir productos de CUALQUIER categoría para un grupo de la carta (selección múltiple). */
export function ProductPickerPanel({
  open,
  groupName,
  products,
  alreadyInGroup,
  priceType,
  onClose,
  onConfirm,
}: ProductPickerPanelProps) {
  const [search, setSearch] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [wasOpen, setWasOpen] = useState(open);

  // Reset al abrir (mismo patrón "estado derivado de prop" que ya usa la app, sin useEffect).
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setSearch("");
      setCategoryId("");
      setPicked(new Set());
    }
  }

  const categories = useMemo(() => {
    const byId = new Map<string, string>();
    for (const product of products) if (product.category) byId.set(product.category.id, product.category.name);
    return [...byId.entries()].sort((a, b) => a[1].localeCompare(b[1], "es"));
  }, [products]);

  const visible = useMemo(() => {
    const term = normalize(search.trim());
    return products
      .filter((product) => (!term || normalize(product.name).includes(term)) && (!categoryId || product.categoryId === categoryId))
      .sort((a, b) => a.name.localeCompare(b.name, "es"));
  }, [products, search, categoryId]);

  function toggle(productId: string) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) next.delete(productId);
      else next.add(productId);
      return next;
    });
  }

  return (
    <SidePanel
      open={open}
      onClose={onClose}
      title={`Agregar a “${groupName || "Grupo sin nombre"}”`}
      bodyClassName="flex min-h-0 flex-1 flex-col"
    >
      <div className="flex shrink-0 flex-col gap-2 border-b border-neutral-200 px-6 py-3">
        <div className="relative">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <Input
            placeholder="Buscar producto"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="pl-9"
            aria-label="Buscar producto"
          />
        </div>
        <select
          className="h-10 rounded-md border border-neutral-300 bg-white px-3 text-sm"
          value={categoryId}
          onChange={(event) => setCategoryId(event.target.value)}
          aria-label="Filtrar por categoría"
        >
          <option value="">Todas las categorías</option>
          {categories.map(([id, name]) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-3">
        {visible.length === 0 ? (
          <p className="text-sm text-neutral-500">
            {products.length === 0 ? "No hay productos cargados. Crealos en la pantalla Productos." : "Ningún producto coincide."}
          </p>
        ) : (
          <ul className="flex flex-col gap-1">
            {visible.map((product) => {
              const inGroup = alreadyInGroup.has(product.id);
              const checked = inGroup || picked.has(product.id);
              const price = priceFor(product, priceType);
              return (
                <li key={product.id}>
                  <label
                    className={cn(
                      "flex min-h-12 items-center gap-3 rounded-md px-2 py-1.5",
                      inGroup ? "opacity-60" : "cursor-pointer hover:bg-neutral-50",
                    )}
                  >
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-red-500"
                      checked={checked}
                      disabled={inGroup}
                      onChange={() => toggle(product.id)}
                    />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate text-sm font-medium text-neutral-900">{product.name}</span>
                      <span className="text-xs text-neutral-500">
                        {product.category?.name ?? "Sin categoría"}
                        {inGroup && " · ya está en el grupo"}
                        {!product.isActive && " · inactivo"}
                      </span>
                    </span>
                    {price !== null ? (
                      <span className="shrink-0 text-sm text-neutral-700">{formatPrice(price)}</span>
                    ) : (
                      <span className="shrink-0 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-medium uppercase text-amber-700">
                        Sin precio {PRICE_TYPE_LABELS[priceType]}
                      </span>
                    )}
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="flex shrink-0 gap-2 border-t border-neutral-200 px-6 py-3">
        <Button size="sm" variant="ghost" className="flex-1" onClick={onClose}>
          Cancelar
        </Button>
        <Button
          size="sm"
          className="flex-1"
          disabled={picked.size === 0}
          onClick={() => onConfirm(products.filter((product) => picked.has(product.id)).map((product) => product.id))}
        >
          Agregar {picked.size > 0 ? `(${picked.size})` : ""}
        </Button>
      </div>
    </SidePanel>
  );
}
