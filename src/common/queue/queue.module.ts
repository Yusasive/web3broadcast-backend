import { Module } from "@nestjs/common";
import { BullModule } from "@nestjs/bullmq";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { EMAIL_QUEUE } from "../../common/queue/queue.constants";

@Module({
  imports: [
    BullModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => {
        const redisUrl = configService.get<string>("REDIS_URL");
        if (redisUrl) {
          const url = new URL(redisUrl);
          const tls = url.protocol === "rediss:" ? { rejectUnauthorized: false } : undefined;
          return {
            connection: {
              host: url.hostname,
              port: parseInt(url.port || "6379", 10),
              username: url.username || undefined,
              password: url.password ? decodeURIComponent(url.password) : undefined,
              tls,
            },
          };
        }
        return {
          connection: {
            host: configService.get<string>("REDIS_HOST", "localhost"),
            port: configService.get<number>("REDIS_PORT", 6379),
            password: configService.get<string>("REDIS_PASSWORD") || undefined,
          },
        };
      },
      inject: [ConfigService],
    }),
    BullModule.registerQueue({ name: EMAIL_QUEUE }),
  ],
  exports: [BullModule],
})
export class QueueModule {}
