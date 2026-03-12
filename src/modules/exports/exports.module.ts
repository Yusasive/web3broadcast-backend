import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { QueueModule } from '../../common/queue/queue.module';
import { EXPORT_QUEUE } from '../../common/queue/queue.constants';
import { ExportsService } from './exports.service';
import { ExportsController } from './exports.controller';
import { ExportsProcessor } from './exports.processor';
import { ShareService } from './share.service';

@Module({
    imports: [
        QueueModule,
        BullModule.registerQueue({ name: EXPORT_QUEUE }),
    ],
    controllers: [ExportsController],
    providers: [ExportsService, ExportsProcessor, ShareService],
    exports: [ExportsService, ShareService],
})
export class ExportsModule { }
