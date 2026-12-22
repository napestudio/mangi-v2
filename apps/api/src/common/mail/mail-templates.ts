import type { MailMessage } from "./mail.service";

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function layout(title: string, paragraphs: string[], cta: { label: string; url: string }, footer: string): string {
  const body = paragraphs.map((p) => `<p style="margin:0 0 16px;line-height:1.5">${p}</p>`).join("");
  const url = escapeHtml(cta.url);
  return `<!doctype html>
<html lang="es"><body style="margin:0;padding:24px;background:#f5f5f5;font-family:Arial,Helvetica,sans-serif;color:#171717">
  <div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:8px;padding:32px">
    <h1 style="margin:0 0 24px;font-size:20px">${escapeHtml(title)}</h1>
    ${body}
    <p style="margin:24px 0"><a href="${url}" style="display:inline-block;background:#171717;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:6px">${escapeHtml(cta.label)}</a></p>
    <p style="margin:0 0 8px;font-size:12px;color:#737373">Si el botón no funciona, copiá este link en tu navegador:</p>
    <p style="margin:0 0 24px;font-size:12px;word-break:break-all"><a href="${url}" style="color:#525252">${url}</a></p>
    <p style="margin:0;font-size:12px;color:#737373">${escapeHtml(footer)}</p>
  </div>
</body></html>`;
}

export function registrationInviteMail(to: string, link: string, expiresAt: Date): MailMessage {
  const expires = expiresAt.toLocaleDateString("es-AR", { day: "numeric", month: "long", year: "numeric" });
  return {
    to,
    subject: "Tu invitación a Mangiar",
    html: layout(
      "Te invitaron a Mangiar",
      [
        "Con este link podés registrar tu restaurante y crear tu usuario administrador.",
        `El link es de un solo uso y vence el ${escapeHtml(expires)}.`,
      ],
      { label: "Registrar mi restaurante", url: link },
      "Si no esperabas esta invitación, podés ignorar este mail.",
    ),
    text: `Te invitaron a Mangiar.\n\nRegistrá tu restaurante con este link (un solo uso, vence el ${expires}):\n${link}\n\nSi no esperabas esta invitación, ignorá este mail.`,
  };
}

export function passwordResetMail(to: string, name: string, link: string): MailMessage {
  return {
    to,
    subject: "Restablecer tu contraseña de Mangiar",
    html: layout(
      "Restablecer contraseña",
      [
        `Hola ${escapeHtml(name)}, recibimos un pedido para restablecer tu contraseña.`,
        "El link vence en 1 hora y se puede usar una sola vez.",
      ],
      { label: "Elegir una contraseña nueva", url: link },
      "Si no lo pediste vos, ignorá este mail: tu contraseña actual sigue funcionando.",
    ),
    text: `Hola ${name}, recibimos un pedido para restablecer tu contraseña de Mangiar.\n\nElegí una nueva con este link (vence en 1 hora, un solo uso):\n${link}\n\nSi no lo pediste vos, ignorá este mail.`,
  };
}
