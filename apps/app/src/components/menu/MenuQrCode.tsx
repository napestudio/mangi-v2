import { useEffect, useState } from "react";
import { Check, Copy, Download, ExternalLink } from "lucide-react";
import QRCode from "qrcode";
import { Button } from "@/components/ui/button";

interface MenuQrCodeProps {
  /** URL pública de la carta (la arma la API con `PUBLIC_WEB_URL`, nunca `window.location`: en
   * Electron el origen es `app://mangiar`, que no sirve para un QR). */
  url: string;
  /** Base del nombre del PNG descargado. */
  fileName: string;
}

const QR_OPTIONS = { errorCorrectionLevel: "M", margin: 1, color: { dark: "#171717", light: "#ffffff" } } as const;

export function MenuQrCode({ url, fileName }: MenuQrCodeProps) {
  const [svg, setSvg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void QRCode.toString(url, { ...QR_OPTIONS, type: "svg" }).then((markup) => {
      if (!cancelled) setSvg(markup);
    });
    return () => {
      cancelled = true;
    };
  }, [url]);

  async function download() {
    // PNG grande (1024 px) para que se imprima nítido en mesas/carteles.
    const dataUrl = await QRCode.toDataURL(url, { ...QR_OPTIONS, width: 1024 });
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = `qr-${fileName}.png`;
    link.click();
  }

  async function copy() {
    await navigator.clipboard.writeText(url);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  function open() {
    if (window.electron?.shell) {
      void window.electron.shell.openExternal(url);
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  }

  return (
    <div className="flex flex-col items-center gap-3 rounded-lg border border-neutral-200 bg-white p-4">
      <div
        className="aspect-square w-48 [&>svg]:h-full [&>svg]:w-full"
        role="img"
        aria-label="Código QR de la carta"
        // El SVG lo genera la librería `qrcode` a partir de la URL — no hay contenido del usuario sin escapar.
        dangerouslySetInnerHTML={svg ? { __html: svg } : undefined}
      />
      <p className="w-full break-all text-center text-xs text-neutral-500">{url}</p>
      <div className="flex w-full flex-wrap justify-center gap-2">
        <Button size="sm" variant="outline" onClick={() => void download()}>
          <Download className="h-4 w-4" /> Descargar QR
        </Button>
        <Button size="sm" variant="outline" onClick={() => void copy()}>
          {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copied ? "Copiado" : "Copiar link"}
        </Button>
        <Button size="sm" variant="ghost" onClick={open}>
          <ExternalLink className="h-4 w-4" /> Abrir
        </Button>
      </div>
    </div>
  );
}
