import { UnitType, VolumeUnit, WeightUnit } from "@mangiar/shared";

/** Labels y abreviaturas de unidades en español, compartidos por Productos, Ingredientes y Stock.
 * Si se agrega una unidad al enum, agregarla acá (si no se muestra el valor crudo en inglés). */
export const WEIGHT_UNIT_LABELS: Record<WeightUnit, string> = {
  [WeightUnit.KILOGRAM]: "Kilogramo",
  [WeightUnit.GRAM]: "Gramo",
  [WeightUnit.POUND]: "Libra",
  [WeightUnit.OUNCE]: "Onza",
};

export const VOLUME_UNIT_LABELS: Record<VolumeUnit, string> = {
  [VolumeUnit.LITER]: "Litro",
  [VolumeUnit.MILLILITER]: "Mililitro",
  [VolumeUnit.GALLON]: "Galón",
  [VolumeUnit.FLUID_OUNCE]: "Onza líquida",
};

const WEIGHT_UNIT_ABBR: Record<WeightUnit, string> = {
  [WeightUnit.KILOGRAM]: "kg",
  [WeightUnit.GRAM]: "g",
  [WeightUnit.POUND]: "lb",
  [WeightUnit.OUNCE]: "oz",
};

const VOLUME_UNIT_ABBR: Record<VolumeUnit, string> = {
  [VolumeUnit.LITER]: "L",
  [VolumeUnit.MILLILITER]: "mL",
  [VolumeUnit.GALLON]: "gal",
  [VolumeUnit.FLUID_OUNCE]: "oz líq.",
};

export interface UnitInfo {
  unitType: UnitType;
  weightUnit: WeightUnit | null;
  volumeUnit: VolumeUnit | null;
}

/** "kg", "L", "u." — para columnas de tabla. */
export function unitAbbr(item: UnitInfo): string {
  if (item.unitType === UnitType.WEIGHT && item.weightUnit) return WEIGHT_UNIT_ABBR[item.weightUnit];
  if (item.unitType === UnitType.VOLUME && item.volumeUnit) return VOLUME_UNIT_ABBR[item.volumeUnit];
  return "u.";
}

/** "Kilogramo", "Litro", "unidades" — para textos de detalle. */
export function unitLabel(item: UnitInfo): string {
  if (item.unitType === UnitType.WEIGHT && item.weightUnit) return WEIGHT_UNIT_LABELS[item.weightUnit];
  if (item.unitType === UnitType.VOLUME && item.volumeUnit) return VOLUME_UNIT_LABELS[item.volumeUnit];
  return "unidades";
}

/** Cantidades de stock en formato argentino sin ceros de relleno del Decimal (`"12.500"` → `"12,5"`). */
export function formatQuantity(value: string | number): string {
  return new Intl.NumberFormat("es-AR", { maximumFractionDigits: 3 }).format(Number(value));
}

export type StockLevel = "out" | "low" | "ok";

/** `out` si no queda nada, `low` si está en o por debajo del mínimo configurado. */
export function stockLevel(stock: string | number, minStock: string | number | null): StockLevel {
  const current = Number(stock);
  if (current <= 0) return "out";
  if (minStock !== null && minStock !== "" && current <= Number(minStock)) return "low";
  return "ok";
}
