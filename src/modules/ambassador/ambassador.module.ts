import { Module } from '@nestjs/common';
import { AmbassadorController } from './ambassador.controller';
import { AmbassadorService } from './ambassador.service';

@Module({ controllers: [AmbassadorController], providers: [AmbassadorService], exports: [AmbassadorService] })
export class AmbassadorModule { }
