import type {
  AuthResponse,
  ForgotPasswordPayload,
  LoginPayload,
  RegisterPayload,
  RegistrationInviteStatus,
  ResetPasswordPayload,
} from "@mangiar/shared";
import { useMutation, useQuery, type UseMutationResult, type UseQueryResult } from "@tanstack/react-query";
import { useShallow } from "zustand/react/shallow";
import { apiClient, type ApiEnvelope } from "../lib/api-client";
import { useAuthStore } from "../stores/auth.store";

export function useLogin(): UseMutationResult<AuthResponse, Error, LoginPayload> {
  const setAuth = useAuthStore((state) => state.setAuth);
  return useMutation({
    mutationFn: async (payload: LoginPayload) => {
      const { data } = await apiClient.post<ApiEnvelope<AuthResponse>>("/auth/login", payload);
      return data.data;
    },
    onSuccess: setAuth,
  });
}

export function useRegister(): UseMutationResult<AuthResponse, Error, RegisterPayload> {
  const setAuth = useAuthStore((state) => state.setAuth);
  return useMutation({
    mutationFn: async (payload: RegisterPayload) => {
      const { data } = await apiClient.post<ApiEnvelope<AuthResponse>>("/auth/register", payload);
      return data.data;
    },
    onSuccess: setAuth,
  });
}

/** Valida el token de `/register?token=…` antes de mostrar el formulario. */
export function useRegistrationInvite(token: string | undefined): UseQueryResult<RegistrationInviteStatus> {
  return useQuery({
    queryKey: ["registration-invite", token],
    queryFn: async () => {
      const { data } = await apiClient.get<ApiEnvelope<RegistrationInviteStatus>>(
        `/auth/invites/${encodeURIComponent(token ?? "")}`,
      );
      return data.data;
    },
    enabled: Boolean(token),
    retry: false,
    staleTime: Infinity,
  });
}

export function useForgotPassword(): UseMutationResult<void, Error, ForgotPasswordPayload> {
  return useMutation({
    mutationFn: async (payload: ForgotPasswordPayload) => {
      await apiClient.post("/auth/forgot-password", payload);
    },
  });
}

export function useResetPassword(): UseMutationResult<void, Error, ResetPasswordPayload> {
  return useMutation({
    mutationFn: async (payload: ResetPasswordPayload) => {
      await apiClient.post("/auth/reset-password", payload);
    },
  });
}

export function useLogout(): UseMutationResult<void, Error, void> {
  const refreshToken = useAuthStore((state) => state.refreshToken);
  const clearAuth = useAuthStore((state) => state.clearAuth);
  return useMutation({
    mutationFn: async () => {
      if (refreshToken) {
        await apiClient.post("/auth/logout", { refreshToken });
      }
    },
    onSettled: () => clearAuth(),
  });
}

interface CurrentUser {
  user: AuthResponse["user"] | null;
  restaurant: AuthResponse["restaurant"] | null;
  isAuthenticated: boolean;
}

export function useCurrentUser(): CurrentUser {
  return useAuthStore(
    useShallow((state) => ({
      user: state.user,
      restaurant: state.restaurant,
      isAuthenticated: Boolean(state.accessToken),
    })),
  );
}
