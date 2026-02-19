import { Module } from '@nestjs/common';
import { AirdropsController } from './airdrops.controller';
import { AirdropsService } from './airdrops.service';

@Module({
    controllers: [AirdropsController],
    providers: [AirdropsService],
    exports: [AirdropsService],
})
export class AirdropsModule { }
