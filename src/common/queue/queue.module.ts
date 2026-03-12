import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { EMAIL_QUEUE } from '../../common/queue/queue.constants';

@Module({
    imports: [
        BullModule.forRootAsync({
            imports: [ConfigModule],
            useFactory: (configService: ConfigService) => ({
                connection: {
                    host: configService.get<string>('REDIS_HOST', 'localhost'),
                    port: configService.get<number>('REDIS_PORT', 6379),
                    password: configService.get<string>('REDIS_PASSWORD') || undefined,
                },
            }),
            inject: [ConfigService],
        }),
        BullModule.registerQueue({ name: EMAIL_QUEUE }),
    ],
    exports: [BullModule],
})
export class QueueModule { }
