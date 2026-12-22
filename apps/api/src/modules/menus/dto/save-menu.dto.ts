import { Type } from "class-transformer";
import {
  IsArray,
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsString,
  MaxLength,
  ValidateIf,
  ValidateNested,
} from "class-validator";
import { MENU_TEXT_MAX_LENGTH, MenuItemType, PriceType } from "@mangiar/shared";

/** Un elemento del grupo: un producto (`productId`) o un bloque de texto (`text`), según `type`. */
export class SaveMenuItemDto {
  @IsEnum(MenuItemType)
  type!: MenuItemType;

  @ValidateIf((item: SaveMenuItemDto) => item.type === MenuItemType.PRODUCT)
  @IsString()
  @IsNotEmpty()
  productId?: string;

  @ValidateIf((item: SaveMenuItemDto) => item.type === MenuItemType.TEXT)
  @IsString()
  @IsNotEmpty()
  @MaxLength(MENU_TEXT_MAX_LENGTH)
  text?: string;
}

export class SaveMenuSectionDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SaveMenuItemDto)
  items!: SaveMenuItemDto[];
}

/** Guardado completo desde el editor visual: reemplaza metadatos + todos los grupos/productos. El
 * orden de cada array es el orden en la carta. */
export class SaveMenuDto {
  @IsString()
  @IsNotEmpty()
  name!: string;

  @IsEnum(PriceType)
  priceType!: PriceType;

  @IsBoolean()
  isActive!: boolean;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => SaveMenuSectionDto)
  sections!: SaveMenuSectionDto[];
}
