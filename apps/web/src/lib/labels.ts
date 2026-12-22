import { ProductTag } from "@mangiar/shared";

// Mismos textos que `apps/app/src/lib/labels.ts` (no se importa entre apps).
export const PRODUCT_TAG_LABELS: Record<ProductTag, string> = {
  [ProductTag.SPICY]: "Picante",
  [ProductTag.VEGAN]: "Vegano",
  [ProductTag.VEGETARIAN]: "Vegetariano",
  [ProductTag.GLUTEN_FREE]: "Sin gluten",
  [ProductTag.DAIRY_FREE]: "Sin lácteos",
  [ProductTag.NUT_FREE]: "Sin frutos secos",
  [ProductTag.NEW]: "Nuevo",
  [ProductTag.POPULAR]: "Popular",
};
