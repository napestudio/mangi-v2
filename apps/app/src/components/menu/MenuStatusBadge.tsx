import { cn } from "@/lib/utils";

export function MenuStatusBadge({ isActive }: { isActive: boolean }) {
  return (
    <span
      className={cn(
        "rounded-full px-2 py-0.5 text-xs font-medium",
        isActive ? "bg-emerald-100 text-emerald-800" : "bg-neutral-200 text-neutral-600",
      )}
    >
      {isActive ? "Activa" : "Inactiva"}
    </span>
  );
}
