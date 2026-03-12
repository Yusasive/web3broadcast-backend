import { Module } from '@nestjs/common';
import { AmbassadorController } from './ambassador.controller';
import { AmbassadorService } from './ambassador.service';
import { ExportsModule } from '../exports/exports.module';

@Module({
    imports: [ExportsModule],
    controllers: [AmbassadorController],
    providers: [AmbassadorService],
    exports: [AmbassadorService],
})
export class AmbassadorModule { }
