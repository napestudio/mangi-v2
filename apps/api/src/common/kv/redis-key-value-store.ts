import type { OnModuleDestroy } from "@nestjs/common";
import Redis from "ioredis";
import { KeyValueStore } from "./key-value-store";

const COMPARE_AND_DELETE_SCRIPT = `
if redis.call("get", KEYS[1]) == ARGV[1] then
  return redis.call("del", KEYS[1])
else
  return 0
end`;

export class RedisKeyValueStore extends KeyValueStore implements OnModuleDestroy {
  private readonly redis: Redis;

  constructor(url: string) {
    super();
    this.redis = new Redis(url);
  }

  get(key: string): Promise<string | null> {
    return this.redis.get(key);
  }

  async setWithTtl(key: string, value: string, ttlSeconds: number): Promise<void> {
    await this.redis.set(key, value, "EX", ttlSeconds);
  }

  async setIfAbsent(key: string, value: string, ttlMs: number): Promise<boolean> {
    return (await this.redis.set(key, value, "PX", ttlMs, "NX")) === "OK";
  }

  async compareAndDelete(key: string, expected: string): Promise<void> {
    await this.redis.eval(COMPARE_AND_DELETE_SCRIPT, 1, key, expected);
  }

  async onModuleDestroy(): Promise<void> {
    await this.redis.quit();
  }
}
