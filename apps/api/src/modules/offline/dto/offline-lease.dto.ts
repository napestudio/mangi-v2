import { IsString, MinLength } from "class-validator";

export class OfflineLeaseDto {
  /** deviceId de la PC (electron-store, `store.deviceId`). */
  @IsString()
  @MinLength(8)
  deviceId!: string;
}
