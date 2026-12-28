import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";
import { RESTAURANT_OFFLINE_ERROR_CODE, type OfflineStatus } from "@mangiar/shared";
import { useAuthStore } from "../stores/auth.store";
import { useConnectionStore } from "../stores/connection.store";
import { useOfflineLockStore } from "../stores/offline-lock.store";

/**
 * URL de la API. En Electron puede venir definida AL EJECUTAR (modo offline: el servidor local de la
 * PC, `window.electron.runtime.apiBaseUrl`); si no, la del build (`VITE_API_URL`, la nube). Regla de
 * `mangiar-offline`: solo este archivo y `socket.ts` resuelven la URL de la API.
 */
const API_BASE_URL: string = window.electron?.runtime?.apiBaseUrl ?? import.meta.env["VITE_API_URL"] ?? "/api";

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
  (response) => {
    useConnectionStore.getState().setLost(false);
    return response;
  },
  async (error: AxiosError) => {
    // Sin respuesta del servidor (red caída, servidor apagado). Un error HTTP sí es una respuesta.
    if (!error.response && error.code !== AxiosError.ERR_CANCELED) {
      useConnectionStore.getState().setLost(true);
    } else if (error.response) {
      useConnectionStore.getState().setLost(false);
    }

    const originalRequest = error.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;

    // Modo offline: la nube bloqueó el restaurante (la PC del local tiene el control). AppShell muestra el aviso.
    const lockedBody = error.response?.data as { code?: string; details?: OfflineStatus } | undefined;
    if (error.response?.status === 423 && lockedBody?.code === RESTAURANT_OFFLINE_ERROR_CODE && lockedBody.details) {
      useOfflineLockStore.getState().lock(lockedBody.details);
    }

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
