import { registerPayloadSchema, type RegisterPayload } from "@mangiar/shared";
import { zodResolver } from "@hookform/resolvers/zod";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { isAxiosError } from "axios";
import { useForm } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PasswordInput } from "@/components/ui/password-input";
import { useRegister, useRegistrationInvite } from "@/hooks/useAuth";
import { sanitizeUsernameHandle } from "@/lib/username";

export interface RegisterSearch {
  token?: string;
}

export const Route = createFileRoute("/_auth/register")({
  // El registro solo funciona con un link de invitación (`/register?token=…`) — ver RegistrationInvitesService.
  validateSearch: (search: Record<string, unknown>): RegisterSearch => ({
    token: typeof search["token"] === "string" && search["token"].length > 0 ? search["token"] : undefined,
  }),
  component: RegisterPage,
});

function extractErrorMessage(error: unknown, fallback: string): string {
  if (isAxiosError<{ error?: string }>(error)) {
    return error.response?.data?.error ?? fallback;
  }
  return fallback;
}

function RegisterPage() {
  const { token } = Route.useSearch();
  const invite = useRegistrationInvite(token);

  if (!token) {
    return <InviteRequired message="Para registrar tu restaurante necesitás un link de invitación." />;
  }
  if (invite.isPending) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-sm text-neutral-500">Verificando invitación...</CardContent>
      </Card>
    );
  }
  if (invite.isError || !invite.data.valid) {
    return <InviteRequired message="Esta invitación no es válida, ya se usó o está vencida." />;
  }

  return <RegisterForm inviteToken={token} invitedEmail={invite.data.email} />;
}

function InviteRequired({ message }: { message: string }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Necesitás una invitación</CardTitle>
        <CardDescription>{message}</CardDescription>
      </CardHeader>
      <CardContent>
        <p className="text-sm text-neutral-600">Escribinos para pedir una invitación nueva.</p>
        <p className="mt-4 text-center text-sm text-neutral-500">
          ¿Ya tenés cuenta?{" "}
          <Link to="/login" className="font-medium text-neutral-900 underline">
            Iniciá sesión
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}

function RegisterForm({ inviteToken, invitedEmail }: { inviteToken: string; invitedEmail: string | null }) {
  const navigate = useNavigate();
  const registerMutation = useRegister();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RegisterPayload>({
    resolver: zodResolver(registerPayloadSchema),
    defaultValues: { inviteToken, email: invitedEmail ?? "" },
  });
  const usernameField = register("username");

  const onSubmit = handleSubmit((values) => {
    registerMutation.mutate(values, {
      onSuccess: () => navigate({ to: "/" }),
    });
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Crear cuenta</CardTitle>
        <CardDescription>Registrá tu restaurante en Mangiar</CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <input type="hidden" {...register("inviteToken")} />
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="restaurantName">Nombre del restaurante</Label>
            <Input id="restaurantName" {...register("restaurantName")} />
            {errors.restaurantName && <p className="text-xs text-red-600">{errors.restaurantName.message}</p>}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="name">Nombre completo</Label>
            <Input id="name" {...register("name")} />
            {errors.name && <p className="text-xs text-red-600">{errors.name.message}</p>}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="username">Usuario</Label>
            <Input
              id="username"
              autoCapitalize="none"
              autoCorrect="off"
              {...usernameField}
              onChange={(event) => {
                event.target.value = sanitizeUsernameHandle(event.target.value);
                usernameField.onChange(event);
              }}
            />
            <p className="text-xs text-neutral-500">Se va a usar como usuario@turestaurante.com para iniciar sesión.</p>
            {errors.username && <p className="text-xs text-red-600">{errors.username.message}</p>}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              readOnly={invitedEmail !== null}
              className={invitedEmail !== null ? "bg-neutral-100 text-neutral-600" : undefined}
              {...register("email")}
            />
            {invitedEmail !== null && (
              <p className="text-xs text-neutral-500">La invitación es para este email.</p>
            )}
            {errors.email && <p className="text-xs text-red-600">{errors.email.message}</p>}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="password">Contraseña</Label>
            <PasswordInput id="password" {...register("password")} />
            {errors.password && <p className="text-xs text-red-600">{errors.password.message}</p>}
          </div>
          {registerMutation.isError && (
            <p className="text-sm text-red-600">
              {extractErrorMessage(registerMutation.error, "No se pudo crear la cuenta")}
            </p>
          )}
          <Button type="submit" disabled={registerMutation.isPending}>
            {registerMutation.isPending ? "Creando..." : "Crear cuenta"}
          </Button>
        </form>
        <p className="mt-4 text-center text-sm text-neutral-500">
          ¿Ya tenés cuenta?{" "}
          <Link to="/login" className="font-medium text-neutral-900 underline">
            Iniciá sesión
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
