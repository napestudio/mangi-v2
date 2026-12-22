import type { ImgHTMLAttributes } from "react";
import { cn } from "@/lib/utils";
// Incluido en el build (no la URL de Cloudinary de `BRAND_LOGO_URL`): el escritorio tiene que verse
// completo sin internet (modo offline). La web pública sí usa la URL, porque necesita internet igual.
import logoUrl from "@/assets/logo.svg";

export interface LogoProps extends Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "alt"> {}

export function Logo({ className, ...props }: LogoProps) {
  return <img src={logoUrl} alt="Mangiar" className={cn("h-8 w-auto", className)} {...props} />;
}
