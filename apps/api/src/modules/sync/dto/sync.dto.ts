import { Type } from "class-transformer";
import { IsInt, IsObject, IsOptional, IsString, Max, Min, MinLength } from "class-validator";

export class RegisterSyncDeviceDto {
  /** deviceId de la PC (electron-store). */
  @IsString()
  @MinLength(8)
  deviceId!: string;
}

export class SnapshotPageQueryDto {
  @IsOptional()
  @IsString()
  after?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(2000)
  limit?: number;
}

export class ChangesQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  after!: number;
}

/** Forma validada a mano en el controller: `{ [tabla]: fila[] }` y `{ [tabla]: id[] }`. */
export class UploadBatchDto {
  @IsObject()
  upserts!: Record<string, unknown>;

  @IsObject()
  deletes!: Record<string, unknown>;
}

export class UploadCompleteDto {
  @IsInt()
  @Min(0)
  upserted!: number;

  @IsInt()
  @Min(0)
  deleted!: number;
}
