// La implementación vive en `@mangiar/shared` (la usa también `apps/web`); este re-export mantiene
// los imports existentes (`@/lib/currency`) sin cambios.
export { formatPrice } from "@mangiar/shared";
