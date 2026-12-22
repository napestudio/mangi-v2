export const BRAND_LOGO_URL =
  "https://res.cloudinary.com/dztzomvin/image/upload/v1773611104/logo_repmwv.svg";

/**
 * Slugs de restaurante que no se pueden registrar porque chocan (o van a chocar) con rutas propias
 * de la web pública (`apps/web`: `/<slug>/carta`, la home de venta, etc.). Agregar acá toda ruta
 * de primer nivel nueva de la web ANTES de crearla.
 */
export const RESERVED_SLUGS: readonly string[] = [
  "api",
  "app",
  "admin",
  "assets",
  "_astro",
  "carta",
  "cartas",
  "pedidos",
  "reservas",
  "login",
  "registro",
  "register",
  "precios",
  "planes",
  "blog",
  "ayuda",
  "soporte",
  "contacto",
  "legal",
  "terminos",
  "privacidad",
  "downloads",
  "descargas",
  "static",
  "public",
  "www",
  "mangiar",
  "404",
];
