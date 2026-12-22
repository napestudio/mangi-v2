import { useMemo, useState } from "react";
import { MenuItemType, PriceType, UserRole, type MenuDetail } from "@mangiar/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, createFileRoute, useBlocker } from "@tanstack/react-router";
import { isAxiosError } from "axios";
import { ArrowLeft, ExternalLink, Plus } from "lucide-react";
import { RoleGuard } from "@/components/guards/RoleGuard";
import { MenuEditor } from "@/components/menu/MenuEditor";
import { ProductPickerPanel } from "@/components/menu/ProductPickerPanel";
import {
  draftFromDetail,
  draftToPayload,
  newKey,
  productIdsOf,
  sameDraft,
  type DraftItem,
  type MenuDraft,
  type MenuProductOption,
} from "@/components/menu/editor-types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useToast } from "@/components/ui/toast";
import { apiClient, type ApiEnvelope } from "@/lib/api-client";
import { PRICE_TYPE_LABELS } from "@/lib/labels";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/_app/menu/$menuId/edit")({
  component: () => (
    <RoleGuard roles={[UserRole.ADMIN, UserRole.MANAGER]}>
      <MenuEditorPage />
    </RoleGuard>
  ),
});

function extractErrorMessage(error: unknown, fallback: string): string {
  if (isAxiosError<{ error?: string }>(error)) {
    return error.response?.data?.error ?? fallback;
  }
  return fallback;
}

