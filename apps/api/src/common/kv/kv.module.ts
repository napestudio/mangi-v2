import { Global, Module } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { KeyValueStore } from "./key-value-store";
import { MemoryKeyValueStore } from "./memory-key-value-store";
import { RedisKeyValueStore } from "./redis-key-value-store";

/** `REDIS_URL=memory://` (servidor local del modo offline) usa memoria; cualquier otra URL, Redis. */
@Global()
@Module({
  providers: [
    {
      provide: KeyValueStore,
      useFactory: (configService: ConfigService): KeyValueStore => {
        const url = configService.get<string>("app.redisUrl", "redis://localhost:6379");
        return url.startsWith("memory://") ? new MemoryKeyValueStore() : new RedisKeyValueStore(url);
      },
      inject: [ConfigService],
    },
  ],
  exports: [KeyValueStore],
})
export class KeyValueModule {}
