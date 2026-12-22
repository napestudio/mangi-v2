import { forgotPasswordPayloadSchema, type ForgotPasswordPayload } from "@mangiar/shared";
import { zodResolver } from "@hookform/resolvers/zod";
import { createFileRoute, Link } from "@tanstack/react-router";
import { isAxiosError } from "axios";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useForgotPassword } from "@/hooks/useAuth";

export const Route = createFileRoute("/_auth/forgot-password")({
  component: ForgotPasswordPage,
});

function extractErrorMessage(error: unknown, fallback: string): string {
  if (isAxiosError<{ error?: string }>(error)) {
    if (error.response?.status === 429) return "Demasiados intentos. Esperá un minuto y probá de nuevo.";
    return error.response?.data?.error ?? fallback;
  }
  return fallback;
}

function ForgotPasswordPage() {
  const forgotPassword = useForgotPassword();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ForgotPasswordPayload>({ resolver: zodResolver(forgotPasswordPayloadSchema) });

  const onSubmit = handleSubmit((values) => {
    forgotPassword.mutate(values);
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Recuperar contraseña</CardTitle>
        <CardDescription>Te enviamos un link para elegir una contraseña nueva</CardDescription>
      </CardHeader>
      <CardContent>
        {forgotPassword.isSuccess ? (
          <p className="text-sm text-neutral-600">
            Si el email corresponde a una cuenta activa, en unos minutos te llega un link para restablecer tu
            contraseña. Vence en 1 hora. Revisá también la carpeta de spam.
          </p>
        ) : (
          <form className="flex flex-col gap-4" onSubmit={onSubmit}>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="email">Email</Label>
              <Input id="email" type="email" autoComplete="email" {...register("email")} />
              {errors.email && <p className="text-xs text-red-600">{errors.email.message}</p>}
            </div>
            {forgotPassword.isError && (
              <p className="text-sm text-red-600">
                {extractErrorMessage(forgotPassword.error, "No se pudo enviar el pedido. Probá de nuevo.")}
              </p>
            )}
            <Button type="submit" disabled={forgotPassword.isPending}>
              {forgotPassword.isPending ? "Enviando..." : "Enviar link"}
            </Button>
          </form>
        )}
        <p className="mt-4 text-center text-sm text-neutral-500">
          <Link to="/login" className="font-medium text-neutral-900 underline">
            Volver a iniciar sesión
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
