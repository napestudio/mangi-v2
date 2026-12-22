import { MenuItemType, type MenuDetail, type PriceType, type SaveMenuPayload } from "@mangiar/shared";

/** Producto tal como lo devuelve `GET /products` (solo lo que usa el editor de cartas). */
export interface MenuProductOption {
  id: string;
  name: string;
  image: string | null;
  isActive: boolean;
  categoryId: string | null;
  category: { id: string; name: string } | null;
  prices: { type: PriceType; price: string }[];
}

/** Elemento de un grupo: un producto o un bloque de texto (aclaración). Ambos se arrastran igual.
 * `key` es un id local estable para DnD (un producto puede estar en dos grupos distintos). */
export type DraftItem =
  | { key: string; type: MenuItemType.PRODUCT; productId: string }
  | { key: string; type: MenuItemType.TEXT; text: string };

export interface DraftSection {
  key: string;
  name: string;
  items: DraftItem[];
}

export interface MenuDraft {
  name: string;
  isActive: boolean;
  priceType: PriceType;
  sections: DraftSection[];
}

export const GROUP_PREFIX = "group:";
export const ITEM_PREFIX = "item:";
export const LIST_PREFIX = "list:";

export function newKey(): string {
  return crypto.randomUUID();
}

export function draftFromDetail(menu: MenuDetail): MenuDraft {
  return {
    name: menu.name,
    isActive: menu.isActive,
    priceType: menu.priceType,
    sections: menu.sections.map((section) => ({
      key: newKey(),
      name: section.name,
      items: section.items.map((item): DraftItem =>
        item.type === MenuItemType.TEXT
          ? { key: newKey(), type: MenuItemType.TEXT, text: item.text }
          : { key: newKey(), type: MenuItemType.PRODUCT, productId: item.product.id },
      ),
    })),
  };
}

export function draftToPayload(draft: MenuDraft): SaveMenuPayload {
  return {
    name: draft.name.trim(),
    isActive: draft.isActive,
    priceType: draft.priceType,
    sections: draft.sections.map((section) => ({
      name: section.name.trim(),
      items: section.items.map((item) =>
        item.type === MenuItemType.TEXT
          ? { type: MenuItemType.TEXT, text: item.text.trim() }
          : { type: MenuItemType.PRODUCT, productId: item.productId },
      ),
    })),
  };
}

/** Comparación para "cambios sin guardar": ignora las keys locales de DnD. */
export function sameDraft(a: MenuDraft, b: MenuDraft): boolean {
  return JSON.stringify(draftToPayload(a)) === JSON.stringify(draftToPayload(b));
}

export function priceFor(product: MenuProductOption | undefined, priceType: PriceType): string | null {
  return product?.prices.find((price) => price.type === priceType)?.price ?? null;
}

export function productIdsOf(items: DraftItem[]): Set<string> {
  return new Set(items.flatMap((item) => (item.type === MenuItemType.PRODUCT ? [item.productId] : [])));
}
