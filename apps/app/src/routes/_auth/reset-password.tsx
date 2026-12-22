import { resetPasswordPayloadSchema } from "@mangiar/shared";
import { zodResolver } from "@hookform/resolvers/zod";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { isAxiosError } from "axios";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { useResetPassword } from "@/hooks/useAuth";

export interface ResetPasswordSearch {
  token?: string;
}

export const Route = createFileRoute("/_auth/reset-password")({
  // Se llega desde el link del mail de "olvidé mi contraseña" (`/reset-password?token=…`).
  validateSearch: (search: Record<string, unknown>): ResetPasswordSearch => ({
    token: typeof search["token"] === "string" && search["token"].length > 0 ? search["token"] : undefined,
  }),
  component: ResetPasswordPage,
});

const resetPasswordFormSchema = z
  .object({
    password: resetPasswordPayloadSchema.shape.password,
    confirmPassword: z.string(),
  })
  .refine((values) => values.password === values.confirmPassword, {
    message: "Las contraseñas no coinciden",
    path: ["confirmPassword"],
  });
type ResetPasswordForm = z.infer<typeof resetPasswordFormSchema>;

function extractErrorMessage(error: unknown, fallback: string): string {
  if (isAxiosError<{ error?: string }>(error)) {
    if (error.response?.status === 429) return "Demasiados intentos. Esperá un minuto y probá de nuevo.";
    return error.response?.data?.error ?? fallback;
  }
  return fallback;
}

function ResetPasswordPage() {
  const { token } = Route.useSearch();
  const navigate = useNavigate();
  const resetPassword = useResetPassword();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<ResetPasswordForm>({ resolver: zodResolver(resetPasswordFormSchema) });

  if (!token) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Link inválido</CardTitle>
          <CardDescription>Este link para restablecer la contraseña está incompleto.</CardDescription>
        </CardHeader>
        <CardContent>
          <Link to="/forgot-password" className="text-sm font-medium text-neutral-900 underline">
            Pedir un link nuevo
          </Link>
        </CardContent>
      </Card>
    );
  }

  const onSubmit = handleSubmit((values) => {
    resetPassword.mutate({ token, password: values.password });
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Elegí una contraseña nueva</CardTitle>
        <CardDescription>Al guardarla se cierran todas tus sesiones abiertas</CardDescription>
      </CardHeader>
      <CardContent>
        {resetPassword.isSuccess ? (
          <div className="flex flex-col gap-4">
            <p className="text-sm text-neutral-600">Listo, tu contraseña se cambió. Ya podés iniciar sesión.</p>
            <Button type="button" onClick={() => void navigate({ to: "/login" })}>
              Iniciar sesión
            </Button>
          </div>
        ) : (
          <form className="flex flex-col gap-4" onSubmit={onSubmit}>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="password">Contraseña nueva</Label>
              <PasswordInput id="password" autoComplete="new-password" {...register("password")} />
              {errors.password && <p className="text-xs text-red-600">{errors.password.message}</p>}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="confirmPassword">Repetir contraseña</Label>
              <PasswordInput id="confirmPassword" autoComplete="new-password" {...register("confirmPassword")} />
              {errors.confirmPassword && <p className="text-xs text-red-600">{errors.confirmPassword.message}</p>}
            </div>
            {resetPassword.isError && (
              <div className="flex flex-col gap-1">
                <p className="text-sm text-red-600">
                  {extractErrorMessage(resetPassword.error, "No se pudo cambiar la contraseña")}
                </p>
                <Link to="/forgot-password" className="text-sm font-medium text-neutral-900 underline">
                  Pedir un link nuevo
                </Link>
              </div>
            )}
            <Button type="submit" disabled={resetPassword.isPending}>
              {resetPassword.isPending ? "Guardando..." : "Guardar contraseña"}
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
