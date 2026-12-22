import { IsEmail, IsOptional, IsString, Matches, MinLength } from "class-validator";
import type { RestaurantType } from "@mangiar/shared";

export class RegisterDto {
  @IsString()
  @MinLength(2)
  restaurantName!: string;

  @IsOptional()
  @IsString()
  @Matches(/^[a-z0-9-]+$/, { message: "slug must be lowercase alphanumeric with dashes" })
  slug?: string;

  @IsOptional()
  @IsString()
  restaurantType?: RestaurantType;

  @IsString()
  @MinLength(2)
  name!: string;

  @IsString()
  @MinLength(3)
  @Matches(/^[a-z0-9]+$/, { message: "El usuario solo puede tener letras y números, sin espacios ni símbolos" })
  username!: string;

  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(8, { message: "La contraseña debe tener al menos 8 caracteres" })
  password!: string;

  /** Token del link de invitación — ver `RegistrationInvitesService`. */
  @IsString()
  @MinLength(1, { message: "Falta la invitación" })
  inviteToken!: string;
}
