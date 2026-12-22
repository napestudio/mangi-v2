import { z } from "zod";
import { MenuItemType, PriceType, ProductTag } from "../enums";

/** Largo máximo de un bloque de texto de la carta (aclaraciones). */
export const MENU_TEXT_MAX_LENGTH = 500;

// ─── Payloads (app → API) ───────────────────────────────────────────────────

export const createMenuSchema = z.object({
  name: z.string().trim().min(1),
  priceType: z.nativeEnum(PriceType),
  isActive: z.boolean().default(true),
});
export type CreateMenuPayload = z.infer<typeof createMenuSchema>;

/** Guardado completo de una carta desde el editor: metadatos + todos sus grupos y productos. El
 * orden de grupos y productos es el índice de cada array. Reemplaza el contenido anterior entero. */
export const saveMenuSchema = z.object({
  name: z.string().trim().min(1),
  priceType: z.nativeEnum(PriceType),
  isActive: z.boolean(),
  sections: z.array(
    z.object({
      name: z.string().trim().min(1),
      items: z.array(
        z.discriminatedUnion("type", [
          z.object({ type: z.literal(MenuItemType.PRODUCT), productId: z.string().min(1) }),
          z.object({ type: z.literal(MenuItemType.TEXT), text: z.string().trim().min(1).max(MENU_TEXT_MAX_LENGTH) }),
        ]),
      ),
    }),
  ),
});
export type SaveMenuPayload = z.infer<typeof saveMenuSchema>;

// ─── Respuestas autenticadas (API → app) ────────────────────────────────────

export interface MenuListItem {
  id: string;
  name: string;
  slug: string;
  isActive: boolean;
  priceType: PriceType;
  sectionCount: number;
  /** Cantidad de productos (no cuenta los bloques de texto). */
  itemCount: number;
  publicUrl: string;
  updatedAt: string;
}

export interface MenuDetailProduct {
  id: string;
  name: string;
  image: string | null;
  isActive: boolean;
  category: { id: string; name: string } | null;
  prices: { type: PriceType; price: string }[];
}

export type MenuDetailItem =
  | { id: string; type: MenuItemType.PRODUCT; product: MenuDetailProduct }
  | { id: string; type: MenuItemType.TEXT; text: string };

export interface MenuDetail extends MenuListItem {
  sections: {
    id: string;
    name: string;
    items: MenuDetailItem[];
  }[];
}

// ─── Respuestas públicas (API → apps/web, sin login) ────────────────────────

export interface PublicRestaurant {
  name: string;
  slug: string;
  logo: string | null;
  description: string | null;
  address: string | null;
  city: string | null;
  phone: string | null;
  instagram: string | null;
  primaryColor: string | null;
}

export interface PublicMenuSummary {
  name: string;
  slug: string;
}

export interface PublicMenuList {
  restaurant: PublicRestaurant;
  menus: PublicMenuSummary[];
}

export interface PublicMenuProduct {
  type: MenuItemType.PRODUCT;
  id: string;
  name: string;
  description: string | null;
  image: string | null;
  tags: ProductTag[];
  price: string;
}

export interface PublicMenuText {
  type: MenuItemType.TEXT;
  id: string;
  text: string;
}

export type PublicMenuEntry = PublicMenuProduct | PublicMenuText;

export interface PublicMenu {
  restaurant: PublicRestaurant;
  menu: {
    name: string;
    slug: string;
    priceType: PriceType;
    /** Productos y textos en el orden de la carta. */
    sections: { id: string; name: string; items: PublicMenuEntry[] }[];
  };
}
