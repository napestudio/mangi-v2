import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { Injectable } from "@nestjs/common";
import type { ArcaClient, ArcaEnvironment, ArcaWsaaSessionKey, ArcaAuthCredentials } from "facturas";
import type { FiscalConfiguration as PrismaFiscalConfiguration } from "../../../generated/prisma/client";
import { SecretBoxService } from "../../common/crypto/secret-box.service";
import { KeyValueStore } from "../../common/kv/key-value-store";
import { PrismaService } from "../../prisma/prisma.service";

const WSAA_LOCK_TTL_MS = 30_000;
const WSAA_LOCK_RETRY_MS = 250;
const WSAA_LOCK_MAX_WAIT_MS = 35_000;

@Injectable()
export class ArcaClientFactory {
  constructor(
    private readonly prisma: PrismaService,
    private readonly secretBox: SecretBoxService,
    private readonly kv: KeyValueStore,
  ) {}

  /** `fiscalConfig` tiene que venir de `FiscalConfigService.requireForRestaurant()` (PEM ya descifrados). */
  async create(fiscalConfig: PrismaFiscalConfiguration): Promise<ArcaClient> {
    const { createArcaClient } = await import("facturas");
    const prisma = this.prisma;
    const secretBox = this.secretBox;
    const configId = fiscalConfig.id;
    const withKvLock = <T>(fn: () => Promise<T>): Promise<T> => this.withKvLock(`wsaa-lock:${configId}`, fn);

    return createArcaClient({
      taxId: fiscalConfig.cuit,
      certificatePem: fiscalConfig.certificate,
      privateKeyPem: fiscalConfig.privateKey,
      environment: fiscalConfig.environment === "production" ? "production" : ("test" as ArcaEnvironment),
      wsaaSessionStore: {
        async get(_key: ArcaWsaaSessionKey): Promise<ArcaAuthCredentials | null> {
          const current = await prisma.fiscalConfiguration.findUnique({ where: { id: configId } });
          if (!current?.wsaaToken || !current.wsaaSign || !current.wsaaTokenExpiry) {
            return null;
          }
          // Un token guardado en claro (previo al cifrado) se descarta: la librería pide uno nuevo.
          if (!secretBox.isEncrypted(current.wsaaToken) || !secretBox.isEncrypted(current.wsaaSign)) {
            return null;
          }
          return {
            token: secretBox.decrypt(current.wsaaToken),
            sign: secretBox.decrypt(current.wsaaSign),
            expiresAt: current.wsaaTokenExpiry.toISOString(),
          };
        },
        async set(_key: ArcaWsaaSessionKey, credentials: ArcaAuthCredentials): Promise<void> {
          await prisma.fiscalConfiguration.update({
            where: { id: configId },
            data: {
              wsaaToken: secretBox.encrypt(credentials.token),
              wsaaSign: secretBox.encrypt(credentials.sign),
              wsaaTokenExpiry: new Date(credentials.expiresAt),
            },
          });
        },
        // Sin lock real, dos facturas simultáneas piden cada una un TA a WSAA y ARCA rechaza la
        // segunda ("El CEE ya posee un TA valido"). El lock vive en el KeyValueStore (Redis en la nube),
        // así cubre también varias instancias de la API.
        withLock<T>(_key: ArcaWsaaSessionKey, fn: () => Promise<T>): Promise<T> {
          return withKvLock(fn);
        },
      },
    });
  }

  private async withKvLock<T>(lockKey: string, fn: () => Promise<T>): Promise<T> {
    const owner = randomUUID();
    const deadline = Date.now() + WSAA_LOCK_MAX_WAIT_MS;

    while (!(await this.kv.setIfAbsent(lockKey, owner, WSAA_LOCK_TTL_MS))) {
      if (Date.now() > deadline) {
        throw new Error("Timed out waiting for the ARCA WSAA lock");
      }
      await sleep(WSAA_LOCK_RETRY_MS);
    }

    try {
      return await fn();
    } finally {
      // Solo si sigue siendo nuestro: otro proceso pudo tomarlo si el nuestro venció.
      await this.kv.compareAndDelete(lockKey, owner);
    }
  }
}
