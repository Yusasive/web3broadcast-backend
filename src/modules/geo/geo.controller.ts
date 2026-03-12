import { Controller, Get, Req } from '@nestjs/common';
import { ApiTags, ApiOperation } from '@nestjs/swagger';
import { Request } from 'express';
import { GeoService } from './geo.service';

@ApiTags('Geo')
@Controller('geo')
export class GeoController {
    constructor(private readonly geoService: GeoService) { }

    @Get('detect')
    @ApiOperation({
        summary: 'Detect country and suggested locale from client IP',
        description: 'Returns countryCode, countryName, and suggestedLocale. Results cached 24h per IP.',
    })
    async detect(@Req() req: Request) {
        // Respect X-Forwarded-For when behind proxy/load balancer
        const forwarded = req.headers['x-forwarded-for'];
        const ip = (typeof forwarded === 'string' ? forwarded.split(',')[0] : req.ip || '127.0.0.1').trim();
        return this.geoService.detectFromIp(ip);
    }
}
