import { Type } from "class-transformer";
import { ArrayMaxSize, ArrayMinSize, IsArray, IsNumber, IsString, Min, ValidateNested } from "class-validator";

export class TablePositionDto {
  @IsString()
  id!: string;

  @IsNumber()
  @Min(0)
  posX!: number;

  @IsNumber()
  @Min(0)
  posY!: number;
}

/** Guardado por lote del editor de plano (autoguardado + botón "Guardar cambios"). */
export class MoveTablesDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => TablePositionDto)
  positions!: TablePositionDto[];
}
