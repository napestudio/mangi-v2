import { loginPayloadSchema, type LoginPayload } from "@mangiar/shared";
import { zodResolver } from "@hookform/resolvers/zod";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { isAxiosError } from "axios";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { useLogin } from "@/hooks/useAuth";

export const Route = createFileRoute("/_auth/login")({
  component: LoginPage,
});

function loginErrorMessage(error: unknown): string {
  if (isAxiosError(error) && error.response?.status === 429) {
    return "Demasiados intentos. Esperá un minuto y probá de nuevo.";
  }
  if (isAxiosError(error) && !error.response) {
    return "No se pudo conectar con el servidor. Revisá la conexión a internet.";
  }
  return "Credenciales inválidas";
}

// El registro no se linkea desde acá a propósito: solo se llega con un link de invitación (/register?token=…).
function LoginPage() {
  const navigate = useNavigate();
  const login = useLogin();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<LoginPayload>({ resolver: zodResolver(loginPayloadSchema) });

  const onSubmit = handleSubmit((values) => {
    login.mutate(values, {
      onSuccess: () => navigate({ to: "/" }),
    });
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Iniciar sesión</CardTitle>
        <CardDescription>Ingresá a tu cuenta de Mangiar</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="usernameOrEmail">Usuario o email</Label>
            <Input id="usernameOrEmail" {...register("usernameOrEmail")} />
            {errors.usernameOrEmail && <p className="text-xs text-red-600">{errors.usernameOrEmail.message}</p>}
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="password">Contraseña</Label>
              <Link to="/forgot-password" className="text-xs text-neutral-500 underline">
                ¿Olvidaste tu contraseña?
              </Link>
            </div>
            <PasswordInput id="password" {...register("password")} />
            {errors.password && <p className="text-xs text-red-600">{errors.password.message}</p>}
          </div>
          {login.isError && <p className="text-sm text-red-600">{loginErrorMessage(login.error)}</p>}
          <Button type="submit" disabled={login.isPending}>
            {login.isPending ? "Ingresando..." : "Ingresar"}
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
