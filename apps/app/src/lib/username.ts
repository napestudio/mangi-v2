/** Minúsculas, solo letras y números — nada de espacios, acentos ni símbolos. */
export function sanitizeUsernameHandle(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}
