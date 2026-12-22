import { BadRequestException, Injectable, Logger } from "@nestjs/common";
import type { FiscalConfiguration as PrismaFiscalConfiguration } from "../../../generated/prisma/client";
import { SecretBoxService } from "../../common/crypto/secret-box.service";
import { PrismaService } from "../../prisma/prisma.service";
import type { UpdateFiscalConfigDto } from "./dto/update-fiscal-config.dto";

@Injectable()
export class FiscalConfigService {
  private readonly logger = new Logger(FiscalConfigService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly secretBox: SecretBoxService,
  ) {}

  async findMine(restaurantId: string) {
    const config = await this.prisma.fiscalConfiguration.findUnique({ where: { restaurantId } });
    return config ? this.toPublicView(config) : null;
  }

  async update(restaurantId: string, dto: UpdateFiscalConfigDto) {
    const existing = await this.prisma.fiscalConfiguration.findUnique({ where: { restaurantId } });

    if (!existing) {
      if (!dto.cuit || !dto.businessName || !dto.certificate || !dto.privateKey || !dto.salesPointNumber) {
        throw new BadRequestException(
          "cuit, businessName, certificate, privateKey and salesPointNumber are required to set up fiscal configuration",
        );
      }
      const created = await this.prisma.fiscalConfiguration.create({
        data: {
          restaurantId,
          cuit: dto.cuit,
          businessName: dto.businessName,
          certificate: this.secretBox.encrypt(dto.certificate),
          privateKey: this.secretBox.encrypt(dto.privateKey),
          salesPointNumber: dto.salesPointNumber,
          issuerCondition: dto.issuerCondition,
          environment: dto.environment,
          autoIssue: dto.autoIssue,
        },
      });
      return this.toPublicView(created);
    }

    // El token WSAA cacheado pertenece al par CUIT+certificado+ambiente que lo pidió: si cambia
    // cualquiera de los tres, hay que descartarlo o ARCA lo rechaza en la próxima factura.
    const credentialsChanged =
      dto.certificate !== undefined ||
      dto.privateKey !== undefined ||
      (dto.cuit !== undefined && dto.cuit !== existing.cuit) ||
      (dto.environment !== undefined && dto.environment !== existing.environment);

    const updated = await this.prisma.fiscalConfiguration.update({
      where: { restaurantId },
      data: {
        cuit: dto.cuit,
        businessName: dto.businessName,
        certificate: dto.certificate === undefined ? undefined : this.secretBox.encrypt(dto.certificate),
        privateKey: dto.privateKey === undefined ? undefined : this.secretBox.encrypt(dto.privateKey),
        salesPointNumber: dto.salesPointNumber,
        issuerCondition: dto.issuerCondition,
        environment: dto.environment,
        autoIssue: dto.autoIssue,
        ...(credentialsChanged ? { wsaaToken: null, wsaaSign: null, wsaaTokenExpiry: null } : {}),
      },
    });
    return this.toPublicView(updated);
  }

  /**
   * Devuelve la configuración con `certificate`/`privateKey` YA DESCIFRADOS (PEM en claro), lista
   * para `ArcaClientFactory.create()`. Nunca devolver este objeto en una respuesta HTTP —
   * para eso está `toPublicView()`. `wsaaToken`/`wsaaSign` siguen cifrados: los maneja el factory.
   */
  async requireForRestaurant(restaurantId: string): Promise<PrismaFiscalConfiguration> {
    const config = await this.prisma.fiscalConfiguration.findUnique({ where: { restaurantId } });
    if (!config) {
      throw new BadRequestException("Fiscal configuration is not set up for this restaurant");
    }
    return {
      ...config,
      certificate: this.revealLegacyTolerant(config.certificate, config.id),
      privateKey: this.revealLegacyTolerant(config.privateKey, config.id),
    };
  }

  /**
   * Filas creadas antes del cifrado quedan en claro hasta correr `cli/encrypt-fiscal-secrets`.
   * Se toleran (con warning) para que facturar no se rompa si el script todavía no se corrió.
   */
  private revealLegacyTolerant(value: string, configId: string): string {
    if (this.secretBox.isEncrypted(value)) return this.secretBox.decrypt(value);
    this.logger.warn(`FiscalConfiguration ${configId} has plaintext secrets — run cli/encrypt-fiscal-secrets`);
    return value;
  }

  private toPublicView(config: PrismaFiscalConfiguration) {
    const { certificate, privateKey, wsaaToken, wsaaSign, ...rest } = config;
    return { ...rest, hasCertificate: !!certificate, hasPrivateKey: !!privateKey };
  }
}
