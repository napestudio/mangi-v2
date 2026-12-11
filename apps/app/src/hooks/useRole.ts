import type { UserRole } from "@mangiar/shared";
import { useAuthStore } from "../stores/auth.store";

interface UseRoleResult {
  role: UserRole | null;
  hasRole: (...roles: UserRole[]) => boolean;
}

export function useRole(): UseRoleResult {
  const role = useAuthStore((state) => state.user?.role ?? null);
  return {
    role,
    hasRole: (...roles) => role !== null && roles.includes(role),
  };
}
