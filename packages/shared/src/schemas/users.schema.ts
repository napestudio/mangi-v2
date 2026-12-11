import { z } from "zod";
import { UserRole } from "../enums";

export const staffRosterItemSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  username: z.string(),
  role: z.nativeEnum(UserRole),
});
export type StaffRosterItem = z.infer<typeof staffRosterItemSchema>;

export const ASSIGNABLE_USER_ROLES = [UserRole.MANAGER, UserRole.WAITER] as const;

export const userListItemSchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  username: z.string(),
  email: z.string().email(),
  role: z.nativeEnum(UserRole),
  isActive: z.boolean(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
});
export type UserListItem = z.infer<typeof userListItemSchema>;
