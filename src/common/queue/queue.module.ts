import { Module } from "@nestjs/common";
import { BullModule } from "@nestjs/bullmq";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { EMAIL_QUEUE } from "../../common/queue/queue.constants";
import { getRedisConfig } from "../../redis/redis.utils";

@Module({
  imports: [
    BullModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => {
        const config = getRedisConfig(configService);
        const shared = {
          tls: config.tls,
          connectTimeout: config.connectTimeout,
          maxRetriesPerRequest: null,
          keepAlive: config.keepAlive,
          retryStrategy: config.retryStrategy,
          family: config.family,
        };

        const connection = config.url
          ? { ...shared, url: config.url }
          : {
              ...shared,
              host: config.host,
              port: config.port,
              username: config.username,
              password: config.password,
            };

        return { connection };
      },
      inject: [ConfigService],
    }),
    BullModule.registerQueue({ name: EMAIL_QUEUE }),
  ],
  exports: [BullModule],
})
export class QueueModule {}
