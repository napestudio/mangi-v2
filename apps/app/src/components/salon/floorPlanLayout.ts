/**
 * Geometría del editor de plano: grilla de celdas y anti-superposición de mesas.
 *
 * Modo grilla: el plano se divide en celdas de FLOOR_PLAN_CELL_PX y cada mesa queda CENTRADA en
 * una celda (una mesa de 80px en una celda de 100px deja 10px de cada lado → 20px parejos entre
 * mesas vecinas, filas y columnas alineadas). No se snapea la esquina sino el centro, así mesas de
 * otro tamaño también quedan alineadas por su eje.
 *
 * En ambos modos dos mesas nunca pueden superponerse (tocarse borde con borde sí).
 */

export const FLOOR_PLAN_CELL_PX = 100;
/** Separación de los puntos de referencia del fondo en modo libre. */
export const FLOOR_PLAN_DOT_PX = 20;
/** Tamaño con el que el backend crea una mesa nueva (default de `Table.width/height` en Prisma). */
export const DEFAULT_TABLE_SIZE_PX = 80;

/** Paso y alcance de la búsqueda de lugar libre en modo libre (40 × 10px = hasta 400px alrededor). */
const FREE_SEARCH_STEP_PX = 10;
const FREE_SEARCH_MAX_RINGS = 40;
/** Alcance en modo grilla: hasta 15 celdas alrededor. */
const CELL_SEARCH_MAX_RINGS = 15;

export interface Point {
  x: number;
  y: number;
}

export interface LayoutRect extends Point {
  id: string;
  width: number;
  height: number;
}

/** Coordenada (esquina) que deja a un elemento de `size` centrado en la celda donde cae su centro. */
function snapAxis(value: number, size: number): number {
  const cell = Math.max(Math.floor((value + size / 2) / FLOOR_PLAN_CELL_PX), 0);
  return Math.max(Math.round(cell * FLOOR_PLAN_CELL_PX + (FLOOR_PLAN_CELL_PX - size) / 2), 0);
}

export function snapToCell(rect: LayoutRect): Point {
  return { x: snapAxis(rect.x, rect.width), y: snapAxis(rect.y, rect.height) };
}

/** Superposición estricta: compartir un borde no cuenta como superponerse. */
export function rectsOverlap(a: LayoutRect, b: LayoutRect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

export function hasCollision(rect: LayoutRect, others: LayoutRect[]): boolean {
  return others.some((other) => other.id !== rect.id && rectsOverlap(rect, other));
}

/**
 * Lugar libre más cercano a `rect` (anillos concéntricos alrededor de su posición: celdas en modo
 * grilla, pasos de 10px en modo libre). `null` si no hay nada libre dentro del alcance.
 */
export function findFreePosition(rect: LayoutRect, others: LayoutRect[], snap: boolean): Point | null {
  const step = snap ? FLOOR_PLAN_CELL_PX : FREE_SEARCH_STEP_PX;
  const maxRings = snap ? CELL_SEARCH_MAX_RINGS : FREE_SEARCH_MAX_RINGS;
  const origin = snap ? snapToCell(rect) : { x: Math.round(rect.x), y: Math.round(rect.y) };

  for (let ring = 0; ring <= maxRings; ring++) {
    let best: Point | null = null;
    let bestDistance = Number.POSITIVE_INFINITY;
    for (let dx = -ring; dx <= ring; dx++) {
      for (let dy = -ring; dy <= ring; dy++) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) !== ring) continue;
        const x = origin.x + dx * step;
        const y = origin.y + dy * step;
        if (x < 0 || y < 0) continue;
        if (hasCollision({ ...rect, x, y }, others)) continue;
        const distance = (x - rect.x) ** 2 + (y - rect.y) ** 2;
        if (distance < bestDistance) {
          best = { x, y };
          bestDistance = distance;
        }
      }
    }
    if (best) return best;
  }
  return null;
}

/**
 * Alinea todas las mesas a la grilla sin que queden superpuestas: se ubican de arriba-izquierda
 * hacia abajo-derecha; si la celda que le toca a una ya está ocupada, va a la libre más cercana.
 */
export function alignAllToGrid(rects: LayoutRect[]): LayoutRect[] {
  const placed: LayoutRect[] = [];
  const ordered = [...rects].sort((a, b) => a.y - b.y || a.x - b.x);
  for (const rect of ordered) {
    const snapped = { ...rect, ...snapToCell(rect) };
    const position = hasCollision(snapped, placed) ? (findFreePosition(snapped, placed, true) ?? snapped) : snapped;
    placed.push({ ...rect, ...position });
  }
  return placed;
}
