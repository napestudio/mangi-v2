import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

interface SidePanelProps {
  open: boolean;
  onClose: () => void;
  title?: ReactNode;
  children?: ReactNode;
  className?: string;
  /** Overrides the default scrolling content wrapper — pass a non-scrolling flex column when the
   * content itself manages its own scroll region (ej. para fijar un total/botón al fondo). */
  bodyClassName?: string;
}

export function SidePanel({ open, onClose, title, children, className, bodyClassName }: SidePanelProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  // "Latest ref" para `onClose`: la mayoría de los callers pasan una función nueva en cada render
  // (ej. `panel.close` de `useSidePanel`, que no está memoizada). Si `onClose` fuera dependencia del
  // effect de abajo, cada tecleo en un input dentro del panel re-dispara el effect y `.focus()` le
  // roba el foco al input — bug real, no hipotético (reportado al tipear en el form de alta de
  // productos). Depender solo de `open` evita eso sin tener que tocar cada pantalla que usa SidePanel.
  // Se actualiza en un layout effect (no durante el render): corre antes que cualquier keydown.
  const onCloseRef = useRef(onClose);
  useLayoutEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    if (!open) return;

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onCloseRef.current();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    panelRef.current?.focus();

    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [open]);

  if (!open) return null;

  return createPortal(
    <div className="fixed inset-0 z-50">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        tabIndex={-1}
        className={cn(
          "absolute right-0 top-0 flex h-full w-full max-w-md flex-col bg-white shadow-xl outline-none",
          className,
        )}
      >
        <div className="flex shrink-0 items-center justify-between border-b border-neutral-200 px-6 py-4">
          <div className="text-lg font-semibold text-neutral-900">{title}</div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="rounded-md p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className={bodyClassName ?? "flex-1 overflow-y-auto px-6 py-4"}>{children}</div>
      </div>
    </div>,
    document.body,
  );
}

export function useSidePanel<T>() {
  const [selected, setSelected] = useState<T | null>(null);

  return {
    isOpen: selected !== null,
    selected,
    open: (row: T) => setSelected(row),
    close: () => setSelected(null),
  };
}
