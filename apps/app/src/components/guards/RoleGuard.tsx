import type { UserRole } from "@mangiar/shared";
import type { ReactNode } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useRole } from "@/hooks/useRole";

interface RoleGuardProps {
  roles: UserRole[];
  children: ReactNode;
}

export function RoleGuard({ roles, children }: RoleGuardProps) {
  const { hasRole } = useRole();
  if (!hasRole(...roles)) {
    return (
      <Card className="mx-auto mt-12 max-w-md">
        <CardHeader>
          <CardTitle>No tenés permisos</CardTitle>
          <CardDescription>No tenés permisos para acceder a esta sección.</CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-neutral-500">Pedile a un Admin que te dé acceso si lo necesitás.</p>
        </CardContent>
      </Card>
    );
  }
  return <>{children}</>;
}
