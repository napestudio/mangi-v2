import { z } from "zod";
import { Module, RestaurantType, UserRole } from "../enums";

export const registerPayloadSchema = z.object({
  restaurantName: z.string().min(2, "El nombre del restaurante debe tener al menos 2 caracteres"),
  slug: z
    .string()
    .min(2)
    .regex(/^[a-z0-9-]+$/, "slug must be lowercase alphanumeric with dashes")
    .optional(),
  restaurantType: z.nativeEnum(RestaurantType).optional(),
  name: z.string().min(2, "El nombre debe tener al menos 2 caracteres"),
  username: z
    .string()
    .min(3, "El usuario debe tener al menos 3 caracteres")
    .regex(/^[a-z0-9]+$/, "El usuario solo puede tener letras y números, sin espacios ni símbolos"),
  email: z.string().email("Ingresá un email válido"),
  password: z.string().min(8, "La contraseña debe tener al menos 8 caracteres"),
  /** Token del link de invitación (`/register?token=…`). Sin invitación válida no hay registro. */
  inviteToken: z.string().min(1, "Falta la invitación"),
});
export type RegisterPayload = z.infer<typeof registerPayloadSchema>;

/** Respuesta de `GET /auth/invites/:token`. */
export const registrationInviteStatusSchema = z.object({
  valid: z.boolean(),
  /** Si la invitación está atada a un email, el formulario lo precarga y lo deja fijo. */
  email: z.string().nullable(),
});
export type RegistrationInviteStatus = z.infer<typeof registrationInviteStatusSchema>;

export const forgotPasswordPayloadSchema = z.object({
  email: z.string().email("Ingresá un email válido"),
});
export type ForgotPasswordPayload = z.infer<typeof forgotPasswordPayloadSchema>;

export const resetPasswordPayloadSchema = z.object({
  token: z.string().min(1),
  password: z.string().min(8, "La contraseña debe tener al menos 8 caracteres"),
});
export type ResetPasswordPayload = z.infer<typeof resetPasswordPayloadSchema>;

export const loginPayloadSchema = z.object({
  usernameOrEmail: z.string().min(1),
  password: z.string().min(1),
  deviceId: z.string().optional(),
});
export type LoginPayload = z.infer<typeof loginPayloadSchema>;

export const refreshPayloadSchema = z.object({
  refreshToken: z.string().min(1),
});
export type RefreshPayload = z.infer<typeof refreshPayloadSchema>;

export const logoutPayloadSchema = z.object({
  refreshToken: z.string().min(1),
});
export type LogoutPayload = z.infer<typeof logoutPayloadSchema>;

export const authUserSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  username: z.string(),
  email: z.string().email(),
  role: z.nativeEnum(UserRole),
  restaurantId: z.string().nullable(),
});
export type AuthUser = z.infer<typeof authUserSchema>;

export const authRestaurantSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  type: z.nativeEnum(RestaurantType),
});
export type AuthRestaurant = z.infer<typeof authRestaurantSchema>;

export const authResponseSchema = z.object({
  accessToken: z.string(),
  refreshToken: z.string(),
  user: authUserSchema,
  restaurant: authRestaurantSchema,
  activeModules: z.array(z.nativeEnum(Module)),
});
export type AuthResponse = z.infer<typeof authResponseSchema>;