function MenuEditorPage() {
  const { menuId } = Route.useParams();
  const queryClient = useQueryClient();
  const toast = useToast();

  const { data: menu, isLoading, isError } = useQuery({
    queryKey: ["menu", menuId],
    queryFn: async () => {
      const { data } = await apiClient.get<ApiEnvelope<MenuDetail>>(`/menus/${menuId}`);
      return data.data;
    },
    // El editor trabaja sobre una copia local: un refetch en segundo plano no debe pisarla.
    refetchOnWindowFocus: false,
  });

  const { data: products } = useQuery({
    queryKey: ["products"],
    queryFn: async () => {
      const { data } = await apiClient.get<ApiEnvelope<MenuProductOption[]>>("/products");
      return data.data;
    },
  });

  const productsById = useMemo(() => new Map((products ?? []).map((product) => [product.id, product])), [products]);

  // `baseline` = último estado guardado; `draft` = lo que se está editando. Se inicializan una sola
  // vez al llegar la carta (estado derivado en render, sin useEffect).
  const [baseline, setBaseline] = useState<MenuDraft | null>(null);
  const [draft, setDraft] = useState<MenuDraft | null>(null);
  if (menu && baseline === null) {
    const initial = draftFromDetail(menu);
    setBaseline(initial);
    setDraft(initial);
  }

  const [pickerSectionKey, setPickerSectionKey] = useState<string | null>(null);

  const isDirty = draft !== null && baseline !== null && !sameDraft(draft, baseline);
  const blocker = useBlocker({ shouldBlockFn: () => isDirty, enableBeforeUnload: isDirty, withResolver: true });

  const save = useMutation({
    mutationFn: async (current: MenuDraft) => {
      const { data } = await apiClient.put<ApiEnvelope<MenuDetail>>(`/menus/${menuId}`, draftToPayload(current));
      return data.data;
    },
    onSuccess: (saved, current) => {
      queryClient.setQueryData(["menu", menuId], saved);
      void queryClient.invalidateQueries({ queryKey: ["menus"] });
      // Se conserva el draft (y sus keys de DnD) tal cual: es exactamente lo que se guardó.
      setBaseline(current);
      toast.show({ message: "Carta guardada.", variant: "success" });
    },
  });

  if (isLoading || (menu && !draft)) {
    return <p className="text-sm text-neutral-500">Cargando carta…</p>;
  }
  if (isError || !menu || !draft || !baseline) {
    return (
      <div className="flex flex-col items-start gap-3">
        <p className="text-sm text-neutral-600">No se encontró la carta.</p>
        <Link to="/menu" className="text-sm font-medium text-red-600 hover:underline">
          Volver a Cartas
        </Link>
      </div>
    );
  }

  const setDraftSafe: React.Dispatch<React.SetStateAction<MenuDraft>> = (action) =>
    setDraft((prev) => (prev === null ? prev : typeof action === "function" ? action(prev) : action));

  const groupsValid = draft.sections.every((section) => section.name.trim() !== "");
  const textsValid = draft.sections.every((section) =>
    section.items.every((item) => item.type !== MenuItemType.TEXT || item.text.trim() !== ""),
  );
  const canSave = isDirty && draft.name.trim() !== "" && groupsValid && textsValid && !save.isPending;

  const pickerSection = draft.sections.find((section) => section.key === pickerSectionKey) ?? null;

  function addGroup() {
    setDraftSafe((prev) => ({ ...prev, sections: [...prev.sections, { key: newKey(), name: "", items: [] }] }));
  }

  function addProducts(productIds: string[]) {
    if (!pickerSectionKey) return;
    setDraftSafe((prev) => ({
      ...prev,
      sections: prev.sections.map((section) => {
        if (section.key !== pickerSectionKey) return section;
        const existing = productIdsOf(section.items);
        const added = productIds
          .filter((id) => !existing.has(id))
          .map((productId): DraftItem => ({ key: newKey(), type: MenuItemType.PRODUCT, productId }));
        return { ...section, items: [...section.items, ...added] };
      }),
    }));
    setPickerSectionKey(null);
  }

  const totalItems = draft.sections.reduce((total, section) => total + productIdsOf(section.items).size, 0);

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 pb-10">
      <div className="flex items-center justify-between gap-2">
        <Link to="/menu" className="flex items-center gap-1 text-sm text-neutral-500 hover:text-neutral-900">
          <ArrowLeft className="h-4 w-4" /> Cartas
        </Link>
        <a
          href={menu.publicUrl}
          onClick={(event) => {
            if (window.electron?.shell) {
              event.preventDefault();
              void window.electron.shell.openExternal(menu.publicUrl);
            }
          }}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1 text-sm text-neutral-500 hover:text-neutral-900"
        >
          Ver carta pública <ExternalLink className="h-4 w-4" />
        </a>
      </div>

      {/* Barra fija con los datos de la carta + Guardar: queda visible mientras se scrollea por los grupos. */}
      <div className="sticky top-0 z-10 -mx-1 flex flex-col gap-3 rounded-lg border border-neutral-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex flex-1 flex-col gap-1.5">
            <Label htmlFor="menuName">Nombre de la carta</Label>
            <Input
              id="menuName"
              value={draft.name}
              onChange={(event) => setDraftSafe((prev) => ({ ...prev, name: event.target.value }))}
              className={cn(!draft.name.trim() && "border-red-300")}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="menuPriceType">Precio que muestra</Label>
            <select
              id="menuPriceType"
              className="h-10 rounded-md border border-neutral-300 bg-white px-3 text-sm"
              value={draft.priceType}
              onChange={(event) => setDraftSafe((prev) => ({ ...prev, priceType: event.target.value as PriceType }))}
            >
              {Object.values(PriceType).map((type) => (
                <option key={type} value={type}>
                  {PRICE_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium text-neutral-700">Estado</span>
            <div className="flex h-10 rounded-md border border-neutral-300 bg-neutral-50 p-1" role="radiogroup" aria-label="Estado">
              {[true, false].map((value) => (
                <button
                  key={String(value)}
                  type="button"
                  role="radio"
                  aria-checked={draft.isActive === value}
                  onClick={() => setDraftSafe((prev) => ({ ...prev, isActive: value }))}
                  className={cn(
                    "rounded px-3 text-sm font-medium",
                    draft.isActive === value
                      ? value
                        ? "bg-emerald-600 text-white"
                        : "bg-neutral-600 text-white"
                      : "text-neutral-600 hover:text-neutral-900",
                  )}
                >
                  {value ? "Activa" : "Inactiva"}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-neutral-500">
            {draft.sections.length} grupos · {totalItems} productos
            {isDirty && <span className="ml-2 font-medium text-amber-700">Cambios sin guardar</span>}
          </p>
          <div className="flex gap-2">
            <Button size="sm" variant="ghost" disabled={!isDirty || save.isPending} onClick={() => setDraft(baseline)}>
              Descartar cambios
            </Button>
            <Button size="sm" disabled={!canSave} onClick={() => save.mutate(draft)}>
              {save.isPending ? "Guardando…" : "Guardar"}
            </Button>
          </div>
        </div>
        {!groupsValid && <p className="text-xs text-red-600">Todos los grupos necesitan un nombre.</p>}
        {!textsValid && (
          <p className="text-xs text-red-600">Hay bloques de texto vacíos: escribí algo o quitalos.</p>
        )}
        {save.isError && <p className="text-xs text-red-600">{extractErrorMessage(save.error, "No se pudo guardar la carta.")}</p>}

        {blocker.status === "blocked" && (
          <div className="flex flex-col gap-2 rounded-md bg-amber-50 p-3">
            <p className="text-xs text-neutral-700">Tenés cambios sin guardar en esta carta. ¿Salir igual y perderlos?</p>
            <div className="flex gap-2">
              <Button size="sm" variant="ghost" className="flex-1" onClick={blocker.reset}>
                Quedarme
              </Button>
              <Button size="sm" variant="outline" className="flex-1" onClick={blocker.proceed}>
                Salir sin guardar
              </Button>
            </div>
          </div>
        )}
      </div>

      {draft.sections.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-neutral-300 bg-white p-8 text-center">
          <p className="text-sm font-medium text-neutral-900">Esta carta todavía no tiene grupos</p>
          <p className="text-sm text-neutral-500">
            Creá grupos como “Desayunos” o “Promos” y sumales productos de cualquier categoría.
          </p>
        </div>
      ) : (
        <MenuEditor
          draft={draft}
          setDraft={setDraftSafe}
          productsById={productsById}
          onAddProducts={(sectionKey) => setPickerSectionKey(sectionKey)}
        />
      )}

      <Button variant="outline" className="w-full border-dashed" onClick={addGroup}>
        <Plus className="h-4 w-4" /> Grupo
      </Button>

      <ProductPickerPanel
        open={pickerSection !== null}
        groupName={pickerSection?.name ?? ""}
        products={products ?? []}
        alreadyInGroup={productIdsOf(pickerSection?.items ?? [])}
        priceType={draft.priceType}
        onClose={() => setPickerSectionKey(null)}
        onConfirm={addProducts}
      />
    </div>
  );
}
