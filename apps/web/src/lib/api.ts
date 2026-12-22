import { API_URL } from "astro:env/server";

interface ApiEnvelope<T> {
  success: boolean;
  data: T;
}

export class ApiNotFoundError extends Error {}

/**
 * GET contra la API desde el servidor (SSR). Reenvía la IP real del visitante en
 * `X-Forwarded-For`: la API limita los endpoints públicos por IP y, sin esto, todas las visitas a la
 * web contarían como una sola IP (la del contenedor de `apps/web`).
 */
export async function apiGet<T>(path: string, clientAddress: string | undefined): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json" };
  if (clientAddress) headers["X-Forwarded-For"] = clientAddress;

  const response = await fetch(`${API_URL.replace(/\/+$/, "")}${path}`, { headers });
  if (response.status === 404) throw new ApiNotFoundError(path);
  if (!response.ok) throw new Error(`API ${response.status} en ${path}`);
  const body = (await response.json()) as ApiEnvelope<T>;
  return body.data;
}

/** `Astro.clientAddress` tira si el adapter no puede resolverla; para la API es opcional. */
export function safeClientAddress(getter: () => string): string | undefined {
  try {
    return getter();
  } catch {
    return undefined;
  }
}

/** Solo acepta colores hex (`#abc` / `#aabbcc`) para inyectarlos en CSS sin riesgo. */
export function safeHexColor(value: string | null): string | null {
  return value && /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i.test(value) ? value : null;
}
