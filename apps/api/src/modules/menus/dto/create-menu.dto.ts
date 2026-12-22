import { IsBoolean, IsEnum, IsNotEmpty, IsOptional, IsString } from "class-validator";
import { PriceType } from "@mangiar/shared";

export class CreateMenuDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsEnum(PriceType)
  priceType!: PriceType;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;
}
