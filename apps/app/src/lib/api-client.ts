import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";
import { useAuthStore } from "../stores/auth.store";

const API_BASE_URL: string = import.meta.env["VITE_API_URL"] ?? "/api";

/**
 * URL absoluta de la API, para quien no puede resolver una relativa (el proceso main de Electron
 * reporta el estado de cada impresión con `fetch`). En dev sin `VITE_API_URL` queda
 * `http://localhost:5173/api`, que el proxy de Vite reenvía a la API.
 */
export function absoluteApiBaseUrl(): string {
  return new URL(API_BASE_URL, window.location.href).href.replace(/\/+$/, "");
}

export interface ApiEnvelope<T> {
  success: true;
  data: T;
}

interface RefreshResponseData {
  accessToken: string;
  refreshToken: string;
}

export const apiClient = axios.create({
  baseURL: API_BASE_URL,
  headers: { "Content-Type": "application/json" },
});

apiClient.interceptors.request.use((config) => {
  const accessToken = useAuthStore.getState().accessToken;
  if (accessToken) {
    config.headers.set("Authorization", `Bearer ${accessToken}`);
  }
  return config;
});

let refreshPromise: Promise<string | null> | null = null;

async function refreshAccessToken(): Promise<string | null> {
  const refreshToken = useAuthStore.getState().refreshToken;
  if (!refreshToken) return null;

  try {
    const { data } = await axios.post<ApiEnvelope<RefreshResponseData>>(`${API_BASE_URL}/auth/refresh`, {
      refreshToken,
    });
    useAuthStore.getState().setTokens(data.data.accessToken, data.data.refreshToken);
    return data.data.accessToken;
  } catch {
    useAuthStore.getState().clearAuth();
    return null;
  }
}

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;

    if (error.response?.status === 401 && originalRequest && !originalRequest._retry) {
      originalRequest._retry = true;
      refreshPromise ??= refreshAccessToken().finally(() => {
        refreshPromise = null;
      });
      const newAccessToken = await refreshPromise;
      if (newAccessToken) {
        originalRequest.headers.set("Authorization", `Bearer ${newAccessToken}`);
        return apiClient(originalRequest);
      }
    }
    return Promise.reject(error);
  },
);
