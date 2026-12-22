/**
 * Almacén clave-valor efímero (con vencimiento) que usa la API para estado de corta vida:
 * revocación de refresh tokens, corte de sesiones tras un reset de contraseña y el lock de WSAA.
 *
 * Dos implementaciones (ver `kv.module.ts`): Redis en la nube y memoria en el servidor local del
 * modo offline (`REDIS_URL=memory://`). Regla de `mangiar-offline`: ningún uso nuevo puede
 * depender de algo que solo tenga Redis — si no entra en esta interfaz, no va.
 */
export abstract class KeyValueStore {
  abstract get(key: string): Promise<string | null>;
  /** Guarda (pisando lo que hubiera) con vencimiento en segundos. */
  abstract setWithTtl(key: string, value: string, ttlSeconds: number): Promise<void>;
  /** Guarda solo si la clave no existe, con vencimiento en milisegundos. Devuelve si la guardó. */
  abstract setIfAbsent(key: string, value: string, ttlMs: number): Promise<boolean>;
  /** Borra la clave solo si su valor sigue siendo `expected` (liberar un lock propio). */
  abstract compareAndDelete(key: string, expected: string): Promise<void>;
}
