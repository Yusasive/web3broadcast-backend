import { Module } from "@nestjs/common";
import { IdempotencyMiddleware } from "./idempotency.middleware";
import { RedisModule } from "../../redis/redis.module";

@Module({
  imports: [RedisModule],
  providers: [IdempotencyMiddleware],
  exports: [IdempotencyMiddleware],
})
export class IdempotencyModule {}
